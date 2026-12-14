/**
 * Writes small placeholder files for seeded resources into the local dev
 * store, so download links work out of the box. Skipped when S3 is configured.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/** A tiny but valid one-page PDF showing a few lines of text. */
export function placeholderPdf(lines: string[]) {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => "\\" + c).replace(/[^\x20-\x7e]/g, "?");
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 56 ${780 - i * 22} Td (${esc(l)}) Tj ET`).join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const CSV: Record<string, string> = {
  "seed/tolani/stops.csv":
    "stop,area,address,window\n1,Yaba,12 Herbert Macaulay Way,09:00-12:00\n2,Yaba,4 Commercial Ave,any\n3,Surulere,21 Adeniran Ogunsanya,10:00-14:00\n4,Ikeja,7 Allen Ave,14:00-16:00\n",
  "seed/tolani/deliveries-raw.csv":
    "id,date,area,rider,promised,delivered\nD001,2026-11-02,VI,Kunle,12:00,12:40\nD001,2026-11-02,VI,Kunle,12:00,12:40\nD002,2026-11-02,V/Island,Ada,15:00,16:10\nD003,2026-11-03,Lekki,Musa,14:00,17:05\n",
  "seed/brightcast/calendar.csv": "day,platform,format,caption,time\n1,Instagram,Reel,,\n2,TikTok,Video,,\n",
  "seed/ferrow/sme-financials.csv":
    "item,year1,year2\nrevenue,48000000,61000000\ncurrent_assets,15500000,19600000\ncurrent_liabilities,11800000,14000000\nreceivable_days,38,57\n",
};

export async function writeSeedFiles(keys: string[]) {
  if (process.env.S3_BUCKET) {
    console.log("S3 configured: skipping placeholder files (upload real ones through the builder).");
    return;
  }
  const dir = path.resolve(process.env.STORAGE_LOCAL_DIR || ".uploads");
  for (const key of keys) {
    const full = path.join(dir, key);
    await mkdir(path.dirname(full), { recursive: true });
    const body = key.endsWith(".csv")
      ? Buffer.from(CSV[key] ?? "column_a,column_b\n1,2\n")
      : placeholderPdf([path.basename(key), "Placeholder file from the JobRun demo seed.", "Replace it with a real document in the simulation builder."]);
    await writeFile(full, body);
  }
}
