"""Terminal renderer for Unicode/ASCII sparklines, histograms, tables, and summary panels."""

from __future__ import annotations

import math
import re
from collections.abc import Sequence
from dataclasses import dataclass

from metrics_spark.models import HistogramBin, MetricSummary, ParseResult, Status, ThresholdRule
from metrics_spark.stats import match_threshold, resample_series

UNICODE_SPARK_CHARS = "▁▂▃▄▅▆▇█"
ASCII_SPARK_CHARS = " .:-=+*#"
UNICODE_PARTIAL_BLOCKS = ("", "▏", "▎", "▍", "▌", "▋", "▊", "▉")

ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")


@dataclass(frozen=True)
class RenderOptions:
    """Formatting configuration for terminal output."""

    color: bool = True
    ascii_only: bool = False
    spark_width: int = 32
    bar_width: int = 28
    show_histograms: bool = False
    thresholds: tuple[ThresholdRule, ...] = ()


class Ansi:
    """Minimal ANSI SGR styler that becomes a no-op when color is disabled."""

    RESET = "\x1b[0m"
    BOLD = "\x1b[1m"
    DIM = "\x1b[2m"
    RED = "\x1b[31m"
    GREEN = "\x1b[32m"
    YELLOW = "\x1b[33m"
    CYAN = "\x1b[36m"
    WHITE = "\x1b[37m"

    def __init__(self, enabled: bool) -> None:
        self.enabled = enabled

    def wrap(self, text: str, *codes: str) -> str:
        if not self.enabled or not codes:
            return text
        return f"{''.join(codes)}{text}{self.RESET}"

    def status_color(self, status: Status) -> str:
        if status == "crit":
            return self.RED
        if status == "warn":
            return self.YELLOW
        return self.GREEN


def strip_ansi(text: str) -> str:
    """Remove ANSI escape sequences to compute visible display width."""
    return ANSI_RE.sub("", text)


def visible_len(text: str) -> int:
    return len(strip_ansi(text))


def pad_left(text: str, width: int) -> str:
    pad = max(0, width - visible_len(text))
    return (" " * pad) + text


def pad_right(text: str, width: int) -> str:
    pad = max(0, width - visible_len(text))
    return text + (" " * pad)


def format_number(value: float) -> str:
    """Compact human-readable numeric formatting."""
    if math.isnan(value) or math.isinf(value):
        return str(value)
    abs_val = abs(value)
    if abs_val == 0.0:
        return "0"
    if abs_val >= 1_000_000:
        return f"{value / 1_000_000:.2f}M"
    if abs_val >= 10_000:
        return f"{value / 1_000:.1f}k"
    if abs_val >= 100:
        return f"{value:.1f}"
    if abs_val >= 10:
        return f"{value:.2f}"
    if abs_val >= 1:
        return f"{value:.2f}"
    return f"{value:.3f}"


def format_delta(summary: MetricSummary, *, ascii_only: bool = False) -> str:
    """Format rate-of-change delta with directional glyph."""
    if summary.delta_pct is not None:
        pct = summary.delta_pct
        if abs(pct) < 0.05:
            glyph = "=" if ascii_only else "▸"
            return f"{glyph}0.0%"
        if pct > 0:
            glyph = "+" if ascii_only else "▲"
            return f"{glyph}{pct:.1f}%"
        glyph = "-" if ascii_only else "▼"
        return f"{glyph}{abs(pct):.1f}%"

    # Fallback when initial value was 0
    diff = summary.delta_abs
    if math.isclose(diff, 0.0):
        glyph = "=" if ascii_only else "▸"
        return f"{glyph}0"
    if diff > 0:
        glyph = "+" if ascii_only else "▲"
        return f"{glyph}{format_number(diff)}"
    glyph = "-" if ascii_only else "▼"
    return f"{glyph}{format_number(abs(diff))}"


def render_sparkline(
    values: Sequence[float],
    *,
    width: int = 32,
    ascii_only: bool = False,
    color: bool = False,
    rule: ThresholdRule | None = None,
) -> str:
    """Render a sequence of numbers as a Unicode (or ASCII) sparkline."""
    if not values:
        return ""
    sampled = resample_series(values, width) if width > 0 else list(values)
    chars = ASCII_SPARK_CHARS if ascii_only else UNICODE_SPARK_CHARS
    levels = len(chars) - 1

    lo = min(sampled)
    hi = max(sampled)
    span = hi - lo
    styler = Ansi(color)

    out: list[str] = []
    for val in sampled:
        if math.isclose(span, 0.0):
            idx = levels // 2
        else:
            norm = (val - lo) / span
            idx = max(0, min(levels, int(round(norm * levels))))
        ch = chars[idx]
        if color:
            if rule is not None:
                st = rule.evaluate(val)
                ch = styler.wrap(ch, styler.status_color(st))
            else:
                ch = styler.wrap(ch, styler.CYAN)
        out.append(ch)
    return "".join(out)


