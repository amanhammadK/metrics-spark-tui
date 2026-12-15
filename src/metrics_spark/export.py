"""Exporters for Markdown tables, self-contained HTML/SVG snapshots, and JSON."""

from __future__ import annotations

import html
import json
import math
from collections.abc import Sequence

from metrics_spark.models import MetricSummary, ParseResult, Status, ThresholdRule
from metrics_spark.render import format_delta, format_number, render_sparkline
from metrics_spark.stats import match_threshold, resample_series

STATUS_COLORS: dict[Status, str] = {
    "ok": "#22c55e",
    "warn": "#eab308",
    "crit": "#ef4444",
}


def export_markdown(
    parse_result: ParseResult,
    summaries: Sequence[MetricSummary],
    *,
    spark_width: int = 24,
    include_histograms: bool = False,
) -> str:
    """Export metric summaries to a GitHub-flavored Markdown report."""
    lines = [
        "# Metrics Spark Report",
        "",
        f"- **Source:** `{parse_result.source}`",
        f"- **Format:** `{parse_result.detected_format}`",
        f"- **Records:** `{parse_result.records_read}`",
        f"- **Metrics:** `{len(summaries)}`",
        "",
        "## Percentile & Trend Summary",
        "",
        (
            "| Metric | Count | Min | Mean | p50 | p90 | p95 | p99 "
            "| Max | Delta | Status | Sparkline |"
        ),
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | :--- |",
    ]

    for s in summaries:
        spark = render_sparkline(s.values, width=spark_width, ascii_only=False, color=False)
        delta = format_delta(s, ascii_only=False)
        lines.append(
            f"| `{s.name}` | {s.count} | {format_number(s.minimum)} | {format_number(s.mean)} | "
            f"{format_number(s.p50)} | {format_number(s.p90)} | {format_number(s.p95)} | "
            f"{format_number(s.p99)} | {format_number(s.maximum)} | {delta} | "
            f"`{s.status.upper()}` | `{spark}` |"
        )

    if include_histograms:
        lines.extend(["", "## Histograms"])
        for s in summaries:
            lines.extend(
                [
                    "",
                    f"### `{s.name}`",
                    "",
                    "| Range | Count | Share |",
                    "| --- | ---: | ---: |",
                ]
            )
            for b in s.histogram:
                lines.append(
                    f"| `[{format_number(b.low)}, {format_number(b.high)}]` | "
                    f"{b.count} | {b.ratio * 100:.1f}% |"
                )

    return "\n".join(lines) + "\n"


def export_json(
    parse_result: ParseResult,
    summaries: Sequence[MetricSummary],
) -> str:
    """Export structured metric summaries and histograms as formatted JSON."""
    payload = {
        "source": parse_result.source,
        "format": parse_result.detected_format,
        "records_read": parse_result.records_read,
        "skipped_lines": parse_result.skipped_lines,
        "metrics": [
            {
                "name": s.name,
                "count": s.count,
                "min": s.minimum,
                "max": s.maximum,
                "mean": s.mean,
                "stddev": s.stddev,
                "sum": s.total,
                "first": s.first,
                "last": s.last,
                "p50": s.p50,
                "p90": s.p90,
                "p95": s.p95,
                "p99": s.p99,
                "delta_abs": s.delta_abs,
                "delta_pct": s.delta_pct,
                "window_delta_pct": s.window_delta_pct,
                "slope": s.slope,
                "status": s.status,
                "threshold_stat": s.threshold_stat,
                "threshold_value": s.threshold_value,
                "histogram": [
                    {
                        "low": b.low,
                        "high": b.high,
                        "count": b.count,
                        "ratio": b.ratio,
                    }
                    for b in s.histogram
                ],
            }
            for s in summaries
        ],
    }
    return json.dumps(payload, indent=2) + "\n"


