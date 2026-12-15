"""Command-line interface for metrics-spark."""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import TextIO

from metrics_spark import __version__
from metrics_spark.export import export_html, export_json, export_markdown
from metrics_spark.models import MetricSummary, ParseResult, ThresholdRule, ThresholdStat
from metrics_spark.parser import ParseError, parse_files, parse_stream
from metrics_spark.render import (
    RenderOptions,
    render_dashboard,
    render_histogram,
    render_percentile_table,
    render_spark_view,
)
from metrics_spark.stats import parse_threshold_spec, summarize_all

THRESHOLD_STATS: tuple[ThresholdStat, ...] = (
    "last",
    "mean",
    "p50",
    "p90",
    "p95",
    "p99",
    "max",
    "min",
)


def _add_common_input_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "inputs",
        nargs="*",
        help="Input JSONL or CSV file path(s). Reads from stdin if omitted or '-'.",
    )
    parser.add_argument(
        "-f",
        "--format",
        choices=("auto", "jsonl", "csv"),
        default="auto",
        help="Input stream format (default: auto).",
    )
    parser.add_argument(
        "-m",
        "--metrics",
        default=None,
        help="Comma-separated metric names or glob patterns to include (e.g. 'latency_*,cpu_pct').",
    )
    parser.add_argument(
        "--time-col",
        default=None,
        help="Explicit timestamp column/key name to exclude from numeric series.",
    )
    parser.add_argument(
        "--tail",
        type=int,
        default=None,
        help="Keep only the last N samples per metric.",
    )
    parser.add_argument(
        "--bins",
        type=int,
        default=8,
        help="Number of histogram bins (default: 8).",
    )
    parser.add_argument(
        "--width",
        type=int,
        default=32,
        help="Width in characters for sparklines and histogram bars (default: 32).",
    )
    parser.add_argument(
        "-t",
        "--threshold",
        action="append",
        default=[],
        metavar="SPEC",
        help=(
            "Threshold rule such as 'latency_ms:warn=100,crit=250' or "
            "'ok_rate:warn<99,crit<95' (repeatable)."
        ),
    )
    parser.add_argument(
        "--threshold-stat",
        choices=THRESHOLD_STATS,
        default="p95",
        help="Statistic evaluated against thresholds (default: p95).",
    )
    parser.add_argument(
        "--fail-on",
        choices=("warn", "crit"),
        default=None,
        help="Exit with code 2 if any metric reaches the given threshold severity.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Fail immediately on malformed JSONL/CSV lines instead of skipping them.",
    )
    parser.add_argument(
        "--no-color",
        action="store_true",
        help="Disable ANSI color output.",
    )
    parser.add_argument(
        "--color",
        choices=("auto", "always", "never"),
        default="auto",
        help="Color output mode (default: auto).",
    )
    parser.add_argument(
        "--ascii",
        action="store_true",
        help="Use plain ASCII characters instead of Unicode block/box glyphs.",
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="metrics-spark",
        description=(
            "Zero-dependency terminal analytics renderer turning JSONL and CSV metric streams "
            "into Unicode sparklines, histograms, percentiles, and summary panels."
        ),
    )
    parser.add_argument(
        "-V",
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )

    subparsers = parser.add_subparsers(dest="command", required=True)

    p_summary = subparsers.add_parser(
        "summary",
        help="Render full dashboard with overview panel, sparklines, percentiles, and deltas.",
    )
    _add_common_input_args(p_summary)
    p_summary.add_argument(
        "--histograms",
        action="store_true",
        help="Include horizontal frequency histograms in the dashboard output.",
    )

    p_spark = subparsers.add_parser(
        "spark",
        help="Render compact multi-metric sparklines with last, p95, range, and delta.",
    )
    _add_common_input_args(p_spark)

    p_hist = subparsers.add_parser(
        "hist",
        help="Render detailed horizontal histograms for each metric.",
    )
    _add_common_input_args(p_hist)

    p_table = subparsers.add_parser(
        "table",
        help="Render p50/p90/p95/p99 latency and rate-of-change breakdown table.",
    )
    _add_common_input_args(p_table)

    p_export = subparsers.add_parser(
        "export",
        help="Export analytics report to Markdown, self-contained HTML/SVG, or JSON.",
    )
    _add_common_input_args(p_export)
    p_export.add_argument(
        "--to",
        choices=("markdown", "html", "json"),
        default="markdown",
        help="Export target format (default: markdown).",
    )
    p_export.add_argument(
        "-o",
        "--output",
        default=None,
        help="Write export output to a file path instead of stdout.",
    )
    p_export.add_argument(
        "--histograms",
        action="store_true",
        help="Include histogram tables when exporting to Markdown.",
    )
    p_export.add_argument(
        "--title",
        default="Metrics Spark Snapshot",
        help="Document title for HTML export.",
    )

    return parser


