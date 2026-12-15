"""Statistical analysis, percentile, delta, histogram, and threshold engine."""

from __future__ import annotations

import fnmatch
import math
from collections.abc import Sequence

from metrics_spark.models import (
    Direction,
    HistogramBin,
    MetricSeries,
    MetricSummary,
    Status,
    ThresholdRule,
    ThresholdStat,
)


def percentile(sorted_values: Sequence[float], q: float) -> float:
    """Compute linear-interpolated percentile (0 <= q <= 100) from sorted values."""
    n = len(sorted_values)
    if n == 0:
        raise ValueError("Cannot compute percentile of an empty sequence")
    if not 0.0 <= q <= 100.0:
        raise ValueError(f"Percentile q must be between 0 and 100, got {q}")
    if n == 1:
        return sorted_values[0]

    rank = (q / 100.0) * (n - 1)
    lower = math.floor(rank)
    upper = math.ceil(rank)
    if lower == upper:
        return sorted_values[lower]
    fraction = rank - lower
    return sorted_values[lower] + fraction * (sorted_values[upper] - sorted_values[lower])


def linear_slope(values: Sequence[float]) -> float:
    """Compute ordinary least-squares slope per sample index."""
    n = len(values)
    if n < 2:
        return 0.0
    mean_x = (n - 1) / 2.0
    mean_y = sum(values) / n
    numerator = 0.0
    denominator = 0.0
    for i, y in enumerate(values):
        dx = i - mean_x
        numerator += dx * (y - mean_y)
        denominator += dx * dx
    return numerator / denominator if denominator != 0.0 else 0.0


def compute_histogram(values: Sequence[float], bins: int = 8) -> tuple[HistogramBin, ...]:
    """Build an equal-width histogram over numeric values."""
    if not values:
        return ()
    num_bins = max(1, bins)
    lo = min(values)
    hi = max(values)
    total = len(values)

    if math.isclose(lo, hi):
        return (HistogramBin(low=lo, high=hi, count=total, ratio=1.0),)

    width = (hi - lo) / num_bins
    counts = [0] * num_bins
    for val in values:
        idx = int((val - lo) / width)
        if idx >= num_bins:
            idx = num_bins - 1
        counts[idx] += 1

    result: list[HistogramBin] = []
    for i, count in enumerate(counts):
        bin_lo = lo + i * width
        bin_hi = hi if i == num_bins - 1 else lo + (i + 1) * width
        result.append(HistogramBin(low=bin_lo, high=bin_hi, count=count, ratio=count / total))
    return tuple(result)


def resample_series(values: Sequence[float], max_points: int) -> list[float]:
    """Downsample a series to at most max_points buckets using bucket means."""
    n = len(values)
    if max_points <= 0 or n <= max_points:
        return list(values)
    if max_points == 1:
        return [sum(values) / n]

    resampled: list[float] = []
    step = n / max_points
    for i in range(max_points):
        start = int(i * step)
        end = int((i + 1) * step)
        if end <= start:
            end = start + 1
        bucket = values[start:end]
        resampled.append(sum(bucket) / len(bucket))
    return resampled


def parse_threshold_spec(spec: str) -> ThresholdRule:
    """Parse a CLI threshold spec like 'latency_ms:warn=100,crit=250' or 'ok_rate:warn<99,crit<95'.

    Also accepts shorthand without metric prefix (applies to '*'): 'warn=80,crit=95'.
    """
    raw = spec.strip()
    if not raw:
        raise ValueError("Threshold spec cannot be empty")

    if ":" in raw:
        pattern, expr = raw.split(":", 1)
        pattern = pattern.strip() or "*"
    else:
        pattern, expr = "*", raw

    warn_val: float | None = None
    crit_val: float | None = None
    direction: Direction = "gt"
    seen_directions: set[Direction] = set()

    for token in expr.split(","):
        part = token.strip()
        if not part:
            continue
        op: str | None = None
        for candidate in (">=", "<=", ">", "<", "="):
            if candidate in part:
                op = candidate
                break
        if op is None:
            raise ValueError(f"Invalid threshold clause '{part}' in '{spec}'")

        key, raw_num = part.split(op, 1)
        key = key.strip().lower()
        try:
            num = float(raw_num.strip())
        except ValueError as exc:
            raise ValueError(f"Invalid numeric threshold '{raw_num}' in '{spec}'") from exc
        if not math.isfinite(num):
            raise ValueError(f"Non-finite threshold value in '{spec}'")

        clause_dir: Direction = "lt" if op in ("<", "<=") else "gt"
        seen_directions.add(clause_dir)

        if key in ("warn", "warning", "w"):
            warn_val = num
        elif key in ("crit", "critical", "c"):
            crit_val = num
        else:
            raise ValueError(f"Unknown threshold level '{key}' in '{spec}' (use warn or crit)")

    if warn_val is None and crit_val is None:
        raise ValueError(f"Threshold spec '{spec}' must define warn and/or crit")
    if len(seen_directions) > 1:
        raise ValueError(f"Mixed '<' and '>' directions in threshold spec '{spec}'")
    if seen_directions:
        direction = next(iter(seen_directions))

    return ThresholdRule(pattern=pattern, warn=warn_val, crit=crit_val, direction=direction)


