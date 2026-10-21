import { uid, nowIso } from "./util.js";

const OPERATORS = ["gt", "gte", "lt", "lte", "eq", "ne", "pct_change_gt", "pct_change_lt"];
const SEVERITIES = ["info", "warning", "critical"];

function compare(a, b, op) {
  switch (op) {
    case "gt":
      return a > b;
    case "gte":
      return a >= b;
    case "lt":
      return a < b;
    case "lte":
      return a <= b;
    case "eq":
      return a === b;
    case "ne":
      return a !== b;
    default:
      return false;
  }
}

export class AlertEngine {
  constructor(store, metrics, bus) {
    this.store = store;
    this.metrics = metrics;
    this.bus = bus;
  }

  _rules() {
    return this.store.get("alert_rules") || [];
  }

  setRule(rule) {
    if (!OPERATORS.includes(rule.operator)) throw new Error(`Unsupported operator "${rule.operator}"`);
    if (!SEVERITIES.includes(rule.severity)) throw new Error(`Unsupported severity "${rule.severity}"`);
    if (rule.metric && !["value", "average", "count"].includes(rule.evaluateOn || "value")) {
      throw new Error("evaluateOn must be value, average, or count");
    }
    const record = {
      id: rule.id || uid("rule"),
      name: rule.name || `${rule.metric} ${rule.operator} ${rule.threshold}`,
      metric: rule.metric,
      operator: rule.operator,
      threshold: rule.threshold,
      evaluateOn: rule.evaluateOn || "value",
      windowMinutes: rule.windowMinutes || 60,
      severity: rule.severity || "warning",
      enabled: rule.enabled !== false,
      createdAt: nowIso(),
    };
    const all = this._rules().filter((r) => r.id !== record.id);
    all.push(record);
    this.store.set("alert_rules", all);
    return record;
  }

  listRules() {
    return this._rules();
  }

  removeRule(id) {
    const all = this._rules().filter((r) => r.id !== id);
    this.store.set("alert_rules", all);
    return { removed: id };
  }

  _fired() {
    return this.store.get("alerts") || [];
  }

  async evaluateAll({ sourceId } = {}) {
    const fired = this._fired();
    const newAlerts = [];
    const now = Date.now();
    for (const rule of this._rules()) {
      if (!rule.enabled) continue;
      const windowStart = now - rule.windowMinutes * 60000;
      const { points } = await this.metrics.series({
        metric: rule.metric,
        sourceId,
        timeRange: "24h",
      });
      const inWindow = points.filter((p) => p.t >= windowStart);
      if (inWindow.length === 0) continue;
      const values = inWindow.map((p) => p.v);
      let current;
      if (rule.evaluateOn === "average") {
        current = values.reduce((a, b) => a + b, 0) / values.length;
      } else if (rule.evaluateOn === "count") {
        current = values.length;
      } else {
        current = values[values.length - 1];
      }
      let triggered = compare(current, rule.threshold, rule.operator);
      if (!triggered && rule.operator.startsWith("pct_change_")) {
        const first = values[0];
        const change = first === 0 ? 0 : ((current - first) / first) * 100;
        const op = rule.operator === "pct_change_gt" ? "gt" : "lt";
        triggered = compare(change, rule.threshold, op);
      }
      if (triggered) {
        const alert = {
          id: uid("alert"),
          ruleId: rule.id,
          name: rule.name,
          metric: rule.metric,
          current,
          threshold: rule.threshold,
          operator: rule.operator,
          severity: rule.severity,
          status: "open",
          firedAt: nowIso(),
        };
        newAlerts.push(alert);
        fired.push(alert);
        this.bus.publish("alert.fired", alert);
      }
    }
    this.store.set("alerts", fired);
    return { evaluated: this._rules().filter((r) => r.enabled).length, fired: newAlerts.length, alerts: newAlerts };
  }

  list({ status } = {}) {
    const alerts = this._fired().sort((a, b) => new Date(b.firedAt) - new Date(a.firedAt));
    return status ? alerts.filter((a) => a.status === status) : alerts;
  }

  acknowledge(id, by) {
    const alerts = this._fired();
    const alert = alerts.find((a) => a.id === id);
    if (!alert) throw new Error(`Alert "${id}" not found`);
    alert.status = "acknowledged";
    alert.acknowledgedAt = nowIso();
    alert.acknowledgedBy = by || "system";
    this.store.set("alerts", alerts);
    return alert;
  }
}