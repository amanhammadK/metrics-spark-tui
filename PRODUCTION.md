# ai-powered-dashboard-template

AI-powered analytics dashboard template with real-time metrics and insights

## Quick Start

```bash
npm install
cp .env.example .env
# Edit .env with your credentials
npm run dev
```

## Environment Variables

| Variable | Required |
|----------|----------|
| `OPENAI_API_KEY` | Required |

Copy `.env.example` to `.env` and fill in values.


## Tools

- **get_metrics** — Get dashboard metrics
- **get_chart_data** — Get data for charts

## Docker

```bash
docker build -t ai-powered-dashboard-template .
docker run -p 8080:8080 --env-file .env ai-powered-dashboard-template
```

## Health Check

```bash
curl http://localhost:8080/health
```

## API

Connect via MCP protocol:
- **SSE endpoint:** `http://localhost:8080/sse`
- **Message endpoint:** `http://localhost:8080/message`

## License

MIT
