import type { Finding } from '../detect/types';
import { toReplacements } from '../io/replacements';

export interface Seg {
  start: number;
  end: number;
  kind: 'plain' | 'bar' | 'off';
  /** finding ids covered by a bar / outline */
  ids: string[];
  /** what the preview shows: for a bar of a document, the whole joined range on one line (as the output does, ADR 0004) */
  shown: string;
}

/**
 * Preview segments that mirror the output. For PDF/DOCX (`join`) enabled ranges are merged exactly like `toReplacements` does:
 * whitespace-only gaps join, and a range across a line break is ONE bar (the file gets the bar on the first line and the continuation is removed).
 * For plain text each enabled finding is its own bar, like `redactText`.
 */
export function previewSegments(text: string, findings: Finding[], join: boolean): Seg[] {
  const on = findings.filter((f) => f.enabled);
  let ranges: { start: number; end: number }[];
  if (join) ranges = toReplacements(on, text);
  else {
    ranges = [];
    for (const f of [...on].sort((a, b) => a.start - b.start)) {
      const last = ranges[ranges.length - 1];
      if (last && f.start < last.end) last.end = Math.max(last.end, f.end);
      else ranges.push({ start: f.start, end: f.end });
    }
  }
  const bars: Seg[] = ranges.map((r) => ({
    start: r.start, end: r.end, kind: 'bar', shown: join ? text.slice(r.start, r.end).replace(/\s+/g, ' ') : text.slice(r.start, r.end),
    ids: on.filter((f) => f.start < r.end && f.end > r.start).map((f) => f.id),
  }));
  const offs: Seg[] = findings
    .filter((f) => !f.enabled && !bars.some((b) => f.start < b.end && f.end > b.start))
    .map((f) => ({ start: f.start, end: f.end, kind: 'off' as const, shown: text.slice(f.start, f.end), ids: [f.id] }));
  const marks = [...bars, ...offs].sort((a, b) => a.start - b.start);
  const out: Seg[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start < at) continue; // overlapping outlines: the first wins
    if (m.start > at) out.push({ start: at, end: m.start, kind: 'plain', ids: [], shown: text.slice(at, m.start) });
    out.push(m);
    at = m.end;
  }
  if (at < text.length) out.push({ start: at, end: text.length, kind: 'plain', ids: [], shown: text.slice(at) });
  return out;
}

export interface Group { label: string; rows: { key: string; text: string; ids: string[]; count: number; enabled: boolean }[] }

const ORDER = ['PERSON', 'ADDRESS', 'ID_NUMBER', 'FINANCIAL', 'PHONE', 'EMAIL', 'DATE_OF_BIRTH', 'DATE', 'HEALTH', 'SECRET', 'USERNAME', 'MANUAL'];

/** Label priority when one span carries several labels: an account is not also a NUMBER. */
const SPECIFIC = ['FINANCIAL', ...ORDER.filter((o) => o !== 'FINANCIAL')];

/** Findings grouped by type; one row per distinct value (toggling a row toggles all its occurrences). */
export function groupFindings(findings: Finding[]): Group[] {
  const byLabel = new Map<string, Map<string, Group['rows'][number]>>();
  // One span is counted once: a finding inside a wider kept one folds into it; between equal spans the more specific label wins.
  const labelOf = (f: Finding): string => { const real = f.labels.filter((l) => l !== 'PROPAGATED'); return SPECIFIC.find((o) => real.includes(o)) ?? 'OTHER'; };
  const rank = (f: Finding): number => { const i = SPECIFIC.indexOf(labelOf(f)); return i < 0 ? 99 : i; };
  const kept: { f: Finding; ids: string[] }[] = [];
  for (const f of [...findings].sort((a, b) => (b.end - b.start) - (a.end - a.start) || rank(a) - rank(b))) {
    const host = kept.find((k) => f.start >= k.f.start && f.end <= k.f.end);
    if (host) host.ids.push(f.id); else kept.push({ f, ids: [f.id] });
  }
  kept.sort((a, b) => a.f.start - b.f.start);
  // the same value found twice under different labels (e.g. an account once as FINANCIAL, once as a NUMBER) is one row under the more specific label
  const best = new Map<string, Finding>();
  for (const { f } of kept) { const b = best.get(f.text); if (!b || rank(f) < rank(b)) best.set(f.text, f); }
  for (const { f, ids } of kept) {
    const label = labelOf(best.get(f.text)!);
    const rows = byLabel.get(label) ?? new Map();
    byLabel.set(label, rows);
    const key = `${label}|${f.text}`;
    const row = rows.get(key) ?? { key, text: f.text.replace(/\s+/g, ' '), ids: [], count: 0, enabled: f.enabled };
    row.ids.push(...ids);
    row.count++;
    rows.set(key, row);
  }
  return [...byLabel.entries()]
    .sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b) || a.localeCompare(b))
    .map(([label, rows]) => ({ label, rows: [...rows.values()] }));
}

/** Map a DOM selection inside the preview to text offsets. A selection touching a bar covers the whole bar. */
export function selectionOffsets(root: HTMLElement, range: Range, textLength: number): [number, number] | null {
  const at = (node: Node, off: number): number | null => {
    if (node === root) {
      const child = root.childNodes[off] as HTMLElement | undefined;
      return child ? Number(child.dataset.s) : textLength;
    }
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
    const seg = el?.closest<HTMLElement>('[data-s]');
    if (!seg || !root.contains(seg)) return null;
    const s = Number(seg.dataset.s), e = Number(seg.dataset.e);
    if (seg.tagName === 'MARK') return off <= 0 ? s : e;
    return node.nodeType === Node.TEXT_NODE ? s + off : off <= 0 ? s : e;
  };
  const a = at(range.startContainer, range.startOffset);
  const b = at(range.endContainer, range.endOffset);
  return a === null || b === null || b <= a ? null : [a, b];
}

/**
 * The document library's warnings are English and name the library; show them in the UI language.
 * Known shapes get their own text, anything else a generic "check page N" line (never the raw English string).
 */
export type DocWarning = { key: 'warn.scanPage' | 'warn.imageText' | 'warn.imageTextUnread' | 'warn.other'; page: number | null; n: number | null };
export function docWarning(w: string): DocWarning {
  const page = Number(/^page (\d+):/.exec(w)?.[1]) || null;
  let m: RegExpExecArray | null;
  if ((m = /no text layer; .* own OCR \((\d+) words\)/.exec(w))) return { key: 'warn.scanPage', page, n: Number(m[1]) };
  if ((m = /shows text its (?:OCR|text) layer does not have \((\d+) lines.*own OCR/.exec(w))) return { key: 'warn.imageText', page, n: Number(m[1]) };
  if ((m = /shows text its (?:OCR|text) layer does not have \((\d+) lines.*cannot be found or redacted/.exec(w))) return { key: 'warn.imageTextUnread', page, n: Number(m[1]) };
  return { key: 'warn.other', page, n: null };
}
