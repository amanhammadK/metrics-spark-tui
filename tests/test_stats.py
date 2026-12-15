"""Tests for statistical calculations, histograms, resampling, and thresholds."""

from __future__ import annotations

import pytest

from metrics_spark.models import MetricSeries
from metrics_spark.stats import (
    compute_histogram,
    linear_slope,
    parse_threshold_spec,
    percentile,
    resample_series,
    summarize_series,
)


def test_percentile_linear_interpolation() -> None:
    vals = [10.0, 20.0, 30.0, 40.0, 50.0]
    assert percentile(vals, 0) == pytest.approx(10.0)
    assert percentile(vals, 50) == pytest.approx(30.0)
    assert percentile(vals, 90) == pytest.approx(46.0)
    assert percentile(vals, 95) == pytest.approx(48.0)
    assert percentile(vals, 99) == pytest.approx(49.6)
    assert percentile(vals, 100) == pytest.approx(50.0)

    assert percentile([42.0], 99) == pytest.approx(42.0)

    with pytest.raises(ValueError):
        percentile([], 50)
    with pytest.raises(ValueError):
        percentile(vals, 101)


def test_histogram_binning_and_constant_series() -> None:
    values = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]
    bins = compute_histogram(values, bins=4)
    assert len(bins) == 4
    assert sum(b.count for b in bins) == len(values)
    assert sum(b.ratio for b in bins) == pytest.approx(1.0)
    assert bins[0].low == pytest.approx(1.0)
    assert bins[-1].high == pytest.approx(8.0)

    constant_bins = compute_histogram([5.0, 5.0, 5.0], bins=6)
    assert len(constant_bins) == 1
    assert constant_bins[0].count == 3
    assert constant_bins[0].ratio == pytest.approx(1.0)


def test_resample_series_downsamples_cleanly() -> None:
    values = [float(i) for i in range(100)]
    sampled = resample_series(values, 10)
    assert len(sampled) == 10
    assert sampled[0] == pytest.approx(4.5)
    assert sampled[-1] == pytest.approx(94.5)
    assert resample_series([1.0, 2.0, 3.0], 10) == [1.0, 2.0, 3.0]


def test_threshold_spec_parsing_and_evaluation() -> None:
    rule = parse_threshold_spec("latency_ms:warn=100,crit=250")
    assert rule.pattern == "latency_ms"
    assert rule.direction == "gt"
    assert rule.evaluate(50.0) == "ok"
    assert rule.evaluate(100.0) == "warn"
    assert rule.evaluate(260.0) == "crit"

    low_rule = parse_threshold_spec("success_rate:warn<99,crit<95")
    assert low_rule.direction == "lt"
    assert low_rule.evaluate(99.8) == "ok"
    assert low_rule.evaluate(98.5) == "warn"
    assert low_rule.evaluate(94.0) == "crit"

    global_rule = parse_threshold_spec("warn=80,crit=95")
    assert global_rule.pattern == "*"
    assert global_rule.evaluate(85.0) == "warn"

    with pytest.raises(ValueError):
        parse_threshold_spec("latency:warn>10,crit<5")
    with pytest.raises(ValueError):
        parse_threshold_spec("latency:unknown=10")


def test_summarize_series_deltas_slope_and_thresholds() -> None:
    series = MetricSeries(name="api_latency", values=[10.0, 20.0, 30.0, 40.0, 50.0])
    rules = [parse_threshold_spec("api_*:warn=40,crit=60")]
    summary = summarize_series(series, bins=5, thresholds=rules, threshold_stat="p95")

    assert summary.count == 5
    assert summary.mean == pytest.approx(30.0)
    assert summary.p50 == pytest.approx(30.0)
    assert summary.p95 == pytest.approx(48.0)
    assert summary.delta_abs == pytest.approx(40.0)
    assert summary.delta_pct == pytest.approx(400.0)
    assert summary.slope == pytest.approx(10.0)
    assert linear_slope([5.0]) == 0.0
    assert summary.status == "warn"
