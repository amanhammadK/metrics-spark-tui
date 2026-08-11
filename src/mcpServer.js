import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { GetMetricsSchema, GetChartDataSchema, GetInsightsSchema } from "./schemas.js";

export class AiPoweredDashboardServer {
    constructor() {
        this.server = new McpServer({
            name: "ai-powered-dashboard-template",
            version: "0.1.0"
        });
        this.setupTools();
    }

    setupTools() {
        this.server.tool(
            "get_metrics",
            "Get analytics metrics for a given time range",
            GetMetricsSchema.shape,
            async (args) => {
                return {
                    content: [{ type: "text", text: `Metric "${args.metric}" for ${args.timeRange}: value retrieved` }]
                };
            }
        );

        this.server.tool(
            "get_chart_data",
            "Get data formatted for chart visualization",
            GetChartDataSchema.shape,
            async (args) => {
                return {
                    content: [{ type: "text", text: `${args.chartType} chart data for dataset "${args.dataset}" retrieved` }]
                };
            }
        );

        this.server.tool(
            "get_insights",
            "Get AI-powered insights for a category",
            GetInsightsSchema.shape,
            async (args) => {
                return {
                    content: [{ type: "text", text: `Insights for category "${args.category}" generated` }]
                };
            }
        );
    }

    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.log("AI-Powered Dashboard MCP Server running on stdio");
    }
}
