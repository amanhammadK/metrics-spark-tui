import { round2 } from "./util.js";

export function linearRegression(values) {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] || 0, r2: 1 };
  const xs = values.map((_, i) => i);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (values[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    ssRes += (values[i] - (intercept + slope * xs[i])) ** 2;
    ssTot += (values[i] - meanY) ** 2;
  }
  return { slope, intercept, r2: ssTot === 0 ? 1 : round2(1 - ssRes / ssTot) };
}

export function forecastSeries(values, horizon = 6) {
  if (!values.length) return { points: [], baseline: values };
  const model = linearRegression(values);
  const lastIdx = values.length - 1;
  const residuals = values.map((v, i) => v - (model.intercept + model.slope * i));
  const residualStd = Math.sqrt(
    residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, residuals.length - 1)
  );
  const points = [];
  for (let h = 1; h <= horizon; h++) {
    const idx = lastIdx + h;
    const point = model.intercept + model.slope * idx;
    const lower = point - 1.96 * residualStd * Math.sqrt(1 + 1 / values.length);
    const upper = point + 1.96 * residualStd * Math.sqrt(1 + 1 / values.length);
    points.push({
      step: idx + 1,
      predicted: round2(point),
      lower: round2(Math.min(lower, upper)),
      upper: round2(Math.max(lower, upper)),
      confidence: Math.max(60, 95 - h * 4),
    });
  }
  return { points, baseline: values, model: { slope: round2(model.slope), intercept: round2(model.intercept), r2: model.r2 } };
}

export function exponentialSmooth(values, alpha = 0.3) {
  let level = values[0] || 0;
  const out = [level];
  for (let i = 1; i < values.length; i++) {
    level = alpha * values[i] + (1 - alpha) * level;
    out.push(level);
  }
  return out;
}

export function detectAnomalies(values, { method = "zscore", threshold = 2.0 } = {}) {
  if (values.length < 4) return [];
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const std = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);

  if (method === "iqr") {
    const sorted = [...values].sort((a, b) => a - b);
    const q1 = sorted[Math.floor(sorted.length * 0.25)];
    const q3 = sorted[Math.floor(sorted.length * 0.75)];
    const iqr = q3 - q1;
    const lower = q1 - 1.5 * iqr;
    const upper = q3 + 1.5 * iqr;
    return values
      .map((v, i) => ({ index: i, value: v, outlier: v < lower || v > upper }))
      .filter((a) => a.outlier);
  }

  return values
    .map((v, i) => ({
      index: i,
      value: v,
      zScore: round2(std === 0 ? 0 : Math.abs(v - mean) / std),
    }))
    .filter((a) => a.zScore >= threshold);
}

export function runWhatIf(values, scenario) {
  const { changePercent, growthRate, override } = scenario;
  let projected;
  if (Array.isArray(override) && override.length === values.length) {
    projected = override;
  } else if (changePercent !== undefined) {
    projected = values.map((v) => v * (1 + changePercent / 100));
  } else if (growthRate !== undefined) {
    projected = [];
    let prev = values[0];
    projected.push(prev);
    for (let i = 1; i < values.length; i++) {
      prev = values[i - 1] * (1 + growthRate / 100);
      projected.push(values[i] !== undefined ? values[i] * (1 + growthRate / 100) : prev);
    }
  } else {
    projected = values;
  }
  const baseTotal = values.reduce((a, b) => a + b, 0);
  const projectedTotal = projected.reduce((a, b) => a + b, 0);
  const deltaPct = baseTotal === 0 ? 0 : round2(((projectedTotal - baseTotal) / baseTotal) * 100);
  return {
    scenario,
    baseline: values,
    projected: projected.map(round2),
    baselineTotal: round2(baseTotal),
    projectedTotal: round2(projectedTotal),
    deltaPct,
    impact: Math.abs(deltaPct) > 20 ? "high" : Math.abs(deltaPct) > 5 ? "medium" : "low",
  };
}