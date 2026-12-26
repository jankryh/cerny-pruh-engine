// Throwaway Czech rules prototype for the spike. Not production code; part A rewrites it in src/detect/rules.ts.
// Each rule returns {start, end, label, source: "rule"}.

const digits = (s) => s.replace(/\D/g, "");

export function validBirthNumber(raw) {
  const d = digits(raw);
  if (d.length !== 10 && d.length !== 9) return false;
  let yy = +d.slice(0, 2), mm = +d.slice(2, 4); const dd = +d.slice(4, 6);
  if (d.length === 9) { if (yy >= 54) return false; } // 9 digits only before 1954
  else {
    const n = BigInt(d);
    // mod 11; legacy exception: first 9 mod 11 == 10 and check digit 0
    if (n % 11n !== 0n && !(BigInt(d.slice(0, 9)) % 11n === 10n && d[9] === "0")) return false;
  }
  if (mm > 70) mm -= 70; else if (mm > 50) mm -= 50; else if (mm > 20) mm -= 20; // +20/+70 since 2004
  return mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31;
}

export function validIco(raw) {
  const d = digits(raw).padStart(8, "0");
  if (d.length !== 8) return false;
  const s = [...d.slice(0, 7)].reduce((a, c, i) => a + +c * (8 - i), 0);
  return (11 - (s % 11)) % 10 === +d[7];
}

const mod11 = (n, w) => [...n.padStart(w.length, "0")].reduce((a, c, i) => a + +c * w[i], 0) % 11 === 0;
export function validAccount(prefix, number) {
  return (!prefix || mod11(prefix, [10, 5, 8, 4, 2, 1])) && mod11(number, [6, 3, 7, 9, 10, 5, 8, 4, 2, 1]);
}

const L = "A-Za-zÁČĎÉĚÍŇÓŘŠŤÚŮÝŽáčďéěíňóřšťúůýž";
const U = "A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ";
const RULES = [
  { label: "ID_NUMBER", re: /\b\d{6}\/?\d{3,4}\b/g, ok: (m) => validBirthNumber(m[0]) },
  { label: "ID_NUMBER", re: /\bIČO?:?\s*(\d{8})\b/g, group: 1, ok: (m) => validIco(m[1]) },
  { label: "FINANCIAL", re: /\b(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})\b/g, ok: (m) => validAccount(m[1], m[2]) },
  { label: "PHONE", re: /(?<![\d/])(?:\+420\s?)?[2-9]\d{2}\s?\d{3}\s?\d{3}(?![\d/])/g },
  { label: "EMAIL", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  // OCR often misreads "@" as "©", "(©", "($", "(@"; only used where no clean e-mail matched (merge makes duplicates harmless)
  { label: "EMAIL", re: /[\w.+-]+\s?(?:\(?[©$@]|\()\s?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/g },
  { label: "DATE_OF_BIRTH", re: /\bnar(?:\.|ozen[aáý]?)\s*(\d{1,2}\.\s?\d{1,2}\.\s?\d{4})/g, group: 1 },
  { label: "ID_NUMBER", re: /\bparc\.\s*č\.\s*(\d+(?:\/\d+)?)/g, group: 1 },
  // street [number[/number]], PSČ town  (one line)
  { label: "ADDRESS", re: new RegExp(`(?:\\b(?:Na|U|V|Pod|Nad|K)\\s)?[${U}][${L}]*(?: [${L}]+)*? \\d+(?:\\/\\d+[a-z]?)?,\\s*\\d{3}\\s?\\d{2}\\s+[${L}]+(?:[ -][${L}]+)*`, "g") },
  { label: "ADDRESS", re: /\b\d{3}\s\d{2}\b/g }, // bare PSČ
  // place + date of signing
  { label: "ADDRESS", re: new RegExp(`\\bV\\s+([${L}]+)\\s+dne\\b`, "g"), group: 1 },
  { label: "DATE", re: /\bdne\s+(\d{1,2}\.\s?\d{1,2}\.\s?\d{4})/g, group: 1 },
  // health detail: trigger phrase + following 1-3 words up to punctuation
  { label: "HEALTH", re: new RegExp(`\\b(?:léčí\\s+se\\s+s|léčí\\s+s|trpí|diagnostikován[aoy]?\\s+s?|onemocněním|onemocnění|diagnóz[aouy]|nemocí)\\s+([${L}]+(?:\\s+[${L}]+){0,2}?)(?=[,.;]|\\s+a\\s|$)`, "gm"), group: 1 },
];

export function detectRules(text) {
  const out = [];
  for (const r of RULES) for (const m of text.matchAll(r.re)) {
    if (r.ok && !r.ok(m)) continue;
    const g = r.group ?? 0, start = m.index + m[0].indexOf(m[g]);
    out.push({ start, end: start + m[g].length, label: r.label, source: "rule" });
  }
  return out;
}

// Union of spans: overlapping/adjacent spans merge, longer label wins (redaction only needs coverage).
export function mergeSpans(spans) {
  const s = [...spans].sort((a, b) => a.start - b.start || b.end - a.end), out = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x.start <= last.end) { if (x.end > last.end) last.end = x.end; last.sources.add(x.source); }
    else out.push({ ...x, sources: new Set([x.source]) });
  }
  return out;
}
