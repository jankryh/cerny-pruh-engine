// Spike fixture generator: sample.txt -> sample.pdf (text layer), sample.docx, sample-scan.pdf (PNG only, no text).
// Part A owns the real generator (scripts/gen-fixtures.ts); this is a measurement aid.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { PDFDocument, rgb } from "@cantoo/pdf-lib";
import fontkit from "@cantoo/fontkit";
import JSZip from "jszip";

const S = process.env.SAMPLE ?? "sample";
const text = (await readFile(`../tests/fixtures/${S}.txt`, "utf8")).normalize("NFC");
await mkdir("out", { recursive: true });

// --- PDF with a real text layer, wrapped at ~85 chars ---
const wrap = (line, n = 85) => { const out = []; let cur = ""; for (const w of line.split(" ")) { if ((cur + " " + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); } out.push(cur); return out; };
const lines = text.split("\n").flatMap((l) => (l ? wrap(l) : [""]));
const pdf = await PDFDocument.create();
pdf.registerFontkit(fontkit);
const font = await pdf.embedFont(await readFile("node_modules/@doccloak/core/fonts/liberation/LiberationSerif-Regular.ttf"), { subset: true });
let page, y = 0;
for (const l of lines) {
  if (!page || y < 60) { page = pdf.addPage([595, 842]); y = 790; }
  page.drawText(l, { x: 60, y, size: 10.5, font, color: rgb(0, 0, 0) });
  y -= 15;
}
await writeFile(`out/${S}.pdf`, await pdf.save());

// --- minimal DOCX: one paragraph per line; split a few values over two runs to exercise run merging ---
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const para = (l) => {
  const m = l.match(/^(.*?)(Kubí)(ček.*)$/); // split "Kubíček" across runs on purpose
  const runs = m ? [m[1] + m[2], m[3]] : [l];
  return `<w:p>${runs.map((r) => `<w:r><w:t xml:space="preserve">${esc(r)}</w:t></w:r>`).join("")}</w:p>`;
};
const zip = new JSZip();
zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${text.split("\n").map(para).join("")}</w:body></w:document>`);
await writeFile(`out/${S}.docx`, await zip.generateAsync({ type: "nodebuffer" }));

// --- scanned variant (Czech sample only): rasterise at 200 dpi grayscale, embed PNGs into an image-only PDF ---
if (S !== "sample") { console.log(`written out/${S}.pdf, out/${S}.docx`); process.exit(0); }
execFileSync("pdftoppm", ["-r", "200", "-gray", "-png", `out/${S}.pdf`, "out/scan"]);
const scan = await PDFDocument.create();
for (const f of (await import("node:fs")).readdirSync("out").filter((f) => /^scan-\d+\.png$/.test(f)).sort()) {
  const img = await scan.embedPng(await readFile(`out/${f}`));
  scan.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
}
await writeFile("out/sample-scan.pdf", await scan.save());
console.log("written out/sample.pdf, out/sample.docx, out/sample-scan.pdf");
