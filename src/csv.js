export function parseCsv(text) {
  const lines = String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const header = splitLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitLine(lines[i]);
    const row = {};
    header.forEach((h, idx) => {
      row[h] = cells[idx] !== undefined ? cells[idx].trim() : "";
    });
    rows.push(row);
  }
  return rows;
}

export function splitLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function stringifyCsv(rows) {
  if (!rows || rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const escape = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => escape(row[h])).join(","));
  }
  return lines.join("\n");
}

export function rowsToSeries(rows, valueKey = "value", timeKey = "t") {
  return rows
    .map((r) => {
      const v = parseFloat(r[valueKey]);
      const t = r[timeKey];
      if (Number.isFinite(v)) {
        const ts = t ? new Date(t).getTime() : Date.now();
        return { t: Number.isFinite(ts) ? ts : Date.now(), v };
      }
      return null;
    })
    .filter(Boolean)
    .sort((a, b) => a.t - b.t);
}