def match_threshold(metric_name: str, rules: Sequence[ThresholdRule]) -> ThresholdRule | None:
    """Return the first matching ThresholdRule for metric_name (exact match before globs)."""
    for rule in rules:
        if rule.pattern == metric_name:
            return rule
    for rule in rules:
        if fnmatch.fnmatchcase(metric_name, rule.pattern):
            return rule
    return None


def summarize_series(
    series: MetricSeries,
    *,
    bins: int = 8,
    thresholds: Sequence[ThresholdRule] = (),
    threshold_stat: ThresholdStat = "p95",
) -> MetricSummary:
    """Compute complete statistical summary, percentiles, deltas, and status for a MetricSeries."""
    values = series.values
    if not values:
        raise ValueError(f"Metric '{series.name}' has no values")

    n = len(values)
    sorted_vals = sorted(values)
    total = sum(values)
    mean = total / n
    variance = sum((v - mean) ** 2 for v in values) / n
    stddev = math.sqrt(variance)

    first = values[0]
    last = values[-1]
    delta_abs = last - first
    delta_pct = ((delta_abs / abs(first)) * 100.0) if not math.isclose(first, 0.0) else None

    window_delta_pct: float | None = None
    if n >= 2:
        mid = n // 2
        first_half_mean = sum(values[:mid]) / mid
        second_half_mean = sum(values[mid:]) / (n - mid)
        if not math.isclose(first_half_mean, 0.0):
            window_delta_pct = ((second_half_mean - first_half_mean) / abs(first_half_mean)) * 100.0

    summary = MetricSummary(
        name=series.name,
        count=n,
        minimum=sorted_vals[0],
        maximum=sorted_vals[-1],
        mean=mean,
        stddev=stddev,
        total=total,
        first=first,
        last=last,
        p50=percentile(sorted_vals, 50.0),
        p90=percentile(sorted_vals, 90.0),
        p95=percentile(sorted_vals, 95.0),
        p99=percentile(sorted_vals, 99.0),
        delta_abs=delta_abs,
        delta_pct=delta_pct,
        window_delta_pct=window_delta_pct,
        slope=linear_slope(values),
        threshold_stat=threshold_stat,
        histogram=compute_histogram(values, bins=bins),
        values=tuple(values),
    )

    rule = match_threshold(series.name, thresholds)
    stat_val = summary.stat_value(threshold_stat)
    status: Status = rule.evaluate(stat_val) if rule else "ok"

    return MetricSummary(
        name=summary.name,
        count=summary.count,
        minimum=summary.minimum,
        maximum=summary.maximum,
        mean=summary.mean,
        stddev=summary.stddev,
        total=summary.total,
        first=summary.first,
        last=summary.last,
        p50=summary.p50,
        p90=summary.p90,
        p95=summary.p95,
        p99=summary.p99,
        delta_abs=summary.delta_abs,
        delta_pct=summary.delta_pct,
        window_delta_pct=summary.window_delta_pct,
        slope=summary.slope,
        status=status,
        threshold_stat=threshold_stat,
        threshold_value=stat_val,
        histogram=summary.histogram,
        values=summary.values,
    )


def summarize_all(
    series_map: dict[str, MetricSeries],
    *,
    bins: int = 8,
    thresholds: Sequence[ThresholdRule] = (),
    threshold_stat: ThresholdStat = "p95",
) -> list[MetricSummary]:
    """Summarize all non-empty metric series preserving insertion order."""
    summaries: list[MetricSummary] = []
    for series in series_map.values():
        if series.values:
            summaries.append(
                summarize_series(
                    series,
                    bins=bins,
                    thresholds=thresholds,
                    threshold_stat=threshold_stat,
                )
            )
    return summaries
