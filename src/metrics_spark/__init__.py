"""metrics_spark: Zero-dependency terminal analytics renderer for JSONL and CSV streams."""

from metrics_spark.export import export_html, export_json, export_markdown
from metrics_spark.models import (
    HistogramBin,
    MetricSeries,
    MetricSummary,
    ParseResult,
    ThresholdRule,
)
from metrics_spark.parser import ParseError, parse_files, parse_stream
from metrics_spark.render import (
    RenderOptions,
    render_dashboard,
    render_histogram,
    render_percentile_table,
    render_spark_view,
    render_sparkline,
)
from metrics_spark.stats import (
    compute_histogram,
    parse_threshold_spec,
    percentile,
    summarize_all,
    summarize_series,
)

__version__ = "0.1.0"

__all__ = [
    "HistogramBin",
    "MetricSeries",
    "MetricSummary",
    "ParseError",
    "ParseResult",
    "RenderOptions",
    "ThresholdRule",
    "__version__",
    "compute_histogram",
    "export_html",
    "export_json",
    "export_markdown",
    "parse_files",
    "parse_stream",
    "parse_threshold_spec",
    "percentile",
    "render_dashboard",
    "render_histogram",
    "render_percentile_table",
    "render_spark_view",
    "render_sparkline",
    "summarize_all",
    "summarize_series",
]