def _resolve_color(args: argparse.Namespace, stdout: TextIO) -> bool:
    if args.no_color or args.color == "never":
        return False
    if args.color == "always":
        return True
    if os.environ.get("NO_COLOR"):
        return False
    return bool(getattr(stdout, "isatty", lambda: False)())


def _check_fail_on(summaries: Sequence[MetricSummary], fail_on: str | None) -> int:
    if not fail_on:
        return 0
    if fail_on == "crit" and any(s.status == "crit" for s in summaries):
        return 2
    if fail_on == "warn" and any(s.status in ("warn", "crit") for s in summaries):
        return 2
    return 0


def _load_inputs(args: argparse.Namespace, stdin: TextIO) -> ParseResult:
    metrics_filter = args.metrics.split(",") if args.metrics else None
    inputs: list[str] = list(args.inputs)

    if not inputs or inputs == ["-"]:
        return parse_stream(
            stdin,
            fmt=args.format,
            time_col=args.time_col,
            strict=args.strict,
            source="<stdin>",
            metrics_filter=metrics_filter,
            tail=args.tail,
        )

    if "-" in inputs:
        raise ValueError("Cannot mix '-' (stdin) with file paths")

    return parse_files(
        inputs,
        fmt=args.format,
        time_col=args.time_col,
        strict=args.strict,
        metrics_filter=metrics_filter,
        tail=args.tail,
    )


def _write_text(stream: TextIO, text: str) -> None:
    """Write Unicode output cleanly, falling back safely if stream encoding is restricted."""
    try:
        stream.write(text)
    except UnicodeEncodeError:
        enc = getattr(stream, "encoding", None) or "utf-8"
        safe = text.encode(enc, errors="replace").decode(enc, errors="replace")
        stream.write(safe)


def main(
    argv: Sequence[str] | None = None,
    *,
    stdin: TextIO | None = None,
    stdout: TextIO | None = None,
    stderr: TextIO | None = None,
) -> int:
    """CLI entrypoint returning process exit status code."""
    in_stream = stdin if stdin is not None else sys.stdin
    out_stream = stdout if stdout is not None else sys.stdout
    err_stream = stderr if stderr is not None else sys.stderr

    parser = build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 1

    try:
        rules: list[ThresholdRule] = [parse_threshold_spec(spec) for spec in args.threshold]
        parse_result = _load_inputs(args, in_stream)
    except (FileNotFoundError, ParseError, ValueError) as exc:
        _write_text(err_stream, f"error: {exc}\n")
        return 1

    summaries = summarize_all(
        parse_result.series,
        bins=args.bins,
        thresholds=rules,
        threshold_stat=args.threshold_stat,
    )

    if not summaries:
        _write_text(err_stream, "error: no numeric metrics found in input\n")
        return 1

    use_color = _resolve_color(args, out_stream)
    options = RenderOptions(
        color=use_color,
        ascii_only=bool(args.ascii),
        spark_width=max(4, args.width),
        bar_width=max(8, args.width),
        show_histograms=bool(getattr(args, "histograms", False)),
        thresholds=tuple(rules),
    )

    if args.command == "summary":
        rendered = render_dashboard(parse_result, summaries, options=options) + "\n"
        _write_text(out_stream, rendered)
    elif args.command == "spark":
        rendered = render_spark_view(summaries, options=options) + "\n"
        _write_text(out_stream, rendered)
    elif args.command == "hist":
        rendered = "\n\n".join(render_histogram(s, options=options) for s in summaries) + "\n"
        _write_text(out_stream, rendered)
    elif args.command == "table":
        rendered = render_percentile_table(summaries, options=options) + "\n"
        _write_text(out_stream, rendered)
    elif args.command == "export":
        if args.to == "markdown":
            rendered = export_markdown(
                parse_result,
                summaries,
                spark_width=max(4, args.width),
                include_histograms=bool(args.histograms),
            )
        elif args.to == "html":
            rendered = export_html(
                parse_result,
                summaries,
                thresholds=rules,
                title=args.title,
            )
        else:
            rendered = export_json(parse_result, summaries)

        if args.output:
            out_path = Path(args.output)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(rendered, encoding="utf-8")
        else:
            _write_text(out_stream, rendered)

    return _check_fail_on(summaries, args.fail_on)


if __name__ == "__main__":
    raise SystemExit(main())
