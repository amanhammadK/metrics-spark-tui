import { parseCsv, rowsToSeries } from "./csv.js";
import { uid, nowIso } from "./util.js";

export const SOURCE_TYPES = ["rest", "csv", "database", "webhook"];
const DB_QUERY_ENDPOINT = process.env.DATABASE_QUERY_ENDPOINT || "";

export class SourceRegistry {
  constructor(store, { fetchImpl = globalThis.fetch } = {}) {
    this.store = store;
    this.fetchImpl = fetchImpl;
  }

  _all() {
    return this.store.get("sources") || [];
  }

  register(source) {
    if (!SOURCE_TYPES.includes(source.type)) {
      throw new Error(`Unsupported source type "${source.type}". Must be one of: ${SOURCE_TYPES.join(", ")}`);
    }
    if (source.type === "rest" && !source.url) throw new Error("REST source requires a url");
    if (source.type === "csv" && !source.csvText && !source.url) {
      throw new Error("CSV source requires csvText or url");
    }
    if (source.type === "database" && !source.connection) throw new Error("Database source requires a connection config");
    const record = {
      id: source.id || uid("src"),
      name: source.name || source.type,
      type: source.type,
      config: source,
      status: "registered",
      createdAt: nowIso(),
    };
    const all = this._all();
    all.push(record);
    this.store.set("sources", all);
    return record;
  }

  list() {
    return this._all();
  }

  get(id) {
    const found = this._all().find((s) => s.id === id);
    if (!found) throw new Error(`Data source "${id}" not found`);
    return found;
  }

  remove(id) {
    const all = this._all().filter((s) => s.id !== id);
    this.store.set("sources", all);
    return { removed: id, remaining: all.length };
  }

  ingest(sourceId, payload) {
    const source = this.get(sourceId);
    if (source.type !== "webhook") throw new Error(`Source "${sourceId}" is not a webhook source`);
    const event = {
      id: uid("evt"),
      sourceId,
      metric: payload.metric || "event",
      value: Number.isFinite(parseFloat(payload.value)) ? parseFloat(payload.value) : 1,
      metadata: payload.metadata || {},
      t: payload.t ? new Date(payload.t).getTime() : Date.now(),
      receivedAt: nowIso(),
    };
    this.store.push("events", event);
    return event;
  }

  listEvents(sourceId) {
    const events = this.store.get("events") || [];
    return sourceId ? events.filter((e) => e.sourceId === sourceId) : events;
  }

  async fetchSeries(source, query = {}) {
    switch (source.type) {
      case "rest": {
        const url = new URL(source.config.url);
        for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
        const headers = source.config.headers || {};
        const res = await this.fetchImpl(url.toString(), { headers });
        if (!res.ok) throw new Error(`REST source failed with HTTP ${res.status}`);
        const data = await res.json();
        return rowsToSeries(Array.isArray(data) ? data : data.data || []);
      }
      case "csv": {
        let text = source.config.csvText || "";
        if (!text && source.config.url) {
          const res = await this.fetchImpl(source.config.url);
          if (!res.ok) throw new Error(`CSV source failed with HTTP ${res.status}`);
          text = await res.text();
        }
        return rowsToSeries(parseCsv(text));
      }
      case "database": {
        if (!DB_QUERY_ENDPOINT) {
          return [];
        }
        const res = await this.fetchImpl(DB_QUERY_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ connection: source.config.connection, sql: query.sql || "" }),
        });
        if (!res.ok) throw new Error(`Database proxy failed with HTTP ${res.status}`);
        const data = await res.json();
        return rowsToSeries(data.rows || []);
      }
      case "webhook": {
        return this.listEvents(source.id).map((e) => ({ t: e.t, v: e.value }));
      }
      default:
        return [];
    }
  }
}