def _svg_sparkline(
    summary: MetricSummary,
    *,
    width: int = 340,
    height: int = 64,
    rule: ThresholdRule | None = None,
) -> str:
    """Generate an inline SVG sparkline polyline with area fill and optional threshold lines."""
    pts_vals = resample_series(summary.values, 80)
    pad_x = 6.0
    pad_y = 6.0
    inner_w = width - 2 * pad_x
    inner_h = height - 2 * pad_y

    lo = min(pts_vals)
    hi = max(pts_vals)
    if rule:
        if rule.warn is not None:
            lo = min(lo, rule.warn)
            hi = max(hi, rule.warn)
        if rule.crit is not None:
            lo = min(lo, rule.crit)
            hi = max(hi, rule.crit)
    span = hi - lo

    def _y(val: float) -> float:
        if math.isclose(span, 0.0):
            return pad_y + inner_h / 2.0
        return pad_y + inner_h * (1.0 - (val - lo) / span)

    n = len(pts_vals)
    coords: list[tuple[float, float]] = []
    for i, val in enumerate(pts_vals):
        x = pad_x + (inner_w * i / max(1, n - 1)) if n > 1 else pad_x + inner_w / 2.0
        coords.append((x, _y(val)))

    poly_points = " ".join(f"{x:.1f},{y:.1f}" for x, y in coords)
    area_points = (
        f"{coords[0][0]:.1f},{height - pad_y:.1f} "
        f"{poly_points} "
        f"{coords[-1][0]:.1f},{height - pad_y:.1f}"
    )
    stroke = STATUS_COLORS[summary.status]

    ref_lines: list[str] = []
    if rule and rule.warn is not None:
        wy = _y(rule.warn)
        ref_lines.append(
            f'<line x1="{pad_x:.1f}" y1="{wy:.1f}" x2="{width - pad_x:.1f}" y2="{wy:.1f}" '
            'stroke="#eab308" stroke-dasharray="4 3" stroke-width="1" opacity="0.8" />'
        )
    if rule and rule.crit is not None:
        cy = _y(rule.crit)
        ref_lines.append(
            f'<line x1="{pad_x:.1f}" y1="{cy:.1f}" x2="{width - pad_x:.1f}" y2="{cy:.1f}" '
            'stroke="#ef4444" stroke-dasharray="4 3" stroke-width="1" opacity="0.8" />'
        )

    last_x, last_y = coords[-1]
    return (
        f'<svg viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
        'role="img" aria-label="sparkline">'
        f"{''.join(ref_lines)}"
        f'<polygon points="{area_points}" fill="{stroke}" fill-opacity="0.14" />'
        f'<polyline points="{poly_points}" fill="none" stroke="{stroke}" '
        'stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />'
        f'<circle cx="{last_x:.1f}" cy="{last_y:.1f}" r="3" fill="{stroke}" />'
        "</svg>"
    )


def _svg_histogram(summary: MetricSummary, *, width: int = 340, row_height: int = 20) -> str:
    """Generate an inline SVG horizontal histogram chart."""
    bins = summary.histogram
    if not bins:
        return ""
    height = max(28, len(bins) * row_height + 8)
    label_w = 108
    count_w = 64
    bar_max = max(40, width - label_w - count_w - 12)
    max_count = max(b.count for b in bins)
    fill = STATUS_COLORS[summary.status]

    parts = [
        f'<svg viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
        'role="img" aria-label="histogram">'
    ]
    for idx, b in enumerate(bins):
        y = 4 + idx * row_height
        lbl = html.escape(f"[{format_number(b.low)}, {format_number(b.high)}]")
        bar_w = (b.count / max_count) * bar_max if max_count > 0 else 0.0
        parts.append(
            f'<text x="{label_w - 6}" y="{y + 13}" text-anchor="end" '
            'font-size="10" fill="#94a3b8" font-family="ui-monospace, monospace">'
            f"{lbl}</text>"
        )
        rect_w = max(bar_w, 1.0 if b.count > 0 else 0.0)
        parts.append(
            f'<rect x="{label_w}" y="{y + 3}" width="{rect_w:.1f}" '
            f'height="12" rx="2" fill="{fill}" fill-opacity="0.85" />'
        )
        parts.append(
            f'<text x="{label_w + bar_max + 6}" y="{y + 13}" text-anchor="start" '
            'font-size="10" fill="#cbd5e1" font-family="ui-monospace, monospace">'
            f"{b.count} ({b.ratio * 100:.0f}%)</text>"
        )
    parts.append("</svg>")
    return "".join(parts)


