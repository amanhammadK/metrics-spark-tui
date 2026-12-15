"""Core data models for metrics_spark."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

Status = Literal["ok", "warn", "crit"]
Direction = Literal["gt", "lt"]
ThresholdStat = Literal["last", "mean", "p50", "p90", "p95", "p99", "max", "min"]


@dataclass
class MetricSeries:
    """Ordered sequence of numeric samples for a single metric."""

    name: str
    values: list[float] = field(default_factory=list)
    timestamps: list[str | None] = field(default_factory=list)

    def append(self, value: float, timestamp: str | None = None) -> None:
        self.values.append(value)
        self.timestamps.append(timestamp)

    def tail(self, limit: int) -> MetricSeries:
        if limit <= 0 or len(self.values) <= limit:
            return MetricSeries(
                name=self.name,
                values=list(self.values),
                timestamps=list(self.timestamps),
            )
        return MetricSeries(
            name=self.name,
            values=self.values[-limit:],
            timestamps=self.timestamps[-limit:],
        )


@dataclass(frozen=True)
class HistogramBin:
    """Single bin in a frequency histogram."""

    low: float
    high: float
    count: int
    ratio: float


@dataclass(frozen=True)
class ThresholdRule:
    """Warn/critical threshold specification for a metric pattern."""

    pattern: str
    warn: float | None = None
    crit: float | None = None
    direction: Direction = "gt"

    def evaluate(self, value: float) -> Status:
        if self.direction == "gt":
            if self.crit is not None and value >= self.crit:
                return "crit"
            if self.warn is not None and value >= self.warn:
                return "warn"
            return "ok"

        # direction == "lt": lower values are worse (e.g., success_rate < 95)
        if self.crit is not None and value <= self.crit:
            return "crit"
        if self.warn is not None and value <= self.warn:
            return "warn"
        return "ok"


@dataclass(frozen=True)
class MetricSummary:
    """Computed statistical summary for a metric series."""

    name: str
    count: int
    minimum: float
    maximum: float
    mean: float
    stddev: float
    total: float
    first: float
    last: float
    p50: float
    p90: float
    p95: float
    p99: float
    delta_abs: float
    delta_pct: float | None
    window_delta_pct: float | None
    slope: float
    status: Status = "ok"
    threshold_stat: ThresholdStat = "p95"
    threshold_value: float = 0.0
    histogram: tuple[HistogramBin, ...] = ()
    values: tuple[float, ...] = ()

    def stat_value(self, stat: ThresholdStat) -> float:
        mapping: dict[ThresholdStat, float] = {
            "last": self.last,
            "mean": self.mean,
            "p50": self.p50,
            "p90": self.p90,
            "p95": self.p95,
            "p99": self.p99,
            "max": self.maximum,
            "min": self.minimum,
        }
        return mapping[stat]


@dataclass
class ParseResult:
    """Result returned by parsing one or more CSV/JSONL metric streams."""

    series: dict[str, MetricSeries] = field(default_factory=dict)
    source: str = "<stdin>"
    detected_format: str = "jsonl"
    records_read: int = 0
    skipped_lines: int = 0
    warnings: list[str] = field(default_factory=list)
