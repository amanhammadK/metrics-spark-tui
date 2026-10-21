function esc(s) {
  return String(s)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[\u0080-\uffff]/g, (m) => `\\${m.codePointAt(0).toString(8)}`);
}

export function buildPdf(title, lines) {
  const content = [];
  content.push(`BT /F1 14 Tf 40 770 Td (${esc(title)}) Tj ET`);
  let y = 740;
  for (const line of lines) {
    content.push(`BT /F1 10 Tf 40 ${y} Td (${esc(line)}) Tj ET`);
    y -= 16;
    if (y < 50) {
      content.push("0 0 0 rg 0 0 612 792 re f");
      content.push("0.99 g 0 0 612 792 re f");
      y = 740;
    }
  }

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content.join("\n"), "latin1")} >>\nstream\n${content.join("\n")}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}