# AI Analytics Platform

A production-grade AI analytics platform that ingests data from multiple sources, streams live metrics, detects anomalies, forecasts trends, builds custom dashboards, schedules exports, and exposes everything through a REST + MCP API.

## Features

- **Multi-data-source**: REST API, CSV, database (SQL proxy), and webhook ingestion adapters
- **Real-time metrics**: sliding-window metrics, live SSE stream, alert thresholds
- **Predictive insights**: trend forecasting with confidence intervals, anomaly detection, what-if analysis
- **Custom widgets**: user-configurable dashboard builder (line, bar, pie, metric, insights, forecast)
- **Role-based views**: admin / analyst / viewer permissions
- **Export**: scheduled PDF/CSV/JSON reports with email delivery
- **Embeddable**: HMAC-signed iframe embed tokens
- **API**: scoped REST API keys and full MCP tool surface

## Quick Start

```bash
npm install
cp .env.example .env
npm run serve   # HTTP + REST + SSE + MCP-SSE on :8080
```

## Testing

```bash
npm test
```

## Project Structure

```
src/
├── app.js          # Service wiring + seed data
├── index.js        # MCP stdio entrypoint
├── server.js       # HTTP server (REST, SSE, embeds, MCP-SSE)
├── mcpServer.js    # MCP tool registry
├── schemas.js      # Zod validation for every tool/endpoint
├── metrics.js      # Aggregation engine + bucketization
├── analytics.js    # Regression, forecasting, anomaly detection, what-if
├── alerts.js       # Threshold rule engine
├── dashboards.js   # Dashboard + widget builder
├── reports.js      # Scheduled CSV/PDF/JSON reports + email dispatch
├── sources.js      # REST / CSV / database / webhook adapters
├── embed.js        # HMAC embed tokens
├── apikeys.js      # Scoped API keys
├── rbac.js         # Role-based permissions
├── csv.js          # CSV parser/serializer
├── pdf.js          # Minimal PDF writer
├── bus.js          # Event bus for live streaming
└── seed.js         # Demo data (first run only)
```

## License

MIT