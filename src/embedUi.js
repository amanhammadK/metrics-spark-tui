function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderEmbedHtml({ dashboard, token, baseUrl }) {
  const widgets = dashboard.widgets || [];
  const cards = widgets
    .map((w) => {
      const title = esc(w.widget.title);
      if (w.error) return `<div class="card"><h3>${title}</h3><p class="err">${esc(w.error)}</p></div>`;
      const data = w.data || {};
      if (w.widget.type === "metric") {
        return `<div class="card"><h3>${title}</h3><div class="big">${esc(data.value ?? "—")}</div><p>${esc(data.trendPct ?? 0)}% trend · ${esc(data.dataPoints ?? 0)} pts</p></div>`;
      }
      if (w.widget.type === "insights") {
        const list = (data.insights || []).map((i) => `<li><b>${esc(i.title)}</b> — ${esc(i.detail || i.methodology || "")}</li>`).join("");
        return `<div class="card"><h3>${title}</h3><ul>${list}</ul></div>`;
      }
      if (w.widget.type === "forecast") {
        const pts = (data.points || []).map((p) => `<li>${p.step}: ${p.predicted} (${p.lower}–${p.upper})</li>`).join("");
        return `<div class="card"><h3>${title}</h3><ul>${pts}</ul></div>`;
      }
      const bars = (data.values || [])
        .map((v, i) => `<div class="bar" style="width:${Math.max(4, (v / Math.max(...data.values, 1)) * 100)}%">${esc(data.labels?.[i] ?? "")} ${esc(v)}</div>`)
        .join("");
      return `<div class="card"><h3>${title}</h3><div class="bars">${bars}</div><p>${data.dataPoints} pts · total ${data.total}</p></div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(dashboard.name)}</title>
<style>
  body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 1rem; }
  header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
  h1 { font-size: 1.1rem; margin: 0; } h2 { font-size: 0.8rem; color: #94a3b8; font-weight: 500; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 1rem; }
  .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 1rem; }
  .card h3 { margin: 0 0 .5rem; font-size: .85rem; color: #94a3b8; text-transform: uppercase; letter-spacing: .04em; }
  .big { font-size: 1.8rem; font-weight: 700; }
  .bars { display: flex; flex-direction: column; gap: 4px; }
  .bar { background: #3b82f6; color: #fff; border-radius: 4px; padding: 2px 6px; font-size: .72rem; white-space: nowrap; overflow: hidden; }
  ul { margin: 0; padding-left: 1rem; font-size: .8rem; } li { margin-bottom: .35rem; }
  .err { color: #f87171; } footer { margin-top: 1rem; font-size: .7rem; color: #64748b; }
</style>
</head>
<body>
<header><h1>${esc(dashboard.name)}</h1><h2>${esc(dashboard.role)} view · ${esc(dashboard.timeRange)}</h2></header>
<div class="grid">${cards}</div>
<footer>Powered by AI Analytics Platform · token ${esc(String(token).slice(0, 12))}…</footer>
</body>
</html>`;
}