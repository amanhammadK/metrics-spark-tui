import { uid, nowIso } from "./util.js";
import { assertPermission } from "./rbac.js";

const WIDGET_TYPES = ["line", "bar", "pie", "doughnut", "area", "scatter", "metric", "table", "insights", "anomalies", "forecast"];

export class DashboardBuilder {
  constructor(store, metrics) {
    this.store = store;
    this.metrics = metrics;
  }

  _all() {
    return this.store.get("dashboards") || [];
  }

  create({ name, description, owner, role = "analyst" }) {
    const dashboard = {
      id: uid("db"),
      name: name || "Untitled dashboard",
      description: description || "",
      owner: owner || "system",
      role: role,
      widgets: [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    const all = this._all();
    all.push(dashboard);
    this.store.set("dashboards", all);
    return dashboard;
  }

  list() {
    return this._all().map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      widgetCount: d.widgets.length,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));
  }

  get(id) {
    const found = this._all().find((d) => d.id === id);
    if (!found) throw new Error(`Dashboard "${id}" not found`);
    return found;
  }

  update(id, patch, { role = "viewer" } = {}) {
    assertPermission(role, "write");
    const all = this._all();
    const idx = all.findIndex((d) => d.id === id);
    if (idx === -1) throw new Error(`Dashboard "${id}" not found`);
    all[idx] = { ...all[idx], ...patch, updatedAt: nowIso() };
    this.store.set("dashboards", all);
    return all[idx];
  }

  delete(id, { role = "viewer" } = {}) {
    assertPermission(role, "manage");
    const all = this._all().filter((d) => d.id !== id);
    this.store.set("dashboards", all);
    return { removed: id };
  }

  addWidget(id, widget, { role = "viewer" } = {}) {
    assertPermission(role, "write");
    const dashboard = this.get(id);
    if (!WIDGET_TYPES.includes(widget.type)) {
      throw new Error(`Unsupported widget type "${widget.type}"`);
    }
    const record = {
      id: uid("w"),
      dashboardId: id,
      type: widget.type,
      title: widget.title || widget.type,
      dataset: widget.dataset,
      metric: widget.metric,
      groupBy: widget.groupBy,
      options: widget.options || {},
      size: widget.size || "medium",
      order: dashboard.widgets.length,
      createdAt: nowIso(),
    };
    dashboard.widgets.push(record);
    this.update(id, { widgets: dashboard.widgets }, { role: "admin" });
    return record;
  }

  updateWidget(dashboardId, widgetId, patch, { role = "viewer" } = {}) {
    assertPermission(role, "write");
    const dashboard = this.get(dashboardId);
    const widget = dashboard.widgets.find((w) => w.id === widgetId);
    if (!widget) throw new Error(`Widget "${widgetId}" not found`);
    Object.assign(widget, patch, { updatedAt: nowIso() });
    this.update(dashboardId, { widgets: dashboard.widgets }, { role: "admin" });
    return widget;
  }

  removeWidget(dashboardId, widgetId, { role = "viewer" } = {}) {
    assertPermission(role, "write");
    const dashboard = this.get(dashboardId);
    dashboard.widgets = dashboard.widgets.filter((w) => w.id !== widgetId);
    this.update(dashboardId, { widgets: dashboard.widgets }, { role: "admin" });
    return { removed: widgetId };
  }

  async render(id, { role = "viewer", timeRange = "24h" } = {}) {
    assertPermission(role, "read");
    const dashboard = this.get(id);
    const rendered = [];
    for (const widget of dashboard.widgets) {
      try {
        let data;
        if (widget.type === "metric") {
          data = await this.metrics.compute({
            metric: widget.metric,
            timeRange,
            sourceId: widget.dataset,
            aggregation: widget.options.aggregation || "avg",
          });
        } else if (["line", "bar", "area", "scatter"].includes(widget.type)) {
          data = await this.metrics.bucketize({
            metric: widget.metric || widget.dataset,
            sourceId: widget.dataset,
            timeRange,
            aggregation: widget.options.aggregation || "sum",
          });
        } else if (["pie", "doughnut"].includes(widget.type)) {
          data = await this.metrics.bucketize({
            metric: widget.metric || widget.dataset,
            sourceId: widget.dataset,
            timeRange,
            aggregation: "sum",
          });
        } else if (widget.type === "insights") {
          data = await this.metrics.insights({
            metric: widget.metric || widget.dataset,
            timeRange: "90d",
            depth: "predictive",
          });
        } else if (widget.type === "anomalies") {
          const { points } = await this.metrics.series({
            metric: widget.metric || widget.dataset,
            timeRange: "90d",
          });
          const { detectAnomalies } = await import("./analytics.js");
          data = { anomalies: detectAnomalies(points.map((p) => p.v)) };
        } else if (widget.type === "forecast") {
          const { points } = await this.metrics.series({
            metric: widget.metric || widget.dataset,
            timeRange: "90d",
          });
          const { forecastSeries } = await import("./analytics.js");
          data = forecastSeries(points.map((p) => p.v), widget.options.horizon || 6);
        } else {
          data = await this.metrics.bucketize({
            metric: widget.metric || widget.dataset,
            sourceId: widget.dataset,
            timeRange,
            aggregation: "sum",
          });
        }
        rendered.push({ widget, data });
      } catch (err) {
        rendered.push({ widget, error: err.message });
      }
    }
    return {
      id: dashboard.id,
      name: dashboard.name,
      description: dashboard.description,
      role,
      timeRange,
      widgetCount: rendered.length,
      widgets: rendered,
      renderedAt: nowIso(),
    };
  }
}