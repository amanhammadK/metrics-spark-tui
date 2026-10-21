import { stringifyCsv } from "./csv.js";
import { buildPdf } from "./pdf.js";
import { uid, nowIso, toInt } from "./util.js";

const FORMATS = ["csv", "pdf", "json"];

function isDue(schedule, lastRunAt) {
  const now = Date.now();
  const last = lastRunAt ? new Date(lastRunAt).getTime() : 0;
  if (schedule.type === "interval") {
    return now - last >= toInt(schedule.minutes, 60) * 60000;
  }
  if (schedule.type === "daily") {
    const lastDate = last ? new Date(last) : new Date(0);
    return now - last >= 24 * 3600 * 1000 && now - lastDate >= 23 * 3600 * 1000;
  }
  if (schedule.type === "weekly") {
    return now - last >= 7 * 24 * 3600 * 1000;
  }
  return false;
}

export class ReportEngine {
  constructor(store, metrics, dashboards, emailDispatcher) {
    this.store = store;
    this.metrics = metrics;
    this.dashboards = dashboards;
    this.email = emailDispatcher;
  }

  _all() {
    return this.store.get("reports") || [];
  }

  schedule(spec) {
    if (!FORMATS.includes(spec.format)) throw new Error(`Unsupported format "${spec.format}"`);
    if (!spec.schedule || !spec.schedule.type) throw new Error("A schedule is required");
    const report = {
      id: spec.id || uid("rep"),
      name: spec.name || `Report ${spec.dashboardId}`,
      dashboardId: spec.dashboardId,
      format: spec.format,
      schedule: spec.schedule,
      emailTo: spec.emailTo || [],
      timeRange: spec.timeRange || "30d",
      enabled: spec.enabled !== false,
      lastRunAt: null,
      lastResult: null,
      createdAt: nowIso(),
    };
    const all = this._all().filter((r) => r.id !== report.id);
    all.push(report);
    this.store.set("reports", all);
    return report;
  }

  list() {
    return this._all();
  }

  cancel(id) {
    const all = this._all().filter((r) => r.id !== id);
    this.store.set("reports", all);
    return { removed: id };
  }

  async generate({ reportId, format, dashboardId, timeRange }) {
    const report = reportId
      ? this._all().find((r) => r.id === reportId)
      : null;
    const fmt = format || report?.format || "csv";
    const dbId = dashboardId || report?.dashboardId;
    const range = timeRange || report?.timeRange || "30d";
    const rendered = await this.dashboards.render(dbId, { role: "admin", timeRange: range });
    const rows = rendered.widgets.map((w) => ({
      widgetId: w.widget.id,
      widgetType: w.widget.type,
      title: w.widget.title,
      error: w.error || "",
    }));

    let content;
    let fileName;
    let mime;
    if (fmt === "csv") {
      content = stringifyCsv(rows);
      fileName = `report_${dbId}_${Date.now()}.csv`;
      mime = "text/csv";
    } else if (fmt === "pdf") {
      const lines = [
        `Dashboard: ${rendered.name}`,
        `Generated: ${rendered.renderedAt}`,
        `Widgets: ${rendered.widgetCount}`,
        "",
        ...rows.map((r) => `${r.widgetType} | ${r.title}${r.error ? ` | error: ${r.error}` : ""}`),
      ];
      content = buildPdf(`Report: ${rendered.name}`, lines);
      fileName = `report_${dbId}_${Date.now()}.pdf`;
      mime = "application/pdf";
    } else {
      content = Buffer.from(JSON.stringify(rendered, null, 2), "utf8");
      fileName = `report_${dbId}_${Date.now()}.json`;
      mime = "application/json";
    }

    const result = {
      reportId,
      dashboardId: dbId,
      format: fmt,
      timeRange: range,
      fileName,
      mime,
      bytes: Buffer.isBuffer(content) ? content.length : Buffer.byteLength(content),
      generatedAt: nowIso(),
    };

    if (report) {
      report.lastRunAt = nowIso();
      report.lastResult = { ...result, delivered: [] };
      this._save(report);
    }
    return { ...result, content: Buffer.isBuffer(content) ? content.toString("base64") : content };
  }

  _save(report) {
    const all = this._all().map((r) => (r.id === report.id ? report : r));
    this.store.set("reports", all);
  }

  async runDue() {
    const results = [];
    for (const report of this._all()) {
      if (!report.enabled) continue;
      if (!isDue(report.schedule, report.lastRunAt)) continue;
      const gen = await this.generate({ reportId: report.id });
      const delivered = [];
      for (const to of report.emailTo) {
        delivered.push(await this.email.send(to, `Scheduled report: ${report.name}`, gen.fileName));
      }
      report.lastResult = { ...gen, delivered };
      this._save(report);
      results.push({ reportId: report.id, generatedAt: gen.generatedAt, delivered });
    }
    return { ran: results.length, results };
  }
}

export class EmailDispatcher {
  constructor({ webhookUrl = process.env.REPORT_EMAIL_WEBHOOK_URL || "", from = process.env.REPORT_EMAIL_FROM || "reports@analytics.local" } = {}) {
    this.webhookUrl = webhookUrl;
    this.from = from;
  }

  async send(to, subject, attachment) {
    if (this.webhookUrl) {
      try {
        const res = await fetch(this.webhookUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ to, subject, from: this.from, attachment, attachmentName: attachment }),
        });
        return { to, status: res.ok ? "sent" : "failed", via: "webhook", httpStatus: res.status };
      } catch (err) {
        return { to, status: "failed", via: "webhook", error: err.message };
      }
    }
    return { to, subject, via: "logged", status: "queued", note: "No REPORT_EMAIL_WEBHOOK_URL configured; message logged" };
  }
}