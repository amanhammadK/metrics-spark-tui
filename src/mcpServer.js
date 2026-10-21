import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createApp } from "./app.js";
import { hasPermission } from "./rbac.js";
import {
  RegisterDataSourceSchema,
  ListDataSourcesSchema,
  RemoveDataSourceSchema,
  IngestEventSchema,
  GetMetricsSchema,
  GetChartDataSchema,
  ListMetricsSchema,
  StreamMetricsSchema,
  SetAlertRuleSchema,
  ListAlertRulesSchema,
  RemoveAlertRuleSchema,
  EvaluateAlertsSchema,
  ListAlertsSchema,
  AcknowledgeAlertSchema,
  GetInsightsSchema,
  RunWhatIfSchema,
  CreateDashboardSchema,
  ListDashboardsSchema,
  GetDashboardSchema,
  UpdateDashboardSchema,
  DeleteDashboardSchema,
  AddWidgetSchema,
  UpdateWidgetSchema,
  RemoveWidgetSchema,
  RenderDashboardSchema,
  ScheduleReportSchema,
  ListReportsSchema,
  CancelReportSchema,
  GenerateReportSchema,
  RunDueReportsSchema,
  CreateEmbedTokenSchema,
  VerifyEmbedTokenSchema,
  CreateApiKeySchema,
  ListApiKeysSchema,
  RevokeApiKeySchema,
  CheckPermissionSchema,
} from "./schemas.js";

