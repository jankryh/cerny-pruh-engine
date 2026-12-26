// Spike: scanned (image-only) PDF -> DocCloak readPdf with a host OCR (tesseract.js, Czech data) -> detect -> write -> re-OCR the output.
// Usage: node scan-roundtrip.mjs [fast|best]
import { readFile, writeFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";
import { readPdf, writeAnonymizedPdfWithReport } from "@doccloak/core/pdf";
import { createRedactor } from "@newmean-ai/pii";
import { detectRules, mergeSpans, propagate } from "./rules.mjs";

const variant = process.argv[2] ?? "fast";
const nm = new URL("node_modules/", import.meta.url).href;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, ...r) => { const s = String(u?.url ?? u); return s.startsWith("file:") ? new Response(await readFile(new URL(s))) : realFetch(u, ...r); };
const assets = { pdfjsWorkerUrl: nm + "pdfjs-dist/legacy/build/pdf.worker.mjs", cMapUrl: nm + "pdfjs-dist/cmaps/", standardFontDataUrl: nm + "pdfjs-dist/standard_fonts/", fontsUrl: nm + "@doccloak/core/fonts/liberation/" };
const canvasFactory = { create: (w, h) => { const canvas = createCanvas(w, h), context = canvas.getContext("2d");
  return { canvas, context, toPng: async () => new Uint8Array(await canvas.encode("png")), getImageData: () => context.getImageData(0, 0, canvas.width, canvas.height).data }; } };

const worker = await createWorker("ces", 1, { langPath: new URL(`tessdata/${variant}/`, import.meta.url).pathname, cacheMethod: "none", gzip: false });
// Host OCR: crop region -> tesseract -> lines with word + symbol boxes (in the crop's pixels, as DocCloak expects).
const recognizeText = async (canvas, region) => {
  const w = Math.ceil(region.x1 - region.x0), h = Math.ceil(region.y1 - region.y0);
  const crop = createCanvas(w, h);
  crop.getContext("2d").drawImage(canvas, region.x0, region.y0, w, h, 0, 0, w, h);
  const { data } = await worker.recognize(await crop.encode("png"), {}, { blocks: true });
  return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({
    baseline: l.baseline, words: l.words.map((wd) => ({ text: wd.text, bbox: wd.bbox, confidence: wd.confidence, symbols: wd.symbols.map((s) => ({ text: s.text, bbox: s.bbox })) })),
  }))));
};

const localFetch = async (url) => new Response(await readFile(new URL(url).pathname.replace(/^\/model\//, "./model/")));
const redactor = await createRedactor({ size: "large", modelUrl: "http://local/model/", fetch: localFetch, cache: false });
const { items } = JSON.parse(await readFile("../tests/fixtures/sample.expected.json", "utf8"));

const t0 = performance.now();
const ex = await readPdf(new Uint8Array(await readFile("out/sample-scan.pdf")), { assets, canvasFactory, recognizeText });
const text = ex.plainText.normalize("NFC");
console.log(`readPdf+OCR(${variant}) ${(performance.now() - t0).toFixed(0)} ms, ${text.length} chars, unredactable=${JSON.stringify(ex.unredactable)}, warnings=${ex.warnings.length}`);
const squash = (s) => s.replace(/\s+/g, "");
const notInOcr = items.filter((it) => !squash(text).includes(squash(it.value))).map((it) => it.value);
console.log(`expected values present in OCR text (whitespace-insensitive): ${items.length - notInOcr.length}/${items.length}; garbled: ${JSON.stringify(notInOcr)}`);
const spans = mergeSpans(propagate(text, [...(await redactor.detect(text)), ...detectRules(text, "cs")]));
// Recall on OCR text: item counts as found when its (whitespace-insensitive) occurrence is fully covered.
const covered = (it) => { const v = squash(it.value); const map = []; let sq = ""; for (let k = 0; k < text.length; k++) if (!/\s/.test(text[k])) { map.push(k); sq += text[k]; }
  let i = sq.indexOf(v); if (i < 0) return false; for (; i >= 0; i = sq.indexOf(v, i + 1)) for (let j = i; j < i + v.length; j++) if (!spans.some((s) => s.start <= map[j] && map[j] < s.end)) return false; return true; };
const found = items.filter(covered);
console.log(`recall on OCR text (strict, value verbatim): ${found.length}/${items.length}; missed: ${JSON.stringify(items.filter((it) => !covered(it)).map((it) => it.value))}`);
// Garbled e-mails: show whether the OCR-tolerant e-mail rule covered what OCR produced on the "e-mail:" lines.
for (const m of text.matchAll(/e-mail:\s*(\S+)/g)) { const st = m.index + m[0].indexOf(m[1]); console.log(`e-mail as OCR read it: ${JSON.stringify(m[1])} covered=${spans.some((s) => s.start <= st && st + m[1].length <= s.end)}`); }
await writeFile(`out/scan-ocr-${variant}.txt`, text);
const reps = spans.map((s) => ({ start: s.start, end: s.end, replacement: "█".repeat(Math.max(1, s.end - s.start)) }));
const t1 = performance.now();
const res = await writeAnonymizedPdfWithReport(ex, reps, [], { assets, canvasFactory, allowUnredactable: false });
console.log(`write ${(performance.now() - t1).toFixed(0)} ms; scanPages=${res.scanPages} rasterized=${res.rasterizedPages} warnings=${JSON.stringify(res.warnings)}`);
await writeFile(`out/sample-scan.redacted.${variant}.pdf`, new Uint8Array(await res.blob.arrayBuffer()));
// Re-OCR the redacted output independently (render 200 dpi, tesseract) and look for any expected value.
const { execFileSync } = await import("node:child_process");
execFileSync("pdftoppm", ["-r", "200", "-gray", "-png", `out/sample-scan.redacted.${variant}.pdf`, `out/reocr-${variant}`]);
let re = "";
for (const f of (await import("node:fs")).readdirSync("out").filter((f) => f.startsWith(`reocr-${variant}-`)).sort()) re += (await worker.recognize(`out/${f}`)).data.text;
re = squash(re.normalize("NFC"));
const textLayer = squash(execFileSync("pdftotext", [`out/sample-scan.redacted.${variant}.pdf`, "-"]).toString().normalize("NFC"));
console.log(`re-OCR leaks: ${JSON.stringify(items.filter((it) => re.includes(squash(it.value))).map((it) => it.value))}; text-layer leaks: ${JSON.stringify(items.filter((it) => textLayer.includes(squash(it.value))).map((it) => it.value))}`);
await worker.terminate();
