// Spike: DocCloak DOCX round trip in Node (xmldom shims the browser DOMParser/XMLSerializer).
import { readFile, writeFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import JSZip from "jszip";
const { window } = new JSDOM("");
globalThis.DOMParser = window.DOMParser; globalThis.XMLSerializer = window.XMLSerializer; globalThis.Node ??= window.Node;
const { readDocx, writeAnonymizedDocxWithReport } = await import("@doccloak/core/dom");
const { createRedactor } = await import("@newmean-ai/pii");
const { detectRules, mergeSpans, propagate } = await import("./rules.mjs");
const S = process.env.SAMPLE ?? "sample";
const LANG = S.endsWith("-en") ? "en" : "cs";

const localFetch = async (url) => new Response(await readFile(new URL(url).pathname.replace(/^\/model\//, "./model/")));
const redactor = await createRedactor({ size: "large", modelUrl: "http://local/model/", fetch: localFetch, cache: false });
const { items } = JSON.parse(await readFile(`../tests/fixtures/${S}.expected.json`, "utf8"));

const file = new File([await readFile(`out/${S}.docx`)], `${S}.docx`);
const ex = await readDocx(file);
const text = ex.plainText;
console.log(`readDocx ${text.length} chars, unredactable=${JSON.stringify(ex.unredactable)} warnings=${JSON.stringify(ex.warnings)}`);
console.log("expected values not verbatim in extracted text:", JSON.stringify(items.filter((it) => !text.includes(it.value)).map((it) => it.value)));
const spans = mergeSpans(propagate(text, [...(await redactor.detect(text)), ...detectRules(text, LANG)]));
const reps = spans.map((s) => ({ start: s.start, end: s.end, replacement: "█".repeat([...text.slice(s.start, s.end)].length) }));
const res = await writeAnonymizedDocxWithReport(ex, reps);
const buf = Buffer.from(await res.blob.arrayBuffer());
await writeFile(`out/${S}.redacted.docx`, buf);
// Re-extract: every XML part of the output, tags stripped and runs joined.
const zip = await JSZip.loadAsync(buf);
let all = "";
for (const n of Object.keys(zip.files)) if (/\.(xml|rels)$/.test(n)) all += (await zip.file(n).async("string")).replace(/<[^>]+>/g, "") + "\n";
const leaked = items.filter((it) => all.includes(it.value)).map((it) => it.value);
console.log(`warnings=${JSON.stringify(res.warnings)}; leaked expected values: ${leaked.length} ${JSON.stringify(leaked)}`);
console.log((await zip.file("word/document.xml").async("string")).replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "").split("\n").slice(4, 9).join("\n"));