def _render_bar(ratio: float, width: int, *, ascii_only: bool) -> str:
    """Render a horizontal bar of given ratio (0..1) and character width."""
    clamped = max(0.0, min(1.0, ratio))
    if ascii_only:
        filled = int(round(clamped * width))
        return "#" * filled
    exact = clamped * width
    full = int(math.floor(exact))
    remainder = exact - full
    partial_idx = int(round(remainder * 7))
    if partial_idx == 8:
        full += 1
        partial_idx = 0
    bar = ("█" * full) + (UNICODE_PARTIAL_BLOCKS[partial_idx] if full < width else "")
    return bar if bar else ("▏" if clamped > 0 else "")


def render_histogram(
    summary: MetricSummary,
    *,
    options: RenderOptions,
) -> str:
    """Render a horizontal frequency histogram for a single metric."""
    styler = Ansi(options.color)
    bins: tuple[HistogramBin, ...] = summary.histogram
    if not bins:
        return f"{summary.name}: (no data)"

    max_count = max(b.count for b in bins)
    range_labels = [f"[{format_number(b.low)}, {format_number(b.high)}]" for b in bins]
    label_w = max(len(lbl) for lbl in range_labels)
    count_w = max(len(str(b.count)) for b in bins)

    status_tag = styler.wrap(
        summary.status.upper(),
        styler.BOLD,
        styler.status_color(summary.status),
    )
    header = (
        f"{styler.wrap(summary.name, styler.BOLD, styler.CYAN)} "
        f"(n={summary.count}, p50={format_number(summary.p50)}, "
        f"p95={format_number(summary.p95)}, p99={format_number(summary.p99)}) "
        f"[{status_tag}]"
    )
    lines = [header]
    sep = "|" if options.ascii_only else "│"

    for lbl, b in zip(range_labels, bins, strict=True):
        bar_ratio = (b.count / max_count) if max_count > 0 else 0.0
        raw_bar = _render_bar(bar_ratio, options.bar_width, ascii_only=options.ascii_only)
        styled_bar = styler.wrap(raw_bar, styler.status_color(summary.status))
        pct = f"{b.ratio * 100:5.1f}%"
        lines.append(
            f"  {lbl.rjust(label_w)} {sep} {pad_right(styled_bar, options.bar_width)} "
            f"{str(b.count).rjust(count_w)} ({pct})"
        )
    return "\n".join(lines)


def render_panel(
    title: str,
    body_lines: Sequence[str],
    *,
    options: RenderOptions,
    min_width: int = 40,
) -> str:
    """Wrap content lines inside a Unicode or ASCII box panel."""
    styler = Ansi(options.color)
    content_width = max(
        min_width,
        visible_len(title) + 2,
        *(visible_len(ln) for ln in body_lines),
    )

    if options.ascii_only:
        tl, tr, bl, br, h, v = "+", "+", "+", "+", "-", "|"
    else:
        tl, tr, bl, br, h, v = "┌", "┐", "└", "┘", "─", "│"

    title_seg = f" {title} "
    top_fill = max(0, content_width + 2 - visible_len(title_seg) - 1)
    top = f"{tl}{h}{styler.wrap(title_seg, styler.BOLD, styler.CYAN)}{h * top_fill}{tr}"
    bottom = f"{bl}{h * (content_width + 2)}{br}"

    framed = [top]
    for ln in body_lines:
        framed.append(f"{v} {pad_right(ln, content_width)} {v}")
    framed.append(bottom)
    return "\n".join(framed)


