// Spike: DocCloak PDF round trip in Node on the text-layer PDF. Detect with model + rules, write with █ blocks, re-extract.
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { readPdf, writeAnonymizedPdfWithReport } from "@doccloak/core/pdf";
import { createRedactor } from "@newmean-ai/pii";
import { detectRules, mergeSpans, propagate } from "./rules.mjs";

const S = process.env.SAMPLE ?? "sample";
const LANG = S.endsWith("-en") ? "en" : "cs";
const file = process.argv[2] ?? `out/${S}.pdf`;
const nm = new URL("node_modules/", import.meta.url).href;
// Node's fetch has no file: support; DocCloak fetches fonts/cmaps through it.
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, ...r) => { const s = String(u?.url ?? u); return s.startsWith("file:") ? new Response(await readFile(new URL(s))) : realFetch(u, ...r); };
const assets = {
  pdfjsWorkerUrl: nm + "pdfjs-dist/legacy/build/pdf.worker.mjs",
  cMapUrl: nm + "pdfjs-dist/cmaps/",
  standardFontDataUrl: nm + "pdfjs-dist/standard_fonts/",
  fontsUrl: nm + "@doccloak/core/fonts/liberation/",
};
const localFetch = async (url) => new Response(await readFile(new URL(url).pathname.replace(/^\/model\//, "./model/")));
const redactor = await createRedactor({ size: "large", modelUrl: "http://local/model/", fetch: localFetch, cache: false });
const { items } = JSON.parse(await readFile(`../tests/fixtures/${S}.expected.json`, "utf8"));

const bytes = new Uint8Array(await readFile(file));
const t0 = performance.now();
const ex = await readPdf(bytes, { assets });
console.log(`readPdf ${(performance.now() - t0).toFixed(0)} ms, ${ex.plainText.length} chars, unredactable=${JSON.stringify(ex.unredactable)} warnings=${JSON.stringify(ex.warnings)}`);
const text = ex.plainText;
const spans = mergeSpans(propagate(text, [...(await redactor.detect(text)), ...detectRules(text, LANG)]));
const missedInExtraction = items.filter((it) => !text.includes(it.value)).map((it) => it.value);
console.log("expected values not verbatim in extracted text:", JSON.stringify(missedInExtraction));
const reps = spans.map((s) => ({ start: s.start, end: s.end, replacement: "█".repeat(Math.max(1, [...text.slice(s.start, s.end)].length)) }));
const t1 = performance.now();
const res = await writeAnonymizedPdfWithReport(ex, reps, [], { assets });
console.log(`write ${(performance.now() - t1).toFixed(0)} ms, warnings=${JSON.stringify(res.warnings)} rasterized=${res.rasterizedPages} scan=${res.scanPages}`);
const outPath = file.replace(/\.pdf$/, ".redacted.pdf");
await writeFile(outPath, new Uint8Array(await res.blob.arrayBuffer()));
const re = execFileSync("pdftotext", [outPath, "-"]).toString().normalize("NFC");
const leaked = items.filter((it) => re.includes(it.value)).map((it) => it.value);
console.log(`re-extracted (pdftotext) ${re.length} chars; leaked expected values: ${leaked.length} ${JSON.stringify(leaked)}`);
console.log("first lines:\n" + re.split("\n").slice(0, 12).join("\n"));
