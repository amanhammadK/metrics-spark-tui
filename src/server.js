import express from "express";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { createApp } from "./app.js";
import { AiAnalyticsPlatformServer } from "./mcpServer.js";
import { renderEmbedHtml } from "./embedUi.js";
import { toInt } from "./util.js";

const PORT = toInt(process.env.PORT, 8080);

export function createHttpServer({ app } = {}) {
  const platform = app || createApp();
  const mcp = new AiAnalyticsPlatformServer({ app: platform });
  const expressApp = express();
  expressApp.use(express.json({ limit: "10mb" }));

  const mcpTransports = {};

  function auth(req, res, next) {
    const header = req.headers.authorization || "";
    const secret = header.replace(/^Bearer\s+/i, "");
    if (!secret) return res.status(401).json({ error: "Missing Authorization header" });
    const key = platform.apiKeys.verify(secret);
    if (!key) return res.status(401).json({ error: "Invalid or revoked API key" });
    req.apiKey = key;
    next();
  }

  expressApp.get("/health", (req, res) => {
    res.json({
      status: "ok",
      service: "ai-analytics-platform",
      version: "1.0.0",
      uptimeSeconds: Math.round(process.uptime()),
      dataDir: platform.store.dir,
      sources: platform.sources.list().length,
      dashboards: platform.dashboards.list().length,
      now: new Date().toISOString(),
    });
  });

  expressApp.post("/api/v1/ingest/:sourceId", auth, async (req, res) => {
    try {
      const event = platform.sources.ingest(req.params.sourceId, req.body);
      platform.bus.publish("metric.ingested", event);
      res.status(201).json({ ok: true, event });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  expressApp.post("/api/v1/events", auth, async (req, res) => {
    const { metric, value, sourceId, t, metadata } = req.body || {};
    if (!metric || !Number.isFinite(parseFloat(value))) {
      return res.status(400).json({ error: "metric (string) and value (number) are required" });
    }
    const event = platform.metrics.record(metric, parseFloat(value), { sourceId, t, metadata });
    platform.bus.publish("metric.ingested", event);
    res.status(201).json({ ok: true, event });
  });

  expressApp.get("/api/v1/metrics", auth, async (req, res) => {
    res.json({ metrics: platform.metrics.listMetrics() });
  });

  expressApp.get("/api/v1/metrics/:metric", auth, async (req, res) => {
    try {
      const result = await platform.metrics.compute({
        metric: req.params.metric,
        timeRange: req.query.timeRange,
        sourceId: req.query.sourceId,
        aggregation: req.query.aggregation,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  expressApp.get("/api/v1/chart/:metric", auth, async (req, res) => {
    try {
      const data = await platform.metrics.bucketize({
        metric: req.params.metric,
        timeRange: req.query.timeRange,
        sourceId: req.query.sourceId,
        aggregation: req.query.aggregation,
      });
      res.json({ type: req.query.chartType || "line", labels: data.labels, values: data.values, summary: data });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  expressApp.get("/api/v1/alerts", auth, async (req, res) => {
    res.json({ alerts: platform.alerts.list({ status: req.query.status }) });
  });

  expressApp.post("/api/v1/alerts/evaluate", auth, async (req, res) => {
    res.json(await platform.alerts.evaluateAll({}));
  });

  expressApp.get("/api/v1/dashboards", auth, async (req, res) => {
    res.json({ dashboards: platform.dashboards.list() });
  });

  expressApp.get("/api/v1/dashboards/:id", auth, async (req, res) => {
    try {
      const rendered = await platform.dashboards.render(req.params.id, {
        role: (req.apiKey && req.apiKey.scopes.includes("write") ? "analyst" : "viewer"),
        timeRange: req.query.timeRange,
      });
      res.json(rendered);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  expressApp.post("/api/v1/apikeys", async (req, res) => {
    const result = platform.apiKeys.create({ name: req.body?.name, scopes: req.body?.scopes, owner: req.body?.owner });
    res.status(201).json({ ok: true, keyId: result.key.id, scopes: result.key.scopes, secret: result.secret });
  });

  expressApp.get("/api/v1/apikeys", async (req, res) => {
    res.json({ apiKeys: platform.apiKeys.list() });
  });

  expressApp.delete("/api/v1/apikeys/:id", async (req, res) => {
    res.json(platform.apiKeys.revoke(req.params.id));
  });

  expressApp.get("/api/v1/stream", auth, (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    const metric = req.query.metric || "requests_per_hour";
    const send = (payload) => res.write(`data: ${JSON.stringify(payload)}\n\n`);
    send({ event: "connected", metric, at: new Date().toISOString() });
    const unsubscribe = platform.bus.subscribe("metric.ingested", (e) => {
      if (!metric || e.payload.metric === metric) send({ event: "metric", payload: e.payload, at: e.at });
    });
    const heartbeat = setInterval(() => send({ event: "heartbeat", at: new Date().toISOString() }), 15000);
    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  });

  expressApp.get("/embed/:token", async (req, res) => {
    try {
      const claims = platform.embed.verify(req.params.token);
      const rendered = await platform.dashboards.render(claims.dashboardId, { role: claims.role, timeRange: req.query.timeRange || "24h" });
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("X-Frame-Options", "ALLOWALL");
      res.send(renderEmbedHtml({ dashboard: rendered, token: req.params.token, baseUrl: `${req.protocol}://${req.get("host")}` }));
    } catch (err) {
      res.status(403).send(`<h1>403</h1><p>${err.message}</p>`);
    }
  });

  expressApp.get("/sse", async (req, res) => {
    const transport = new SSEServerTransport("/message", res);
    mcpTransports[transport.sessionId] = transport;
    res.on("close", () => delete mcpTransports[transport.sessionId]);
    await mcp.server.connect(transport);
  });

  expressApp.post("/message", async (req, res) => {
    const sessionId = req.query.sessionId;
    const transport = mcpTransports[sessionId];
    if (!transport) return res.status(400).json({ error: "Unknown session" });
    await transport.handlePostMessage(req, res);
  });

  return { server: expressApp, platform };
}

if (process.argv[1] && process.argv[1].endsWith("server.js")) {
  const { server } = createHttpServer();
  server.listen(PORT, () => {
    console.log(`AI Analytics Platform HTTP server listening on :${PORT}`);
  });
}