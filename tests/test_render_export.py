"""Tests for terminal rendering and Markdown/HTML/JSON export."""

from __future__ import annotations

import json

from metrics_spark.export import export_html, export_json, export_markdown
from metrics_spark.models import MetricSeries, ParseResult
from metrics_spark.render import (
    RenderOptions,
    render_dashboard,
    render_histogram,
    render_percentile_table,
    render_sparkline,
    strip_ansi,
)
from metrics_spark.stats import parse_threshold_spec, summarize_all


def _sample_data() -> tuple[ParseResult, list]:
    s1 = MetricSeries(name="latency_ms", values=[12.0, 15.0, 18.0, 45.0, 120.0, 210.0, 260.0])
    s2 = MetricSeries(name="cpu_pct", values=[30.0, 32.0, 31.0, 35.0, 34.0, 36.0, 33.0])
    parsed = ParseResult(
        series={"latency_ms": s1, "cpu_pct": s2},
        source="metrics.jsonl",
        detected_format="jsonl",
        records_read=7,
    )
    rules = [parse_threshold_spec("latency_ms:warn=100,crit=220")]
    summaries = summarize_all(parsed.series, bins=4, thresholds=rules, threshold_stat="p95")
    return parsed, summaries


def test_render_sparkline_unicode_and_ascii() -> None:
    vals = [0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0]
    uni = render_sparkline(vals, width=8, ascii_only=False, color=False)
    assert uni == "▁▂▃▄▅▆▇█"

    asc = render_sparkline(vals, width=8, ascii_only=True, color=False)
    assert asc == " .:-=+*#"
    assert asc.isascii()

    colored = render_sparkline(vals, width=8, ascii_only=False, color=True)
    assert "\x1b[" in colored
    assert strip_ansi(colored) == "▁▂▃▄▅▆▇█"


def test_render_dashboard_no_color_and_ascii_fallback() -> None:
    parsed, summaries = _sample_data()
    opts = RenderOptions(color=False, ascii_only=True, spark_width=16, show_histograms=True)
    output = render_dashboard(parsed, summaries, options=opts)

    assert "\x1b[" not in output
    assert output.isascii()
    assert "METRICS SPARK OVERVIEW" in output
    assert "PERCENTILE & DELTA BREAKDOWN" in output
    assert "HISTOGRAMS" in output
    assert "latency_ms" in output
    assert "CRIT" in output


def test_render_histogram_and_table_unicode_with_color() -> None:
    parsed, summaries = _sample_data()
    opts = RenderOptions(color=True, ascii_only=False, spark_width=16, bar_width=20)
    hist = render_histogram(summaries[0], options=opts)
    table = render_percentile_table(summaries, options=opts)

    assert "\x1b[" in hist
    assert "│" in strip_ansi(hist)
    assert "P95" in strip_ansi(table)
    assert "P99" in strip_ansi(table)


def test_export_markdown_html_and_json() -> None:
    parsed, summaries = _sample_data()
    rules = [parse_threshold_spec("latency_ms:warn=100,crit=220")]

    md = export_markdown(parsed, summaries, spark_width=12, include_histograms=True)
    assert (
        "| Metric | Count | Min | Mean | p50 | p90 | p95 | p99 | Max | Delta | Status | Sparkline |"
        in md
    )
    assert "`latency_ms`" in md
    assert "## Histograms" in md

    html_doc = export_html(parsed, summaries, thresholds=rules, title="Prod <API> Report")
    assert "<!DOCTYPE html>" in html_doc
    assert "Prod &lt;API&gt; Report" in html_doc
    assert "<svg" in html_doc
    assert "<polyline" in html_doc
    assert "http://" not in html_doc and "https://" not in html_doc

    raw_json = export_json(parsed, summaries)
    data = json.loads(raw_json)
    assert data["records_read"] == 7
    assert len(data["metrics"]) == 2
    assert data["metrics"][0]["name"] == "latency_ms"
    assert data["metrics"][0]["status"] == "crit"
    assert len(data["metrics"][0]["histogram"]) == 4
