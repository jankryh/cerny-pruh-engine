import { validIban, validLuhn } from './checksums';
import type { Span } from './types';

export interface Rule {
  label: string;
  re: RegExp;
  /** capture group that is the span (default: whole match) */
  group?: number;
  ok?: (m: RegExpMatchArray) => boolean;
}

export function runRules(text: string, rules: Rule[]): Span[] {
  const out: Span[] = [];
  for (const r of rules) {
    for (const m of text.matchAll(r.re)) {
      if (r.ok && !r.ok(m)) continue;
      const g = m[r.group ?? 0];
      if (!g) continue;
      const start = m.index + m[0].indexOf(g);
      out.push({ start, end: start + g.length, label: r.label, source: 'rule' });
    }
  }
  return out;
}

export const L = 'A-Za-zÁČĎÉĚÍŇÓŘŠŤÚŮÝŽáčďéěíňóřšťúůýž';

export const ALWAYS: Rule[] = [
  { label: 'EMAIL', re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  // OCR reads "@" as "©", "(©", "($", "(@"; overlap with the clean rule is harmless (union)
  { label: 'EMAIL', re: /[\w.+-]+\s?(?:\(?[©$@]|\()\s?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/g },
  { label: 'FINANCIAL', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, ok: (m) => validIban(m[0]) },
  { label: 'FINANCIAL', re: /\b\d{4}(?:[ -]?\d{4}){2}[ -]?\d{1,7}\b/g, ok: (m) => validLuhn(m[0]) },
  {
    label: 'PHONE',
    re: /(?<!\w)\+\d{1,3}(?:[ -]?\(?\d{1,4}\)?){2,5}(?!\d)/g,
    ok: (m) => { const n = m[0].replace(/\D/g, '').length; return n >= 8 && n <= 15; },
  },
];

export const detectAlways = (text: string): Span[] => runRules(text, ALWAYS);
