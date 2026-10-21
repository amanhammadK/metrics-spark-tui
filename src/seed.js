import { nowIso } from "./util.js";

export function seed(store, registry, metrics, dashboards) {
  if (store.get("seeded")) return;
  const now = Date.now();
  const monthMs = 30 * 24 * 3600 * 1000;

  const monthly = [42000, 48500, 51200, 53800, 58900, 62100, 67400, 71200, 74800, 78300, 82100, 89500];
  monthly.forEach((v, i) => {
    metrics.record("revenue", v, { t: new Date(now - (monthly.length - 1 - i) * monthMs), metadata: { source: "seed" } });
  });

  const users = [1200, 1450, 1680, 1920, 2340, 2780, 3120, 3560, 4010, 4480, 5020, 5680];
  users.forEach((v, i) => {
    metrics.record("users", v, { t: new Date(now - (users.length - 1 - i) * monthMs), metadata: { source: "seed" } });
  });

  const perf = [98.2, 97.8, 98.5, 99.1, 97.2, 98.8, 99.3, 98.9, 97.6, 99.0, 98.4, 99.2];
  perf.forEach((v, i) => {
    metrics.record("uptime_pct", v, { t: new Date(now - (perf.length - 1 - i) * monthMs), metadata: { source: "seed" } });
  });

  const errors = [145, 132, 98, 87, 156, 112, 78, 95, 167, 89, 102, 68];
  errors.forEach((v, i) => {
    metrics.record("errors", v, { t: new Date(now - (errors.length - 1 - i) * monthMs), metadata: { source: "seed" } });
  });

  for (let i = 0; i <= 48; i++) {
    const t = now - (48 - i) * 3600 * 1000;
    const base = 40 + Math.sin(i / 4) * 15;
    metrics.record("requests_per_hour", Math.round(base + Math.random() * 8), { t, metadata: { source: "seed-stream" } });
  }

  const webhook = registry.register({ type: "webhook", name: "Production events webhook" });
  const rest = registry.register({ type: "rest", name: "CRM API", url: "https://api.example.com/crm" });
  registry.register({ type: "csv", name: "Export CSV", csvText: "period,value\nJan,1200\nFeb,1350\nMar,1490\nApr,1620\nMay,1780\nJun,1920" });

  const db = dashboards.create({ name: "Executive Overview", description: "Company-wide KPIs and predictive insights", owner: "system", role: "admin" });
  dashboards.addWidget(db.id, { type: "metric", title: "Revenue (MTD)", metric: "revenue", options: { aggregation: "sum" } }, { role: "admin" });
  dashboards.addWidget(db.id, { type: "line", title: "Revenue trend", metric: "revenue" }, { role: "admin" });
  dashboards.addWidget(db.id, { type: "line", title: "User growth", metric: "users" }, { role: "admin" });
  dashboards.addWidget(db.id, { type: "metric", title: "Uptime", metric: "uptime_pct", options: { aggregation: "avg" } }, { role: "admin" });
  dashboards.addWidget(db.id, { type: "bar", title: "Errors", metric: "errors" }, { role: "admin" });
  dashboards.addWidget(db.id, { type: "forecast", title: "Revenue forecast", metric: "revenue", options: { horizon: 6 } }, { role: "admin" });
  dashboards.addWidget(db.id, { type: "insights", title: "AI Insights", metric: "revenue" }, { role: "admin" });

  const store2 = dashboards.create({ name: "Engineering", description: "System performance and error monitoring", owner: "platform", role: "analyst" });
  dashboards.addWidget(store2.id, { type: "metric", title: "Requests / hour", metric: "requests_per_hour", options: { aggregation: "avg" } }, { role: "admin" });
  dashboards.addWidget(store2.id, { type: "line", title: "Request volume", metric: "requests_per_hour" }, { role: "admin" });
  dashboards.addWidget(store2.id, { type: "anomalies", title: "Anomaly scan", metric: "requests_per_hour" }, { role: "admin" });

  store.touch("seeded", { at: nowIso(), webhookSourceId: webhook.id, restSourceId: rest.id });
}