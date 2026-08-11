import { z } from "zod";

export const GetMetricsSchema = z.object({
    metric: z.string().min(1, "Metric name is required"),
    timeRange: z.enum(["1h", "24h", "7d", "30d"], "Time range is required").optional().default("24h")
});

export const GetChartDataSchema = z.object({
    chartType: z.enum(["line", "bar", "pie", "doughnut"], "Chart type is required"),
    dataset: z.string().min(1, "Dataset name is required")
});

export const GetInsightsSchema = z.object({
    category: z.string().min(1, "Category is required")
});
