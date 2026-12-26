/** Text normalised to NFC plus the maps back to the original offsets (DocCloak's writer needs offsets of the text it extracted). */
export interface Normalized { text: string; starts: number[]; ends: number[] }

/**
 * NFC-normalise `raw` chunk by chunk (a base char plus its combining marks), so each NFC code unit
 * knows the original range of its chunk. A redaction that touches a chunk covers it entirely (over-redaction, never a leak).
 */
export function normalizeNfc(raw: string): Normalized {
  let text = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (const m of raw.matchAll(/[^\p{M}]?\p{M}*|\p{M}+/gsu)) {
    if (!m[0]) continue;
    const n = m[0].normalize('NFC');
    for (let i = 0; i < n.length; i++) { starts.push(m.index); ends.push(m.index + m[0].length); }
    text += n;
  }
  return { text, starts, ends };
}

/** Map NFC ranges back onto the original text. */
export function toOriginal<T extends { start: number; end: number }>(n: Normalized, ranges: T[]): T[] {
  return ranges.filter((r) => r.end > r.start).map((r) => ({ ...r, start: n.starts[r.start]!, end: n.ends[r.end - 1]! }));
}
