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

export function detectRules(text, lang = "all") {
  const out = [];
  const rules = lang === "all" ? [...RULES, ...EN_RULES, ...ALWAYS] : lang === "en" ? [...EN_RULES, ...ALWAYS] : [...RULES, ...ALWAYS];
  for (const r of rules) for (const m of text.matchAll(r.re)) {
    if (r.ok && !r.ok(m)) continue;
    const g = r.group ?? 0, start = m.index + m[0].indexOf(m[g]);
    out.push({ start, end: start + m[g].length, label: r.label, source: "rule" });
  }
  return out;
}

// --- language-independent checksum rules (always on) ---
export function validIban(raw) {
  const s = raw.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const r = s.slice(4) + s.slice(0, 4);
  return BigInt([...r].map((c) => (/[A-Z]/.test(c) ? c.charCodeAt(0) - 55 : c)).join("")) % 97n === 1n;
}
export function validLuhn(raw) {
  const d = digits(raw);
  if (d.length < 13 || d.length > 19) return false;
  return [...d].reverse().reduce((a, c, i) => { let v = +c; if (i % 2) { v *= 2; if (v > 9) v -= 9; } return a + v; }, 0) % 10 === 0;
}
const ALWAYS = [
  { label: "EMAIL", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  // OCR often misreads "@" as "©", "(©", "($", "(@"; merge makes duplicates with the clean rule harmless
  { label: "EMAIL", re: /[\w.+-]+\s?(?:\(?[©$@]|\()\s?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/g },
  { label: "FINANCIAL", re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, ok: (m) => validIban(m[0]) },
  { label: "FINANCIAL", re: /\b\d{4}(?:[ -]?\d{4}){2}[ -]?\d{1,7}\b/g, ok: (m) => validLuhn(m[0]) },
  { label: "PHONE", re: /(?<!\w)\+\d{1,3}(?:[ -]?\(?\d{1,4}\)?){2,5}(?!\d)/g, ok: (m) => { const n = digits(m[0]).length; return n >= 8 && n <= 15; } },
];

// --- English rules ---
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec";
const EN_DATE = `(?:\\d{1,2}(?:st|nd|rd|th)? (?:${MONTHS}),? \\d{4}|(?:${MONTHS}) \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}|\\d{4}-\\d{2}-\\d{2})`;
const EN_RULES = [
  { label: "DATE_OF_BIRTH", re: new RegExp(`\\b(?:born(?: on)?|DOB:?|D\\.O\\.B\\.:?|date of birth:?)\\s*(${EN_DATE})`, "gi"), group: 1 },
  // UK NI number: two prefix letters (not D,F,I,Q,U,V; second not O), 6 digits, suffix A-D
  { label: "ID_NUMBER", re: /\b(?![DFIQUV])[A-Z](?![DFIQUVO])[A-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g, ok: (m) => !/^(BG|GB|NK|KN|TN|NT|ZZ)/.test(m[0]) },
  // US SSN: area not 000/666/9xx, group not 00, serial not 0000
  { label: "ID_NUMBER", re: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g },
  // UK postcode (full form) and US state + ZIP
  { label: "ADDRESS", re: /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/g },
  { label: "ADDRESS", re: /\b(?:A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY]) \d{5}(?:-\d{4})?\b/g },
  // street line: number + words + street type
  { label: "ADDRESS", re: /\b\d{1,5} (?:[A-Z][a-z]+ ){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Close|Way|Place|Court|Boulevard|Blvd)\b/g },
  { label: "HEALTH", re: /\b(?:diagnosed with|suffers from|suffering from|treated for|diagnosis of)\s+((?:type \d )?[a-z]+(?: [a-z]+){0,2}?)(?=[,.;]| and\b| therefore\b|$)/gim, group: 1 },
  { label: "ADDRESS", re: /\bSigned (?:at|in) ([A-Z][a-z]+(?: [A-Z][a-z]+)?)\b/g, group: 1 },
  { label: "DATE", re: new RegExp(`\\bSigned (?:at|in) [A-Z][a-z]+(?: [A-Z][a-z]+)? on (${EN_DATE})`, "g"), group: 1 },
];

// Every value found once is redacted at all its exact occurrences (a name in the signature block, a repeated account).
export function propagate(text, spans) {
  const out = [...spans];
  const values = new Set(spans.map((s) => text.slice(s.start, s.end).trim()).filter((v) => v.length >= 4));
  for (const v of values) for (let i = text.indexOf(v); i !== -1; i = text.indexOf(v, i + 1)) out.push({ start: i, end: i + v.length, label: "PROPAGATED", source: "propagate" });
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
