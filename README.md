# metrics-spark-tui

Zero-dependency Python 3.10+ terminal analytics renderer that turns JSONL and CSV metric streams (files or stdin) into compact Unicode sparklines (`▁▂▃▄▅▆▇█`), horizontal histograms, p50/p90/p95/p99 percentile tables, rate-of-change deltas, threshold status indicators, and Markdown, JSON, or self-contained HTML/SVG snapshots.

## Features

- Pure Python standard library runtime (no third-party packages required)
- Auto-detects wide JSONL, nested JSON objects (dotted keys), tall `{metric, value}` streams, JSON arrays, CSV, and TSV
- Multi-metric Unicode sparklines with bucket resampling and `--ascii` / `--no-color` fallback
- Horizontal frequency histograms using fractional Unicode block glyphs
- Linear-interpolated p50, p90, p95, and p99 breakdowns with min, mean, max, and rate-of-change deltas
- Per-metric or glob threshold rules (`warn` / `crit`, upper or lower bounds) with CI-friendly `--fail-on` exit codes
- Export to GitHub-flavored Markdown tables, structured JSON, or standalone HTML/SVG snapshots with zero external assets

## Architecture

```text
  JSONL / CSV / TSV (files or stdin)
                 |
                 v
     +-----------------------+
     |   parser.py           |  Auto-detect format, flatten nested keys,
     |   parse_stream/files  |  support wide & tall schemas, filter/tail
     +-----------+-----------+
                 |
                 v
     +-----------------------+
     |   stats.py            |  Percentiles (p50/p90/p95/p99), deltas,
     |   summarize_all       |  histograms, resampling, threshold status
     +-----+-----------+-----+
           |           |
           v           v
  +----------------+  +------------------+
  | render.py      |  | export.py        |
  | Unicode/ASCII  |  | Markdown tables  |
  | panels, sparks,|  | Standalone HTML  |
  | hist, tables   |  | with inline SVG  |
  +----------------+  | & JSON reports   |
                      +------------------+
```

## Installation

Install directly from GitHub:

```bash
pip install git+https://github.com/amanhammadK/metrics-spark-tui.git
```

Or install locally in editable mode for development:

```bash
git clone https://github.com/amanhammadK/metrics-spark-tui.git
cd metrics-spark-tui
pip install -e ".[dev]"
```

## Usage Examples

### Render a full dashboard from stdin

```bash
cat metrics.jsonl | metrics-spark summary \
  --width 20 \
  --threshold "latency_ms:warn=100,crit=140" \
  --threshold "cpu_pct:warn=60,crit=85" \
  --histograms
```

Sample output (`--no-color`):

```text
┌─ METRICS SPARK OVERVIEW ─────────────────────────────────────────┐
│ Source: <stdin>  |  Format: JSONL  |  Records: 10  |  Metrics: 3 │
│ Status: 1 OK  2 WARN  0 CRIT                                     │
└──────────────────────────────────────────────────────────────────┘

┌─ SPARKLINES ───────────────────────────────────────────────────────────────────────────────────────┐
│ latency_ms  ▁▁▁▂▃▆█▅▃▃            last=  52.40  p95=  135.3  min/max=24.10/154.0   ▲117.4%  [WARN] │
│ cpu_pct     ▁▂▂▄▆▇█▆▄▃            last=  50.10  p95=  65.74  min/max=41.20/67.90    ▲21.6%  [WARN] │
│ error_rate  ▁▁▁▂▄▅█▄▂▂            last=  0.400  p95=   1.78  min/max=0.200/2.10    ▲100.0%  [OK  ] │
└────────────────────────────────────────────────────────────────────────────────────────────────────┘

┌─ PERCENTILE & DELTA BREAKDOWN ───────────────────────────────────────────────────┐
│ METRIC       N    MIN   MEAN    P50    P90    P95    P99    MAX    DELTA  STATUS │
│ ──────────────────────────────────────────────────────────────────────────────── │
│ latency_ms  10  24.10  66.74  58.60  116.6  135.3  150.3  154.0  ▲117.4%  WARN   │
│ cpu_pct     10  41.20  53.62  52.90  63.58  65.74  67.47  67.90   ▲21.6%  WARN   │
│ error_rate  10  0.200  0.770  0.550   1.47   1.78   2.04   2.10  ▲100.0%  OK     │
└──────────────────────────────────────────────────────────────────────────────────┘
```

### Compact sparklines for selected metrics

```bash
metrics-spark spark latency.csv --metrics "api_*,db_*" --tail 200 --width 40
```

### Horizontal histogram breakdown

```bash
metrics-spark hist latency.jsonl --metrics latency_ms --bins 10 --ascii --no-color
```

### CI threshold gate (exit code 2 on breach)

```bash
metrics-spark table bench.jsonl \
  -t "latency_ms:warn=120,crit=250" \
  -t "success_rate:warn<99.5,crit<99.0" \
  --threshold-stat p95 \
  --fail-on crit
```

### Export to Markdown, HTML/SVG, or JSON

```bash
metrics-spark export metrics.jsonl --to markdown --histograms -o report.md
metrics-spark export metrics.jsonl --to html --title "Load Test Snapshot" -o snapshot.html
metrics-spark export metrics.jsonl --to json > report.json
```

## Subcommands and Flags

### Subcommands

| Subcommand | Description |
| --- | --- |
| `summary` | Full dashboard with overview panel, sparklines, percentile table, and optional `--histograms` |
| `spark` | Compact multi-metric sparkline board with last, p95, min/max, delta, and threshold status |
| `hist` | Detailed horizontal frequency histograms for each metric |
| `table` | Aligned p50/p90/p95/p99 latency and rate-of-change breakdown table |
| `export` | Export report using `--to markdown\|html\|json` and optional `-o FILE` |

### Common Flags

| Flag | Default | Description |
| --- | --- | --- |
| `inputs` | stdin | One or more JSONL/CSV/TSV file paths (or `-` for stdin) |
| `-f, --format` | `auto` | Force input format: `auto`, `jsonl`, or `csv` |
| `-m, --metrics` | all | Comma-separated metric names or glob patterns (e.g. `http.*,cpu_pct`) |
| `--time-col` | auto | Explicit timestamp column/key name to exclude from numeric series |
| `--tail N` | none | Keep only the last `N` samples per metric |
| `--bins N` | `8` | Number of histogram bins |
| `--width N` | `32` | Character width for sparklines and histogram bars |
| `-t, --threshold SPEC` | none | Repeatable rule: `metric:warn=100,crit=250` or `rate:warn<99,crit<95` |
| `--threshold-stat` | `p95` | Stat evaluated against thresholds (`last`, `mean`, `p50`, `p90`, `p95`, `p99`, `max`, `min`) |
| `--fail-on` | none | Exit with status code `2` if any metric reaches `warn` or `crit` |
| `--strict` | off | Abort with exit code `1` on malformed input lines instead of skipping them |
| `--no-color` | off | Disable ANSI color sequences (also honors the `NO_COLOR` environment variable) |
| `--color` | `auto` | Control ANSI output: `auto`, `always`, or `never` |
| `--ascii` | off | Use plain ASCII characters instead of Unicode box and block glyphs |

### Exit Codes

| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Input, parsing, or CLI argument error |
| `2` | Threshold breach detected with `--fail-on warn\|crit` |

## Development

Run formatting, linting, and tests:

```bash
ruff format --check src tests
ruff check src tests
pytest -q
python -m metrics_spark --help
```

## License

MIT License. See [LICENSE](LICENSE).
