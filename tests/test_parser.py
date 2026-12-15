"""Tests for JSONL and CSV metric stream parsing."""

from __future__ import annotations

import io
from pathlib import Path

import pytest

from metrics_spark.parser import ParseError, detect_format, parse_files, parse_stream


def test_parse_wide_jsonl_and_nested_keys() -> None:
    payload = "\n".join(
        [
            '{"ts":"2026-01-01T00:00:00Z","latency_ms":12.5,"http":{"status_200":40},"ok":true}',
            '{"ts":"2026-01-01T00:00:01Z","latency_ms":18.0,"http":{"status_200":45},"ok":false}',
        ]
    )
    result = parse_stream(io.StringIO(payload), fmt="auto")
    assert result.detected_format == "jsonl"
    assert result.records_read == 2
    assert result.skipped_lines == 0
    assert result.series["latency_ms"].values == [12.5, 18.0]
    assert result.series["http.status_200"].values == [40.0, 45.0]
    assert "ok" not in result.series
    assert "ts" not in result.series


def test_parse_tall_jsonl_format() -> None:
    payload = "\n".join(
        [
            '{"ts": 1001, "metric": "cpu_pct", "value": 42.1}',
            '{"ts": 1002, "metric": "mem_mb", "value": 512}',
            '{"ts": 1003, "metric": "cpu_pct", "value": 55.4}',
        ]
    )
    result = parse_stream(io.StringIO(payload))
    assert result.series["cpu_pct"].values == [42.1, 55.4]
    assert result.series["mem_mb"].values == [512.0]


def test_parse_json_array_input() -> None:
    payload = '[{"latency_ms": 10}, {"latency_ms": 20}, {"latency_ms": 30}]'
    result = parse_stream(io.StringIO(payload), fmt="jsonl")
    assert result.records_read == 3
    assert result.series["latency_ms"].values == [10.0, 20.0, 30.0]


def test_parse_csv_and_tsv_auto_detection() -> None:
    csv_text = "timestamp,latency_ms,cpu_pct,host\n100,12.0,45.5,web-1\n101,25.5,48.0,web-1\n"
    res = parse_stream(io.StringIO(csv_text), fmt="auto")
    assert res.detected_format == "csv"
    assert res.records_read == 2
    assert res.series["latency_ms"].values == [12.0, 25.5]
    assert res.series["cpu_pct"].values == [45.5, 48.0]
    assert "host" not in res.series

    tsv_text = "time\tqueue_depth\n1\t5\n2\t9\n"
    res_tsv = parse_stream(io.StringIO(tsv_text), fmt="csv")
    assert res_tsv.series["queue_depth"].values == [5.0, 9.0]


def test_malformed_jsonl_skipped_by_default_and_fails_in_strict() -> None:
    payload = '{"latency_ms": 10}\n{not valid json}\n[1, 2, 3]\n{"latency_ms": 25}\n'
    res = parse_stream(io.StringIO(payload), fmt="jsonl", strict=False)
    assert res.records_read == 2
    assert res.skipped_lines == 2
    assert len(res.warnings) == 2
    assert res.series["latency_ms"].values == [10.0, 25.0]

    with pytest.raises(ParseError):
        parse_stream(io.StringIO(payload), fmt="jsonl", strict=True)


def test_ignores_nan_and_infinity_values() -> None:
    csv_text = "ts,latency_ms\n1,10\n2,NaN\n3,inf\n4,-inf\n5,20\n"
    res = parse_stream(io.StringIO(csv_text), fmt="csv")
    assert res.series["latency_ms"].values == [10.0, 20.0]


def test_metrics_filter_and_tail_window() -> None:
    payload = "\n".join(
        f'{{"http.latency": {i * 10}, "db.latency": {i * 5}, "cpu": {i}}}' for i in range(1, 7)
    )
    res = parse_stream(
        io.StringIO(payload),
        metrics_filter=["*.latency"],
        tail=3,
    )
    assert list(res.series.keys()) == ["http.latency", "db.latency"]
    assert res.series["http.latency"].values == [40.0, 50.0, 60.0]
    assert res.series["db.latency"].values == [20.0, 25.0, 30.0]


def test_parse_multiple_files_and_missing_file(tmp_path: Path) -> None:
    f1 = tmp_path / "part1.jsonl"
    f2 = tmp_path / "part2.csv"
    f1.write_text('{"latency_ms": 10}\n{"latency_ms": 20}\n', encoding="utf-8")
    f2.write_text("ts,latency_ms\n3,30\n4,40\n", encoding="utf-8")

    merged = parse_files([f1, f2])
    assert merged.records_read == 4
    assert merged.series["latency_ms"].values == [10.0, 20.0, 30.0, 40.0]
    assert detect_format(["a,b"], filename="sample.jsonl") == "jsonl"

    with pytest.raises(FileNotFoundError):
        parse_files([tmp_path / "does_not_exist.jsonl"])
