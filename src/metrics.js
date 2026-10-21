import { round2, nowIso } from "./util.js";
import { detectAnomalies, forecastSeries } from "./analytics.js";

const RANGES = {
  "1h": { ms: 3600 * 1000, buckets: 12 },
  "24h": { ms: 24 * 3600 * 1000, buckets: 24 },
  "7d": { ms: 7 * 24 * 3600 * 1000, buckets: 28 },
  "30d": { ms: 30 * 24 * 3600 * 1000, buckets: 30 },
  "90d": { ms: 90 * 24 * 3600 * 1000, buckets: 30 },
};

const AGGREGATIONS = ["sum", "avg", "min", "max", "count", "p50", "p95", "p99"];

function percentile(sorted, p) {
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

function aggregate(values, method) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  switch (method) {
    case "sum":
      return values.reduce((a, b) => a + b, 0);
    case "min":
      return sorted[0];
    case "max":
      return sorted[sorted.length - 1];
    case "count":
      return values.length;
    case "p50":
      return percentile(sorted, 50);
    case "p95":
      return percentile(sorted, 95);
    case "p99":
      return percentile(sorted, 99);
    default:
      return values.reduce((a, b) => a + b, 0) / values.length;
  }
}

export class MetricsEngine {
  constructor(store, sources) {
    this.store = store;
    this.sources = sources;
  }

  record(metric, value, { sourceId = "manual", t, metadata } = {}) {
    const event = {
      id: `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      sourceId,
      metric,
      value,
      metadata: metadata || {},
      t: t ? new Date(t).getTime() : Date.now(),
      receivedAt: nowIso(),
    };
    this.store.push("events", event);
    return event;
  }

  listMetrics() {
    const events = this.store.get("events") || [];
    const byMetric = {};
    for (const e of events) byMetric[e.metric] = (byMetric[e.metric] || 0) + 1;
    return Object.entries(byMetric).map(([metric, count]) => ({ metric, events: count }));
  }

  async series({ metric, sourceId, timeRange }) {
    const range = RANGES[timeRange] || RANGES["24h"];
    const cutoff = Date.now() - range.ms;
    let points = [];

    const events = this.store.get("events") || [];
    for (const e of events) {
      if (e.metric !== metric) continue;
      if (sourceId && e.sourceId !== sourceId) continue;
      if (e.t < cutoff) continue;
      points.push({ t: e.t, v: e.value });
    }

    if (sourceId && this.sources) {
      try {
        const source = this.sources.get(sourceId);
        const fetched = await this.sources.fetchSeries(source, { metric, timeRange });
        for (const p of fetched) {
          if (p.t >= cutoff) points.push({ t: p.t, v: p.v });
        }
      } catch (err) {
        points = points.length ? points : [];
      }
    }

    points.sort((a, b) => a.t - b.t);
    return { points, range };
  }

  async bucketize({ metric, sourceId, timeRange, aggregation }) {
    const { points, range } = await this.series({ metric, sourceId, timeRange });
    if (points.length === 0) {
      return { labels: [], values: [], dataPoints: 0, total: 0, average: 0, min: 0, max: 0, computedAt: nowIso() };
    }
    const bucketMs = range.ms / range.buckets;
    const buckets = Array.from({ length: range.buckets }, () => []);
    const now = Date.now();
    for (const p of points) {
      const idx = Math.max(0, Math.min(range.buckets - 1, Math.floor((now - p.t) / bucketMs)));
      buckets[range.buckets - 1 - idx].push(p.v);
    }
    const labels = buckets.map((b, i) => {
      const time = new Date(now - (range.buckets - 1 - i) * bucketMs);
      return range.ms <= 86400000 ? time.toISOString().slice(11, 19) : time.toISOString().slice(5, 10);
    });
    const values = buckets.map((b) => round2(aggregate(b, aggregation)));
    const flat = buckets.flat();
    return {
      labels,
      values,
      dataPoints: points.length,
      total: round2(aggregate(flat, "sum")),
      average: round2(aggregate(flat, "avg")),
      min: round2(aggregate(flat, "min")),
      max: round2(aggregate(flat, "max")),
      computedAt: nowIso(),
    };
  }

  async compute({ metric, timeRange = "24h", sourceId, aggregation = "avg" }) {
    const agg = AGGREGATIONS.includes(aggregation) ? aggregation : "avg";
    const { points } = await this.series({ metric, sourceId, timeRange });
    if (points.length === 0) {
      return {
        metric,
        timeRange,
        source: sourceId || "all",
        aggregation: agg,
        value: 0,
        dataPoints: 0,
        trendPct: 0,
        computedAt: nowIso(),
        message: "No data points in the requested range",
      };
    }
    const values = points.map((p) => p.v);
    const value = aggregate(values, agg);
    const first = values[0];
    const last = values[values.length - 1];
    const trendPct = first === 0 ? 0 : round2(((last - first) / first) * 100);
    return {
      metric,
      timeRange,
      source: sourceId || "all",
      aggregation: agg,
      value: round2(value),
      dataPoints: values.length,
      trendPct,
      min: round2(aggregate(values, "min")),
      max: round2(aggregate(values, "max")),
      stddev: round2(
        Math.sqrt(values.reduce((s, v) => s + (v - value) ** 2, 0) / values.length)
      ),
      computedAt: nowIso(),
    };
  }

  async insights({ metric, timeRange = "90d", sourceId, depth = "detailed" }) {
    const { points } = await this.series({ metric, sourceId, timeRange });
    const values = points.map((p) => p.v);
    if (values.length < 3) {
      return { metric, depth, insightCount: 0, insights: [], message: "Not enough data for insights" };
    }
    const insights = [];
    const first = values[0];
    const last = values[values.length - 1];
    const trendPct = first === 0 ? 0 : ((last - first) / first) * 100;
    insights.push({
      type: "trend",
      title: `${metric} shows a ${trendPct >= 0 ? "upward" : "downward"} trend`,
      detail: `${trendPct >= 0 ? "Increased" : "Decreased"} ${Math.abs(round2(trendPct))}% over the period`,
      impact: Math.abs(trendPct) > 20 ? "high" : "medium",
    });

    const anomalies = detectAnomalies(values);
    if (anomalies.length > 0) {
      insights.push({
        type: "anomaly",
        title: `${anomalies.length} anomalous point(s) detected in ${metric}`,
        details: anomalies.map((a) => ({ index: a.index, value: a.value, zScore: a.zScore })),
        severity: anomalies.some((a) => (a.zScore || 0) > 2.5) ? "critical" : "warning",
      });
    }

    if (depth === "predictive") {
      const forecast = forecastSeries(values, 6);
      insights.push({
        type: "prediction",
        title: `6-period forecast for ${metric}`,
        forecast: forecast.points,
        model: forecast.model,
        methodology: "Linear regression with 95% confidence intervals",
      });
    }
    return { metric, depth, insightCount: insights.length, insights };
  }

  async whatIf({ metric, timeRange = "90d", scenario }) {
    const { points } = await this.series({ metric, sourceId: undefined, timeRange });
    const values = points.map((p) => p.v);
    if (values.length === 0) return { message: "No data available for what-if analysis" };
    const { runWhatIf } = await import("./analytics.js");
    return runWhatIf(values, scenario);
  }
}