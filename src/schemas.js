import { z } from "zod";

const timeRangeSchema = z.enum(["1h", "24h", "7d", "30d", "90d"]);
const aggregationSchema = z.enum(["sum", "avg", "min", "max", "count", "p50", "p95", "p99"]);
const roleSchema = z.enum(["admin", "analyst", "viewer"]);

export const RegisterDataSourceSchema = z.object({
  type: z.enum(["rest", "csv", "database", "webhook"]),
  name: z.string().optional(),
  url: z.string().url().optional(),
  headers: z.record(z.string()).optional(),
  csvText: z.string().optional(),
  connection: z.record(z.string()).optional(),
});

export const ListDataSourcesSchema = z.object({});

export const RemoveDataSourceSchema = z.object({
  sourceId: z.string().min(1),
});

export const IngestEventSchema = z.object({
  sourceId: z.string().min(1),
  metric: z.string().min(1).optional(),
  value: z.number().optional(),
  t: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

export const GetMetricsSchema = z.object({
  metric: z.string().min(1),
  timeRange: timeRangeSchema.optional().default("24h"),
  sourceId: z.string().optional(),
  aggregation: aggregationSchema.optional().default("avg"),
});

export const GetChartDataSchema = z.object({
  metric: z.string().min(1),
  chartType: z.enum(["line", "bar", "pie", "doughnut", "area", "scatter"]).optional().default("line"),
  timeRange: timeRangeSchema.optional().default("24h"),
  sourceId: z.string().optional(),
  aggregation: aggregationSchema.optional().default("sum"),
});

export const ListMetricsSchema = z.object({});

export const StreamMetricsSchema = z.object({
  metric: z.string().min(1),
  windowMinutes: z.number().int().positive().optional().default(30),
});

export const SetAlertRuleSchema = z.object({
  metric: z.string().min(1),
  name: z.string().optional(),
  operator: z.enum(["gt", "gte", "lt", "lte", "eq", "ne", "pct_change_gt", "pct_change_lt"]),
  threshold: z.number(),
  evaluateOn: z.enum(["value", "average", "count"]).optional().default("value"),
  windowMinutes: z.number().int().positive().optional().default(60),
  severity: z.enum(["info", "warning", "critical"]).optional().default("warning"),
  enabled: z.boolean().optional().default(true),
});

export const ListAlertRulesSchema = z.object({});

export const RemoveAlertRuleSchema = z.object({ ruleId: z.string().min(1) });

export const EvaluateAlertsSchema = z.object({
  sourceId: z.string().optional(),
});

export const ListAlertsSchema = z.object({
  status: z.enum(["open", "acknowledged", "resolved"]).optional(),
});

export const AcknowledgeAlertSchema = z.object({
  alertId: z.string().min(1),
  by: z.string().optional(),
});

export const GetInsightsSchema = z.object({
  metric: z.string().min(1),
  timeRange: timeRangeSchema.optional().default("90d"),
  sourceId: z.string().optional(),
  depth: z.enum(["summary", "detailed", "predictive"]).optional().default("detailed"),
});

export const RunWhatIfSchema = z.object({
  metric: z.string().min(1),
  timeRange: timeRangeSchema.optional().default("90d"),
  scenario: z.object({
    changePercent: z.number().optional(),
    growthRate: z.number().optional(),
    override: z.array(z.number()).optional(),
  }),
});

export const CreateDashboardSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  owner: z.string().optional(),
  role: roleSchema.optional().default("analyst"),
});

export const ListDashboardsSchema = z.object({});

export const GetDashboardSchema = z.object({ dashboardId: z.string().min(1) });

export const UpdateDashboardSchema = z.object({
  dashboardId: z.string().min(1),
  name: z.string().optional(),
  description: z.string().optional(),
  role: roleSchema.optional().default("viewer"),
});

export const DeleteDashboardSchema = z.object({
  dashboardId: z.string().min(1),
  role: roleSchema.optional().default("viewer"),
});

export const AddWidgetSchema = z.object({
  dashboardId: z.string().min(1),
  type: z.enum(["line", "bar", "pie", "doughnut", "area", "scatter", "metric", "table", "insights", "anomalies", "forecast"]),
  title: z.string().optional(),
  dataset: z.string().optional(),
  metric: z.string().optional(),
  groupBy: z.string().optional(),
  options: z.record(z.any()).optional(),
  size: z.enum(["small", "medium", "large"]).optional().default("medium"),
  role: roleSchema.optional().default("viewer"),
});

export const UpdateWidgetSchema = z.object({
  dashboardId: z.string().min(1),
  widgetId: z.string().min(1),
  title: z.string().optional(),
  options: z.record(z.any()).optional(),
  size: z.enum(["small", "medium", "large"]).optional(),
  role: roleSchema.optional().default("viewer"),
});

export const RemoveWidgetSchema = z.object({
  dashboardId: z.string().min(1),
  widgetId: z.string().min(1),
  role: roleSchema.optional().default("viewer"),
});

export const RenderDashboardSchema = z.object({
  dashboardId: z.string().min(1),
  role: roleSchema.optional().default("viewer"),
  timeRange: timeRangeSchema.optional().default("24h"),
});

export const ScheduleReportSchema = z.object({
  dashboardId: z.string().min(1),
  name: z.string().optional(),
  format: z.enum(["csv", "pdf", "json"]),
  schedule: z.object({
    type: z.enum(["interval", "daily", "weekly"]),
    minutes: z.number().int().positive().optional(),
  }),
  emailTo: z.array(z.string().email()).optional(),
  timeRange: timeRangeSchema.optional().default("30d"),
});

export const ListReportsSchema = z.object({});

export const CancelReportSchema = z.object({ reportId: z.string().min(1) });

export const GenerateReportSchema = z.object({
  reportId: z.string().optional(),
  format: z.enum(["csv", "pdf", "json"]).optional(),
  dashboardId: z.string().optional(),
  timeRange: timeRangeSchema.optional(),
});

export const RunDueReportsSchema = z.object({});

export const CreateEmbedTokenSchema = z.object({
  dashboardId: z.string().min(1),
  role: roleSchema.optional().default("viewer"),
  expiresInSeconds: z.number().int().positive().optional().default(3600),
});

export const VerifyEmbedTokenSchema = z.object({ token: z.string().min(1) });

export const CreateApiKeySchema = z.object({
  name: z.string().optional(),
  scopes: z.array(z.enum(["read", "write", "manage", "export", "embed", "alerts"])).optional(),
  owner: z.string().optional(),
});

export const ListApiKeysSchema = z.object({});

export const RevokeApiKeySchema = z.object({ keyId: z.string().min(1) });

export const CheckPermissionSchema = z.object({
  role: roleSchema,
  permission: z.enum(["read", "write", "manage", "export", "embed", "alerts", "api"]),
});