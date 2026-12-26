// Spike: measure @newmean-ai/pii (large) alone and with the Czech rules on the fictional sample.
// Usage: node eval.mjs [path/to/text] [path/to/expected.json]
import { readFile } from "node:fs/promises";
import { createRedactor } from "@newmean-ai/pii";
import { detectRules, mergeSpans, propagate } from "./rules.mjs";

const textPath = process.argv[2] ?? "../tests/fixtures/sample.txt";
const expPath = process.argv[3] ?? "../tests/fixtures/sample.expected.json";
const text = (await readFile(textPath, "utf8")).normalize("NFC");
const { items } = JSON.parse(await readFile(expPath, "utf8"));

// Serve the self-hosted model folder from disk (no network): modelUrl + custom fetch.
const localFetch = async (url) => {
  const p = new URL(url).pathname.replace(/^\/model\//, "./model/");
  try { return new Response(await readFile(p)); } catch { return new Response(null, { status: 404 }); }
};
const t0 = performance.now();
const redactor = await createRedactor({ size: "large", modelUrl: "http://local/model/", fetch: localFetch, cache: false });
const tLoad = performance.now() - t0;
const t1 = performance.now();
const model = (await redactor.detect(text)).map((s) => ({ ...s, source: "model" }));
const tDetect = performance.now() - t1;
const lang = process.env.LANG_RULES ?? (textPath.includes("-en") ? "en" : "cs");
const rules = detectRules(text, lang);

// Ground-truth occurrences: every place each expected value occurs.
const occ = items.flatMap((it) => {
  const r = []; let i = -1;
  while ((i = text.indexOf(it.value, i + 1)) !== -1) r.push({ ...it, start: i, end: i + it.value.length });
  if (!r.length) throw new Error(`expected value not in text: ${it.value}`);
  return r;
});

function score(name, spans) {
  const merged = mergeSpans(spans);
  const covered = (o) => { // every char of the occurrence (ignoring spaces) is inside some span
    for (let k = o.start; k < o.end; k++) if (text[k] !== " " && !merged.some((s) => s.start <= k && k < s.end)) return false;
    return true;
  };
  const byType = {};
  for (const it of items) {
    const t = (byType[it.type] ??= { found: 0, total: 0, missed: [] });
    t.total++;
    if (occ.filter((o) => o.id === it.id).every(covered)) t.found++; else t.missed.push(it.value);
  }
  // Precision: a predicted span is a true positive if it overlaps any ground-truth occurrence.
  const tp = (s) => occ.some((o) => s.start < o.end && o.start < s.end);
  const fps = merged.filter((s) => !tp(s)).map((s) => text.slice(s.start, s.end));
  const found = Object.values(byType).reduce((a, t) => a + t.found, 0);
  // Char-level precision: share of redacted non-space chars that belong to some expected occurrence.
  let red = 0, good = 0;
  for (const s of merged) for (let k = s.start; k < s.end; k++) if (text[k] !== " ") { red++; if (occ.some((o) => o.start <= k && k < o.end)) good++; }
  console.log(`\n## ${name}`);
  console.log(`recall items: ${found}/${items.length}`);
  console.log(`precision spans: ${merged.length - fps.length}/${merged.length}; chars: ${good}/${red} (${(100 * good / red).toFixed(1)} %)`);
  console.log("| type | found/total | missed |");
  for (const [t, v] of Object.entries(byType)) console.log(`| ${t} | ${v.found}/${v.total} | ${v.missed.join("; ")} |`);
  console.log("false-positive spans:", JSON.stringify(fps));
  if (process.env.DEBUG) console.log("over-redacted chars:", JSON.stringify(merged.flatMap((s) => { const t = text.slice(s.start, s.end); return occ.some((o) => o.start <= s.start && s.end <= o.end) ? [] : [t]; })));
}

console.log(`package ${redactor.info.packageVersion}, model ${redactor.info.modelVersion} ${redactor.info.size}/${redactor.info.variant}, engine ${redactor.engine}, verified ${redactor.info.verified}`);
console.log(`load ${tLoad.toFixed(0)} ms, detect ${tDetect.toFixed(0)} ms on ${text.length} chars`);
console.log("model spans:", JSON.stringify(model.map((s) => [s.label, text.slice(s.start, s.end)])));
score("model alone", model);
score("rules alone", rules);
score("model + rules", [...model, ...rules]);
score("model + rules + propagation", propagate(text, [...model, ...rules]));
console.log(`(rules language: ${lang})`);
