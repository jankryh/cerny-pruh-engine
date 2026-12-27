import type { Finding, Source, Span } from './types';

/** Cut spans at blank lines (the model sometimes runs over a heading break) and trim whitespace. */
export function clipAtBlankLines(text: string, spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    let from = s.start;
    for (const m of text.slice(s.start, s.end).matchAll(/\n[ \t\r]*\n|$/g)) {
      const to = s.start + m.index;
      const piece = text.slice(from, to);
      const start = from + piece.length - piece.trimStart().length;
      const end = from + piece.trimEnd().length;
      if (end > start) out.push({ ...s, start, end });
      from = to + m[0].length;
    }
  }
  return out;
}

/** Union: overlapping or touching spans become one finding with the labels and sources of all of them. */
export function unionSpans(text: string, spans: Span[]): Finding[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: { start: number; end: number; labels: Set<string>; sources: Set<Source> }[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) {
      last.end = Math.max(last.end, s.end);
      last.labels.add(s.label);
      last.sources.add(s.source);
    } else out.push({ start: s.start, end: s.end, labels: new Set([s.label]), sources: new Set([s.source]) });
  }
  // a finding never starts or ends on whitespace (the bar for "Tomášem " must not swallow the space)
  return out.flatMap((o) => {
    const raw = text.slice(o.start, o.end);
    const start = o.start + raw.length - raw.trimStart().length, end = o.end - (raw.length - raw.trimEnd().length);
    return end > start ? [{ ...o, start, end }] : [];
  }).map((o, i) => ({
    id: `f${i}`, start: o.start, end: o.end, text: text.slice(o.start, o.end),
    labels: [...o.labels], sources: [...o.sources], enabled: true,
  }));
}

const isWordChar = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{M}\p{N}]/u.test(c);

// Czech declension: "Petr Novák" must also cover "Novákovi", "Petra", "Kubíček" → "Kubíčkem", "Nováková" → "Novákové".
const ENDINGS = ['ovou', 'ové', 'ovi', 'ech', 'ích', 'ům', 'ou', 'em', 'ým', 'á', 'é', 'a', 'e', 'ě', 'u', 'y', 'i', 'o'];
const NAME_FORM = `(?:${['', ...ENDINGS].join('|')})`;
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex sources for the declined forms of one capitalised name word (stem >= 4 letters, else none: "Eva", "Malá" stay exact). */
export function nameForms(word: string): string | null {
  if (!/^\p{Lu}\p{Ll}+$/u.test(word)) return null;
  const end = ENDINGS.find((e) => word.endsWith(e));
  const stem = end ? word.slice(0, -end.length) : word;
  if (stem.length < 4) return null; // "Malá", "Eva", "Petra": too short to decline without hitting ordinary words
  const stems = [stem];
  if (/[^aeiouyáéíóúůýě][e][kc]$/.test(stem)) stems.push(stem.slice(0, -2) + stem.slice(-1)); // Kubíček → Kubíčk-em, Němec → Němc-e
  return `(?:${stems.map(esc).join('|')})${NAME_FORM}`;
}

/**
 * Re-union the enabled findings and add every other exact whole-word occurrence of each enabled value (>= 4 chars).
 * Disabled findings are kept as they are and are not propagated.
 */
export function propagate(text: string, findings: Finding[]): Finding[] {
  const on = findings.filter((f) => f.enabled);
  const spans: Span[] = on.flatMap((f) => f.labels.flatMap((label) => f.sources.map((source) => ({ start: f.start, end: f.end, label, source }))));
  for (const v of new Set(on.map((f) => f.text).filter((v) => v.length >= 4))) {
    for (let i = text.indexOf(v); i !== -1; i = text.indexOf(v, i + 1)) {
      if (!isWordChar(text[i - 1]) && !isWordChar(text[i + v.length]) && !on.some((f) => f.start === i && f.end === i + v.length)) spans.push({ start: i, end: i + v.length, label: 'PROPAGATED', source: 'propagated' });
    }
  }
  // names in other grammatical cases: each word of a PERSON finding, in all its declined forms
  const forms = new Set(on.filter((f) => f.labels.includes('PERSON')).flatMap((f) => f.text.split(/\s+/)).map(nameForms).filter((x): x is string => !!x));
  if (forms.size) {
    for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${[...forms].join('|')})(?![\\p{L}\\p{M}\\p{N}])`, 'gu'))) {
      spans.push({ start: m.index, end: m.index + m[0].length, label: 'PROPAGATED', source: 'propagated' });
    }
  }
  const merged = unionSpans(text, spans).map((f) => ({ ...f, labels: f.labels.length > 1 ? f.labels.filter((l) => l !== 'PROPAGATED') : f.labels }));
  return [...merged, ...findings.filter((f) => !f.enabled)]
    .sort((a, b) => a.start - b.start)
    .map((f, i) => ({ ...f, id: `f${i}` }));
}

/** Add a manual selection and propagate it to its other occurrences. */
export function addManual(text: string, findings: Finding[], start: number, end: number): Finding[] {
  const manual: Finding = { id: 'manual', start, end, text: text.slice(start, end), labels: ['MANUAL'], sources: ['manual'], enabled: true };
  return propagate(text, [...findings, manual]);
}
