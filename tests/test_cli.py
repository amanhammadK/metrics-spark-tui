"""End-to-end CLI tests covering subcommands, flags, stdin/files, and exit codes."""

from __future__ import annotations

import io
import json
from pathlib import Path

from metrics_spark.cli import main

SAMPLE_JSONL = "\n".join(
    [
        '{"ts": "2026-01-01T00:00:00Z", "latency_ms": 20, "cpu_pct": 40}',
        '{"ts": "2026-01-01T00:00:01Z", "latency_ms": 35, "cpu_pct": 42}',
        '{"ts": "2026-01-01T00:00:02Z", "latency_ms": 50, "cpu_pct": 45}',
        '{"ts": "2026-01-01T00:00:03Z", "latency_ms": 110, "cpu_pct": 48}',
        '{"ts": "2026-01-01T00:00:04Z", "latency_ms": 240, "cpu_pct": 52}',
    ]
)


def _run_cli(argv: list[str], stdin_text: str = "") -> tuple[int, str, str]:
    out = io.StringIO()
    err = io.StringIO()
    code = main(argv, stdin=io.StringIO(stdin_text), stdout=out, stderr=err)
    return code, out.getvalue(), err.getvalue()


def test_cli_summary_stdin_no_color_ascii() -> None:
    code, out, err = _run_cli(["summary", "--no-color", "--ascii", "--histograms"], SAMPLE_JSONL)
    assert code == 0
    assert err == ""
    assert out.isascii()
    assert "\x1b[" not in out
    assert "latency_ms" in out
    assert "cpu_pct" in out


def test_cli_spark_hist_table_subcommands() -> None:
    code_s, out_s, _ = _run_cli(["spark", "--no-color", "--width", "10"], SAMPLE_JSONL)
    assert code_s == 0
    assert "latency_ms" in out_s
    assert "p95=" in out_s

    code_h, out_h, _ = _run_cli(["hist", "--no-color", "--bins", "5"], SAMPLE_JSONL)
    assert code_h == 0
    assert "latency_ms (n=5" in out_h

    code_t, out_t, _ = _run_cli(["table", "--no-color"], SAMPLE_JSONL)
    assert code_t == 0
    assert "P50" in out_t and "P99" in out_t


def test_cli_export_to_files(tmp_path: Path) -> None:
    src = tmp_path / "metrics.jsonl"
    src.write_text(SAMPLE_JSONL, encoding="utf-8")

    md_path = tmp_path / "report.md"
    code_md, _, err_md = _run_cli(
        ["export", str(src), "--to", "markdown", "--histograms", "-o", str(md_path)]
    )
    assert code_md == 0
    assert err_md == ""
    assert "| `latency_ms` |" in md_path.read_text(encoding="utf-8")

    html_path = tmp_path / "snapshot.html"
    code_html, _, err_html = _run_cli(["export", str(src), "--to", "html", "-o", str(html_path)])
    assert code_html == 0
    assert err_html == ""
    html_content = html_path.read_text(encoding="utf-8")
    assert "<svg" in html_content and "latency_ms" in html_content

    code_json, out_json, _ = _run_cli(["export", str(src), "--to", "json"])
    assert code_json == 0
    parsed = json.loads(out_json)
    assert parsed["records_read"] == 5


def test_cli_threshold_fail_on_exit_codes() -> None:
    code_ok, _, _ = _run_cli(
        [
            "table",
            "--no-color",
            "-t",
            "latency_ms:warn=100,crit=300",
            "--fail-on",
            "crit",
        ],
        SAMPLE_JSONL,
    )
    assert code_ok == 0

    code_warn, out_warn, _ = _run_cli(
        [
            "table",
            "--no-color",
            "-t",
            "latency_ms:warn=100,crit=300",
            "--fail-on",
            "warn",
        ],
        SAMPLE_JSONL,
    )
    assert code_warn == 2
    assert "WARN" in out_warn

    code_crit, out_crit, _ = _run_cli(
        [
            "table",
            "--no-color",
            "-t",
            "latency_ms:warn=100,crit=200",
            "--fail-on",
            "crit",
        ],
        SAMPLE_JSONL,
    )
    assert code_crit == 2
    assert "CRIT" in out_crit


def test_cli_error_exit_codes() -> None:
    code_empty, _, err_empty = _run_cli(["summary"], "")
    assert code_empty == 1
    assert "no numeric metrics" in err_empty

    code_missing, _, err_missing = _run_cli(["summary", "nonexistent_file.jsonl"])
    assert code_missing == 1
    assert "not found" in err_missing

    code_bad_thresh, _, err_bad = _run_cli(["summary", "-t", "bad_spec"], SAMPLE_JSONL)
    assert code_bad_thresh == 1
    assert "Invalid threshold" in err_bad

    code_strict, _, err_strict = _run_cli(["summary", "--strict"], '{"a": 1}\n{bad}\n')
    assert code_strict == 1
    assert "malformed JSON" in err_strict
