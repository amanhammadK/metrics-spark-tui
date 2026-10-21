# AI Analytics Platform

Production-grade AI analytics platform built as a deployable Node.js service. Ingest data from multiple sources, stream live metrics, detect anomalies, forecast trends, build custom dashboards, schedule reports, embed dashboards in clients, and access everything programmatically through a REST + MCP API.

## Quick Start

```bash
npm install
cp .env.example .env
# Edit .env (set EMBED_SIGNING_SECRET and optional integrations)
npm run serve        # HTTP server on :8080 (REST API, SSE, embeds, MCP over SSE)
npm run dev          # watch mode
npm start            # MCP stdio server (for local agents)
npm test             # test suite
```

## Feature Overview

| Capability | What it does |
|---|---|
| **Multi-data-source** | REST API, CSV (inline or URL), database (SQL proxy), and webhook ingestion adapters |
| **Real-time metrics** | Event ingestion, sliding-window live metrics, SSE stream at `/api/v1/stream`, alert thresholds |
| **Predictive insights** | Trend regression with confidence intervals, anomaly detection (z-score / IQR), what-if simulation |
| **Custom widgets** | User-configurable dashboard builder: line, bar, pie, metric, table, insights, anomaly, forecast widgets |
| **Role-based views** | `admin` / `analyst` / `viewer` permissions enforced on every operation |
| **Export** | Scheduled CSV / PDF / JSON reports with email delivery via webhook transport |
| **Embeddable** | HMAC-signed embed tokens; iframe-ready dashboard at `/embed/:token` |
| **Programmatic API** | Full REST API with scoped API keys; MCP tools for agent access |

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | HTTP port (default `8080`) |
| `DATA_DIR` | No | Persistent JSON store directory (default `./data`) |
| `EMBED_SIGNING_SECRET` | **Yes (prod)** | HMAC secret for embed tokens |
| `DATABASE_QUERY_ENDPOINT` | No | SQL proxy endpoint for database sources |
| `REPORT_EMAIL_WEBHOOK_URL` | No | Email transport for scheduled report delivery |
| `REPORT_EMAIL_FROM` | No | From address for report emails |

## MCP Tools

Agents can drive the platform over MCP (stdio or SSE):

- **Ingestion**: `register_data_source`, `list_data_sources`, `remove_data_source`, `ingest_event`
- **Metrics**: `get_metrics`, `get_chart_data`, `list_metrics`, `stream_metrics`
- **Alerts**: `set_alert_rule`, `list_alert_rules`, `remove_alert_rule`, `evaluate_alerts`, `list_alerts`, `acknowledge_alert`
- **Insights**: `get_insights`, `run_what_if`
- **Dashboards**: `create_dashboard`, `list_dashboards`, `get_dashboard`, `update_dashboard`, `delete_dashboard`, `add_widget`, `update_widget`, `remove_widget`, `render_dashboard`
- **Reports**: `schedule_report`, `list_reports`, `cancel_report`, `generate_report`, `run_due_reports`
- **Platform**: `create_embed_token`, `verify_embed_token`, `create_api_key`, `list_api_keys`, `revoke_api_key`, `check_permission`

## REST API

Authenticate with `Authorization: Bearer <api_key>` (create keys via `POST /api/v1/apikeys`).

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Service health + metrics |
| POST | `/api/v1/ingest/:sourceId` | Webhook ingestion |
| POST | `/api/v1/events` | Direct metric event ingestion |
| GET | `/api/v1/metrics` | List metrics |
| GET | `/api/v1/metrics/:metric` | Aggregated metric query |
| GET | `/api/v1/chart/:metric` | Chart dataset |
| GET | `/api/v1/alerts` | Fired alerts |
| POST | `/api/v1/alerts/evaluate` | Evaluate alert rules |
| GET | `/api/v1/dashboards` | List dashboards |
| GET | `/api/v1/dashboards/:id` | Rendered dashboard |
| GET | `/api/v1/stream` | SSE live metric stream |
| POST | `/api/v1/apikeys` | Create API key |
| GET | `/api/v1/apikeys` | List API keys |
| DELETE | `/api/v1/apikeys/:id` | Revoke API key |
| GET | `/embed/:token` | Embeddable dashboard HTML |

## Embedding a Dashboard

```bash
# 1. Create an embed token (MCP tool or signed manually)
TOKEN=$(curl -s -X POST localhost:8080/api/v1/apikeys | jq -r .secret)

# 2. Iframe it into a client app
<iframe src="https://analytics.example.com/embed/TOKEN" width="100%" height="600"></iframe>
```

Tokens are HMAC-signed and expire. `X-Frame-Options: ALLOWALL` permits framing.

## Docker

```bash
docker build -t ai-analytics-platform .
docker run -p 8080:8080 --env-file .env -v ./data:/app/data ai-analytics-platform
```

## Health Check

```bash
curl http://localhost:8080/health
```

## API (MCP)

- **SSE endpoint:** `http://localhost:8080/sse`
- **Message endpoint:** `http://localhost:8080/message?sessionId=<id>`

## Persistence

All data (sources, events, dashboards, alerts, reports, API keys) persists atomically to `DATA_DIR`. Point it at a durable volume in production.

## License

MIT