def export_html(
    parse_result: ParseResult,
    summaries: Sequence[MetricSummary],
    *,
    thresholds: Sequence[ThresholdRule] = (),
    title: str = "Metrics Spark Snapshot",
) -> str:
    """Export a self-contained HTML/SVG analytics snapshot with zero external assets."""
    esc_title = html.escape(title)
    esc_source = html.escape(parse_result.source)
    esc_format = html.escape(parse_result.detected_format.upper())

    cards_html: list[str] = []
    table_rows: list[str] = []

    for s in summaries:
        esc_name = html.escape(s.name)
        rule = match_threshold(s.name, thresholds)
        spark_svg = _svg_sparkline(s, rule=rule)
        hist_svg = _svg_histogram(s)
        delta_txt = html.escape(format_delta(s, ascii_only=False))
        badge_cls = f"badge-{s.status}"

        cards_html.append(
            f"""
            <section class="card">
              <div class="card-head">
                <h2>{esc_name}</h2>
                <span class="badge {badge_cls}">{s.status.upper()}</span>
              </div>
              <div class="kpi-row">
                <div><span class="k">LAST</span><span class="v">{format_number(s.last)}</span></div>
                <div><span class="k">P50</span><span class="v">{format_number(s.p50)}</span></div>
                <div><span class="k">P95</span><span class="v">{format_number(s.p95)}</span></div>
                <div><span class="k">P99</span><span class="v">{format_number(s.p99)}</span></div>
                <div><span class="k">DELTA</span><span class="v">{delta_txt}</span></div>
              </div>
              <div class="chart-box">{spark_svg}</div>
              <div class="hist-box">{hist_svg}</div>
            </section>
            """
        )

        table_rows.append(
            f"<tr>"
            f"<td><code>{esc_name}</code></td>"
            f"<td class='num'>{s.count}</td>"
            f"<td class='num'>{format_number(s.minimum)}</td>"
            f"<td class='num'>{format_number(s.mean)}</td>"
            f"<td class='num'>{format_number(s.p50)}</td>"
            f"<td class='num'>{format_number(s.p90)}</td>"
            f"<td class='num'>{format_number(s.p95)}</td>"
            f"<td class='num'>{format_number(s.p99)}</td>"
            f"<td class='num'>{format_number(s.maximum)}</td>"
            f"<td class='num'>{delta_txt}</td>"
            f"<td><span class='badge {badge_cls}'>{s.status.upper()}</span></td>"
            f"</tr>"
        )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{esc_title}</title>
  <style>
    :root {{
      color-scheme: dark;
      --bg: #0f172a;
      --panel: #1e293b;
      --border: #334155;
      --text: #e2e8f0;
      --muted: #94a3b8;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
    }}
    header {{
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }}
    header h1 {{ margin: 0 0 6px; font-size: 20px; letter-spacing: 0.02em; }}
    .meta {{ color: var(--muted); font-size: 13px; font-family: ui-monospace, monospace; }}
    .grid {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }}
    .card {{
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
    }}
    .card-head {{
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
    }}
    .card-head h2 {{
      margin: 0;
      font-size: 15px;
      font-family: ui-monospace, monospace;
    }}
    .kpi-row {{
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
      margin-bottom: 12px;
      font-family: ui-monospace, monospace;
    }}
    .kpi-row .k {{ display: block; font-size: 10px; color: var(--muted); }}
    .kpi-row .v {{ font-size: 13px; font-weight: 600; }}
    .chart-box, .hist-box {{ margin-top: 8px; overflow-x: auto; }}
    table {{
      width: 100%;
      border-collapse: collapse;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      font-size: 13px;
    }}
    th, td {{
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      text-align: left;
    }}
    th {{ color: var(--muted); font-size: 11px; text-transform: uppercase; }}
    td.num, th.num {{ text-align: right; font-family: ui-monospace, monospace; }}
    .badge {{
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 700;
      font-family: ui-monospace, monospace;
    }}
    .badge-ok {{ background: rgba(34,197,94,0.18); color: #4ade80; }}
    .badge-warn {{ background: rgba(234,179,8,0.2); color: #facc15; }}
    .badge-crit {{ background: rgba(239,68,68,0.22); color: #f87171; }}
  </style>
</head>
<body>
  <header>
    <h1>{esc_title}</h1>
    <div class="meta">
      Source: {esc_source} | Format: {esc_format}
      | Records: {parse_result.records_read} | Metrics: {len(summaries)}
    </div>
  </header>
  <main>
    <div class="grid">
      {"".join(cards_html)}
    </div>
    <table>
      <thead>
        <tr>
          <th>Metric</th>
          <th class="num">Count</th>
          <th class="num">Min</th>
          <th class="num">Mean</th>
          <th class="num">p50</th>
          <th class="num">p90</th>
          <th class="num">p95</th>
          <th class="num">p99</th>
          <th class="num">Max</th>
          <th class="num">Delta</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {"".join(table_rows)}
      </tbody>
    </table>
  </main>
</body>
</html>
"""