def render_percentile_table(
    summaries: Sequence[MetricSummary],
    *,
    options: RenderOptions,
) -> str:
    """Render an aligned p50/p90/p95/p99 latency and delta breakdown table."""
    styler = Ansi(options.color)
    headers = [
        "METRIC",
        "N",
        "MIN",
        "MEAN",
        "P50",
        "P90",
        "P95",
        "P99",
        "MAX",
        "DELTA",
        "STATUS",
    ]
    align_right = [False, True, True, True, True, True, True, True, True, True, False]

    rows: list[list[str]] = []
    for s in summaries:
        delta_txt = format_delta(s, ascii_only=options.ascii_only)
        if s.delta_abs > 0:
            delta_styled = styler.wrap(delta_txt, styler.YELLOW)
        elif s.delta_abs < 0:
            delta_styled = styler.wrap(delta_txt, styler.GREEN)
        else:
            delta_styled = styler.wrap(delta_txt, styler.DIM)

        status_styled = styler.wrap(
            s.status.upper(),
            styler.BOLD,
            styler.status_color(s.status),
        )
        rows.append(
            [
                styler.wrap(s.name, styler.BOLD),
                str(s.count),
                format_number(s.minimum),
                format_number(s.mean),
                format_number(s.p50),
                format_number(s.p90),
                format_number(s.p95),
                format_number(s.p99),
                format_number(s.maximum),
                delta_styled,
                status_styled,
            ]
        )

    widths = [len(h) for h in headers]
    for row in rows:
        for i, cell in enumerate(row):
            widths[i] = max(widths[i], visible_len(cell))

    def _fmt_row(cells: Sequence[str], *, is_header: bool = False) -> str:
        formatted: list[str] = []
        for cell, w, right in zip(cells, widths, align_right, strict=True):
            padded = pad_left(cell, w) if right else pad_right(cell, w)
            if is_header:
                padded = styler.wrap(padded, styler.BOLD, styler.DIM)
            formatted.append(padded)
        return "  ".join(formatted)

    h_char = "-" if options.ascii_only else "─"
    sep_line = styler.wrap(h_char * (sum(widths) + 2 * (len(widths) - 1)), styler.DIM)
    out = [_fmt_row(headers, is_header=True), sep_line]
    for row in rows:
        out.append(_fmt_row(row))
    return "\n".join(out)


def render_spark_view(
    summaries: Sequence[MetricSummary],
    *,
    options: RenderOptions,
) -> str:
    """Render a compact multi-metric sparkline board with range, last value, delta, and status."""
    styler = Ansi(options.color)
    name_w = max((len(s.name) for s in summaries), default=6)
    range_texts = [f"{format_number(s.minimum)}/{format_number(s.maximum)}" for s in summaries]
    range_w = max((len(r) for r in range_texts), default=3)
    lines: list[str] = []

    for s, range_txt in zip(summaries, range_texts, strict=True):
        rule = match_threshold(s.name, options.thresholds)
        spark = render_sparkline(
            s.values,
            width=options.spark_width,
            ascii_only=options.ascii_only,
            color=options.color,
            rule=rule,
        )
        delta_txt = format_delta(s, ascii_only=options.ascii_only)
        status_badge = styler.wrap(
            f"[{s.status.upper():4s}]",
            styler.BOLD,
            styler.status_color(s.status),
        )
        meta = (
            f"last={format_number(s.last):>7s}  "
            f"p95={format_number(s.p95):>7s}  "
            f"min/max={range_txt:<{range_w}s}  "
            f"{delta_txt:>8s}  {status_badge}"
        )
        lines.append(
            f"{styler.wrap(s.name.ljust(name_w), styler.BOLD)}  "
            f"{pad_right(spark, options.spark_width)}  {meta}"
        )
    return "\n".join(lines)


def render_dashboard(
    parse_result: ParseResult,
    summaries: Sequence[MetricSummary],
    *,
    options: RenderOptions,
) -> str:
    """Render the complete terminal analytics dashboard."""
    styler = Ansi(options.color)
    ok_n = sum(1 for s in summaries if s.status == "ok")
    warn_n = sum(1 for s in summaries if s.status == "warn")
    crit_n = sum(1 for s in summaries if s.status == "crit")

    status_parts = [
        styler.wrap(f"{ok_n} OK", styler.GREEN, styler.BOLD),
        styler.wrap(f"{warn_n} WARN", styler.YELLOW, styler.BOLD),
        styler.wrap(f"{crit_n} CRIT", styler.RED, styler.BOLD),
    ]
    overview_lines = [
        f"Source: {parse_result.source}  |  Format: {parse_result.detected_format.upper()}  |  "
        f"Records: {parse_result.records_read}  |  Metrics: {len(summaries)}",
        f"Status: {'  '.join(status_parts)}"
        + (
            f"  |  Skipped lines: {parse_result.skipped_lines}"
            if parse_result.skipped_lines > 0
            else ""
        ),
    ]

    sections = [
        render_panel("METRICS SPARK OVERVIEW", overview_lines, options=options),
        "",
        render_panel(
            "SPARKLINES",
            render_spark_view(summaries, options=options).splitlines(),
            options=options,
        ),
        "",
        render_panel(
            "PERCENTILE & DELTA BREAKDOWN",
            render_percentile_table(summaries, options=options).splitlines(),
            options=options,
        ),
    ]

    if options.show_histograms:
        hist_blocks: list[str] = []
        for idx, s in enumerate(summaries):
            if idx > 0:
                hist_blocks.append("")
            hist_blocks.extend(render_histogram(s, options=options).splitlines())
        sections.extend(
            [
                "",
                render_panel("HISTOGRAMS", hist_blocks, options=options),
            ]
        )

    return "\n".join(sections)
