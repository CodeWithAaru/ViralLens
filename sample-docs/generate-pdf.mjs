/**
 * Minimal PDF generator (no deps) for demo/testing.
 * Usage: node sample-docs/generate-pdf.mjs
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const lines = [
  "Acme Corp - Remote Work Policy",
  "Effective date: March 1, 2026 | Version: 3.2",
  "",
  "1. Eligibility",
  "Full-time employees in Engineering, Product, and Design may work",
  "remotely up to 3 days per week after a 90-day probation period.",
  "Customer Support may remote-work at most 1 day per week.",
  "",
  "2. Core collaboration hours",
  "Remote-eligible employees must be online between 10:00 and 15:00",
  "in their local timezone on remote days.",
  "",
  "3. Equipment stipend",
  "Eligible employees receive a one-time home-office stipend of",
  "USD 750 within 30 days of approval for desk, chair, and monitor.",
  "Internet bills are not reimbursable under this policy.",
  "",
  "4. Security requirements",
  "Remote workers must use the company VPN for production systems.",
  "Personal devices are not permitted for production access.",
  "",
  "5. Travel to HQ",
  "Employees outside a 50-mile radius of HQ must visit the San",
  "Francisco office at least once per quarter via corporate travel.",
  "",
  "6. Policy conflicts",
  "If this policy conflicts with a signed employment contract, the",
  "employment contract controls. Contact people@acme.example.",
];

function escapePdfText(s) {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

const contentLines = ["BT", "/F1 11 Tf", "50 760 Td", "14 TL"];
lines.forEach((line, i) => {
  if (i === 0) {
    contentLines.push("/F1 16 Tf", `(${escapePdfText(line)}) Tj`, "12 TL", "T*", "/F1 11 Tf");
  } else {
    contentLines.push(`(${escapePdfText(line)}) Tj`, "T*");
  }
});
contentLines.push("ET");
const stream = contentLines.join("\n");

const objects = [];
objects.push("1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n");
objects.push("2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n");
objects.push(
  "3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources<< /Font<< /F1 5 0 R >> >> >>endobj\n",
);
objects.push(`4 0 obj<< /Length ${Buffer.byteLength(stream)} >>stream\n${stream}\nendstream\nendobj\n`);
objects.push("5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n");

let pdf = "%PDF-1.4\n";
const offsets = [0];
for (const obj of objects) {
  offsets.push(Buffer.byteLength(pdf));
  pdf += obj;
}
const xrefStart = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length + 1}\n`;
pdf += "0000000000 65535 f \n";
for (let i = 1; i <= objects.length; i += 1) {
  pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
}
pdf += `trailer<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

const out = path.join(__dirname, "acme-remote-work-policy.pdf");
fs.writeFileSync(out, pdf);
console.log("Wrote", out);
