"""Stream and file parsers for JSONL and CSV metric inputs."""

from __future__ import annotations

import csv
import fnmatch
import io
import json
import math
from collections.abc import Iterable, Sequence
from pathlib import Path
from typing import Literal, TextIO

from metrics_spark.models import MetricSeries, ParseResult

InputFormat = Literal["auto", "jsonl", "csv"]

DEFAULT_TIME_COLUMNS = frozenset({"ts", "timestamp", "time", "datetime", "date", "@timestamp"})
TALL_NAME_KEYS = ("metric", "name", "key", "series")
TALL_VALUE_KEYS = ("value", "val", "v")


class ParseError(ValueError):
    """Raised when input cannot be parsed in strict mode or has invalid format."""


def _to_finite_float(raw: object) -> float | None:
    """Convert a raw JSON/CSV cell to a finite float, or None if not numeric."""
    if isinstance(raw, bool) or raw is None:
        return None
    if isinstance(raw, (int, float)):
        val = float(raw)
        return val if math.isfinite(val) else None
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return None
        try:
            val = float(text)
        except ValueError:
            return None
        return val if math.isfinite(val) else None
    return None


def _flatten_dict(obj: dict[str, object], prefix: str = "") -> dict[str, object]:
    """Flatten nested JSON dictionaries into dotted metric keys."""
    flat: dict[str, object] = {}
    for key, value in obj.items():
        full_key = f"{prefix}.{key}" if prefix else str(key)
        if isinstance(value, dict):
            flat.update(_flatten_dict(value, full_key))
        else:
            flat[full_key] = value
    return flat


def _extract_timestamp(record: dict[str, object], time_col: str | None) -> tuple[str | None, str]:
    """Extract timestamp string and matched key name from a record."""
    if time_col and time_col in record:
        raw = record[time_col]
        return (str(raw) if raw is not None else None, time_col)
    for key in record:
        if key.lower() in DEFAULT_TIME_COLUMNS:
            raw = record[key]
            return (str(raw) if raw is not None else None, key)
    return (None, "")


def detect_format(
    sample_lines: Sequence[str], filename: str | None = None
) -> Literal["jsonl", "csv"]:
    """Infer whether input text is JSONL or CSV."""
    if filename:
        suffix = Path(filename).suffix.lower()
        if suffix in {".jsonl", ".ndjson", ".json"}:
            return "jsonl"
        if suffix in {".csv", ".tsv"}:
            return "csv"

    for raw in sample_lines:
        stripped = raw.strip()
        if not stripped:
            continue
        if stripped.startswith("{") or stripped.startswith("["):
            return "jsonl"
        return "csv"
    return "jsonl"


def _add_sample(
    series: dict[str, MetricSeries],
    name: str,
    value: float,
    timestamp: str | None,
) -> None:
    if name not in series:
        series[name] = MetricSeries(name=name)
    series[name].append(value, timestamp)


def _ingest_record(
    record: dict[str, object],
    series: dict[str, MetricSeries],
    time_col: str | None,
) -> bool:
    """Ingest a flat or nested dictionary record into series; return True if any sample added."""
    ts, ts_key = _extract_timestamp(record, time_col)

    # Check for tall format: {"metric": "cpu", "value": 42.1, "ts": "..."}
    name_key = next((k for k in TALL_NAME_KEYS if isinstance(record.get(k), str)), None)
    value_key = next((k for k in TALL_VALUE_KEYS if k in record), None)
    if name_key and value_key:
        metric_name = str(record[name_key]).strip()
        num = _to_finite_float(record[value_key])
        if metric_name and num is not None:
            _add_sample(series, metric_name, num, ts)
            return True

    flat = _flatten_dict(record)
    added = False
    for key, raw_val in flat.items():
        if key == ts_key or key.lower() in DEFAULT_TIME_COLUMNS:
            continue
        num = _to_finite_float(raw_val)
        if num is not None:
            _add_sample(series, key, num, ts)
            added = True
    return added


def parse_jsonl_lines(
    lines: Iterable[str],
    *,
    time_col: str | None = None,
    strict: bool = False,
    source: str = "<stdin>",
) -> ParseResult:
    """Parse newline-delimited JSON objects (or a JSON array of objects) into metric series."""
    result = ParseResult(source=source, detected_format="jsonl")
    raw_lines = list(lines)

    # Support a top-level JSON array if the entire input is a JSON list
    non_empty = [ln.strip() for ln in raw_lines if ln.strip()]
    if non_empty and non_empty[0].startswith("["):
        joined = "\n".join(raw_lines)
        try:
            payload = json.loads(joined)
        except json.JSONDecodeError as exc:
            if strict:
                raise ParseError(f"{source}: invalid JSON array: {exc}") from exc
            result.skipped_lines += len(non_empty)
            result.warnings.append(f"{source}: failed to parse JSON array: {exc}")
            return result
        if isinstance(payload, list):
            for idx, item in enumerate(payload, start=1):
                if not isinstance(item, dict):
                    result.skipped_lines += 1
                    if strict:
                        raise ParseError(f"{source} item {idx}: expected JSON object")
                    continue
                if _ingest_record(item, result.series, time_col):
                    result.records_read += 1
            return result

    for line_no, raw in enumerate(raw_lines, start=1):
        stripped = raw.strip()
        if not stripped:
            continue
        try:
            obj = json.loads(stripped)
        except json.JSONDecodeError as exc:
            result.skipped_lines += 1
            msg = f"{source}:{line_no}: malformed JSON ({exc.msg})"
            if strict:
                raise ParseError(msg) from exc
            result.warnings.append(msg)
            continue

        if not isinstance(obj, dict):
            result.skipped_lines += 1
            msg = f"{source}:{line_no}: expected JSON object, got {type(obj).__name__}"
            if strict:
                raise ParseError(msg)
            result.warnings.append(msg)
            continue

        if _ingest_record(obj, result.series, time_col):
            result.records_read += 1

    return result