function text(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

export class AiAnalyticsPlatformServer {
  constructor({ app } = {}) {
    this.app = app || createApp();
    this.server = new McpServer({ name: "ai-analytics-platform", version: "1.0.0" });
    this.setupTools();
  }

  setupTools() {
    const { sources, metrics, alerts, dashboards, reports, embed, apiKeys } = this.app;

    this.server.tool("register_data_source", "Register a REST API, CSV, database, or webhook data source", RegisterDataSourceSchema.shape, async (args) => {
      try {
        return text({ ok: true, source: sources.register(args) });
      } catch (err) {
        return text({ ok: false, error: err.message });
      }
    });

    this.server.tool("list_data_sources", "List all registered data sources", ListDataSourcesSchema.shape, async () => {
      return text({ sources: sources.list() });
    });

    this.server.tool("remove_data_source", "Remove a registered data source", RemoveDataSourceSchema.shape, async (args) => {
      try {
        return text(sources.remove(args.sourceId));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("ingest_event", "Ingest a metric event via a webhook source (real-time data feed)", IngestEventSchema.shape, async (args) => {
      try {
        const event = sources.ingest(args.sourceId, args);
        this.app.bus.publish("metric.ingested", event);
        return text({ ok: true, event });
      } catch (err) {
        return text({ ok: false, error: err.message });
      }
    });

    this.server.tool("get_metrics", "Compute aggregated metrics with trend analysis", GetMetricsSchema.shape, async (args) => {
      return text(await metrics.compute(args));
    });

    this.server.tool("get_chart_data", "Get time-bucketed chart datasets", GetChartDataSchema.shape, async (args) => {
      const { chartType, metric, ...rest } = args;
      const data = await metrics.bucketize(rest);
      return text({ type: chartType, labels: data.labels, values: data.values, summary: data });
    });

    this.server.tool("list_metrics", "List all metrics with event counts", ListMetricsSchema.shape, async () => {
      return text({ metrics: metrics.listMetrics() });
    });

    this.server.tool("stream_metrics", "Get the current live window of a streaming metric", StreamMetricsSchema.shape, async (args) => {
      const { metric, windowMinutes } = args;
      const { points } = await metrics.series({ metric, timeRange: "1h" });
      const cutoff = Date.now() - windowMinutes * 60000;
      const recent = points.filter((p) => p.t >= cutoff).map((p) => ({ t: new Date(p.t).toISOString(), v: p.v }));
      const lastEvents = this.app.bus.recent("metric.ingested", 10);
      return text({ metric, windowMinutes, points: recent, recentStreamEvents: lastEvents, note: "Live stream available at GET /api/v1/stream" });
    });

    this.server.tool("set_alert_rule", "Create or update an alert threshold rule", SetAlertRuleSchema.shape, async (args) => {
      try {
        return text({ ok: true, rule: alerts.setRule(args) });
      } catch (err) {
        return text({ ok: false, error: err.message });
      }
    });

    this.server.tool("list_alert_rules", "List alert rules", ListAlertRulesSchema.shape, async () => {
      return text({ rules: alerts.listRules() });
    });

    this.server.tool("remove_alert_rule", "Remove an alert rule", RemoveAlertRuleSchema.shape, async (args) => {
      return text(alerts.removeRule(args.ruleId));
    });

    this.server.tool("evaluate_alerts", "Evaluate all alert rules against current metric values", EvaluateAlertsSchema.shape, async (args) => {
      return text(await alerts.evaluateAll(args));
    });

    this.server.tool("list_alerts", "List fired alerts with optional status filter", ListAlertsSchema.shape, async (args) => {
      return text({ alerts: alerts.list(args) });
    });

    this.server.tool("acknowledge_alert", "Acknowledge a fired alert", AcknowledgeAlertSchema.shape, async (args) => {
      try {
        return text(alerts.acknowledge(args.alertId, args.by));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("get_insights", "Predictive insights: trends, anomalies, and forecasts", GetInsightsSchema.shape, async (args) => {
      return text(await metrics.insights(args));
    });

    this.server.tool("run_what_if", "What-if analysis: simulate change %, growth rate, or override series", RunWhatIfSchema.shape, async (args) => {
      return text(await metrics.whatIf(args));
    });

    this.server.tool("create_dashboard", "Create a dashboard with role-based access", CreateDashboardSchema.shape, async (args) => {
      return text({ ok: true, dashboard: dashboards.create(args) });
    });

    this.server.tool("list_dashboards", "List dashboards", ListDashboardsSchema.shape, async () => {
      return text({ dashboards: dashboards.list() });
    });

    this.server.tool("get_dashboard", "Get a dashboard definition", GetDashboardSchema.shape, async (args) => {
      try {
        return text(dashboards.get(args.dashboardId));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("update_dashboard", "Update a dashboard name or description", UpdateDashboardSchema.shape, async (args) => {
      const { dashboardId, ...patch } = args;
      try {
        return text(dashboards.update(dashboardId, patch, { role: patch.role }));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("delete_dashboard", "Delete a dashboard", DeleteDashboardSchema.shape, async (args) => {
      try {
        return text(dashboards.delete(args.dashboardId, { role: args.role }));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("add_widget", "Add a widget to a dashboard", AddWidgetSchema.shape, async (args) => {
      const { dashboardId, ...widget } = args;
      try {
        return text({ ok: true, widget: dashboards.addWidget(dashboardId, widget, { role: widget.role }) });
      } catch (err) {
        return text({ ok: false, error: err.message });
      }
    });

    this.server.tool("update_widget", "Update a dashboard widget", UpdateWidgetSchema.shape, async (args) => {
      const { dashboardId, widgetId, ...patch } = args;
      try {
        return text(dashboards.updateWidget(dashboardId, widgetId, patch, { role: patch.role }));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("remove_widget", "Remove a widget from a dashboard", RemoveWidgetSchema.shape, async (args) => {
      const { dashboardId, widgetId, role } = args;
      try {
        return text(dashboards.removeWidget(dashboardId, widgetId, { role }));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("render_dashboard", "Render a dashboard with live data for the given role", RenderDashboardSchema.shape, async (args) => {
      try {
        return text(await dashboards.render(args.dashboardId, { role: args.role, timeRange: args.timeRange }));
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("schedule_report", "Schedule a CSV/PDF/JSON report with email delivery", ScheduleReportSchema.shape, async (args) => {
      try {
        return text({ ok: true, report: reports.schedule(args) });
      } catch (err) {
        return text({ ok: false, error: err.message });
      }
    });

    this.server.tool("list_reports", "List scheduled reports", ListReportsSchema.shape, async () => {
      return text({ reports: reports.list() });
    });

    this.server.tool("cancel_report", "Cancel a scheduled report", CancelReportSchema.shape, async (args) => {
      return text(reports.cancel(args.reportId));
    });

    this.server.tool("generate_report", "Generate a report now as CSV, PDF, or JSON", GenerateReportSchema.shape, async (args) => {
      const result = await reports.generate(args);
      return { content: [{ type: "text", text: JSON.stringify({ ...result, content: undefined, contentBase64: result.content }, null, 2) }] };
    });

    this.server.tool("run_due_reports", "Run all scheduled reports that are due", RunDueReportsSchema.shape, async () => {
      return text(await reports.runDue());
    });

    this.server.tool("create_embed_token", "Create an embed token for iframe dashboards", CreateEmbedTokenSchema.shape, async (args) => {
      try {
        return text({ ok: true, token: embed.createToken(args) });
      } catch (err) {
        return text({ error: err.message });
      }
    });

    this.server.tool("verify_embed_token", "Verify an embed token and return its claims", VerifyEmbedTokenSchema.shape, async (args) => {
      try {
        return text({ ok: true, claims: embed.verify(args.token) });
      } catch (err) {
        return text({ ok: false, error: err.message });
      }
    });

    this.server.tool("create_api_key", "Create a scoped API key for programmatic access", CreateApiKeySchema.shape, async (args) => {
      const result = apiKeys.create(args);
      return text({ ok: true, keyId: result.key.id, name: result.key.name, scopes: result.key.scopes, secret: result.secret });
    });

    this.server.tool("list_api_keys", "List API keys", ListApiKeysSchema.shape, async () => {
      return text({ apiKeys: apiKeys.list() });
    });

    this.server.tool("revoke_api_key", "Revoke an API key", RevokeApiKeySchema.shape, async (args) => {
      return text(apiKeys.revoke(args.keyId));
    });

    this.server.tool("check_permission", "Check whether a role has a permission", CheckPermissionSchema.shape, async (args) => {
      return text({ role: args.role, permission: args.permission, allowed: hasPermission(args.role, args.permission) });
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.log("AI Analytics Platform MCP server running on stdio");
  }
}