def parse_csv_lines(
    lines: Iterable[str],
    *,
    time_col: str | None = None,
    strict: bool = False,
    source: str = "<stdin>",
) -> ParseResult:
    """Parse CSV/TSV rows with a header into metric series."""
    result = ParseResult(source=source, detected_format="csv")
    raw_lines = [ln for ln in lines if ln.strip()]
    if not raw_lines:
        return result

    # Detect delimiter (comma vs tab) from header line
    header_line = raw_lines[0]
    delimiter = "\t" if ("\t" in header_line and "," not in header_line) else ","

    reader = csv.DictReader(io.StringIO("\n".join(raw_lines)), delimiter=delimiter)
    if not reader.fieldnames:
        if strict:
            raise ParseError(f"{source}: missing CSV header row")
        return result

    clean_fields = [f.strip() for f in reader.fieldnames if f is not None]
    for row_no, row in enumerate(reader, start=2):
        if None in row and strict:
            raise ParseError(f"{source}:{row_no}: extra columns beyond header")

        cleaned: dict[str, object] = {}
        for field in clean_fields:
            if field in row:
                cleaned[field] = row[field]
        # Handle whitespace around header names
        if not cleaned:
            for k, v in row.items():
                if k is not None:
                    cleaned[k.strip()] = v

        added = _ingest_record(cleaned, result.series, time_col)
        if added:
            result.records_read += 1
        else:
            result.skipped_lines += 1
            if strict:
                raise ParseError(f"{source}:{row_no}: row contains no numeric metric values")

    return result


def parse_stream(
    stream: TextIO,
    *,
    fmt: InputFormat = "auto",
    time_col: str | None = None,
    strict: bool = False,
    source: str = "<stdin>",
    metrics_filter: Sequence[str] | None = None,
    tail: int | None = None,
) -> ParseResult:
    """Parse a text stream in JSONL or CSV format with optional filtering and tailing."""
    lines = stream.readlines()
    resolved_fmt: Literal["jsonl", "csv"] = (
        detect_format(lines, filename=None if source == "<stdin>" else source)
        if fmt == "auto"
        else fmt
    )

    if resolved_fmt == "jsonl":
        result = parse_jsonl_lines(lines, time_col=time_col, strict=strict, source=source)
    elif resolved_fmt == "csv":
        result = parse_csv_lines(lines, time_col=time_col, strict=strict, source=source)
    else:
        raise ParseError(f"Unsupported format: {fmt}")

    if metrics_filter:
        result.series = filter_series(result.series, metrics_filter)

    if tail is not None and tail > 0:
        result.series = {name: s.tail(tail) for name, s in result.series.items()}

    return result


def parse_files(
    paths: Sequence[str | Path],
    *,
    fmt: InputFormat = "auto",
    time_col: str | None = None,
    strict: bool = False,
    metrics_filter: Sequence[str] | None = None,
    tail: int | None = None,
) -> ParseResult:
    """Parse and merge one or more metric files into a single ParseResult."""
    combined = ParseResult(source=", ".join(str(p) for p in paths))
    formats_seen: set[str] = set()

    for path_like in paths:
        path = Path(path_like)
        if not path.exists():
            raise FileNotFoundError(f"Input file not found: {path}")
        with path.open("r", encoding="utf-8") as fh:
            part = parse_stream(
                fh,
                fmt=fmt,
                time_col=time_col,
                strict=strict,
                source=str(path),
                metrics_filter=None,
                tail=None,
            )
        formats_seen.add(part.detected_format)
        combined.records_read += part.records_read
        combined.skipped_lines += part.skipped_lines
        combined.warnings.extend(part.warnings)
        for name, ser in part.series.items():
            if name not in combined.series:
                combined.series[name] = MetricSeries(name=name)
            combined.series[name].values.extend(ser.values)
            combined.series[name].timestamps.extend(ser.timestamps)

    combined.detected_format = "+".join(sorted(formats_seen)) if formats_seen else "jsonl"

    if metrics_filter:
        combined.series = filter_series(combined.series, metrics_filter)

    if tail is not None and tail > 0:
        combined.series = {name: s.tail(tail) for name, s in combined.series.items()}

    return combined


def filter_series(
    series: dict[str, MetricSeries],
    patterns: Sequence[str],
) -> dict[str, MetricSeries]:
    """Filter metric series by exact names or fnmatch glob patterns."""
    cleaned = [p.strip() for p in patterns if p.strip()]
    if not cleaned:
        return series
    selected: dict[str, MetricSeries] = {}
    for name, metric in series.items():
        if any(fnmatch.fnmatchcase(name, pat) for pat in cleaned):
            selected[name] = metric
    return selected
