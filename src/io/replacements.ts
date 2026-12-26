import type { Finding } from '../detect/types';
import { blocks } from './text';
import { toOriginal, type Normalized } from './nfc';

export interface Replacement { start: number; end: number; replacement: string }

/**
 * Enabled findings (found or manual) -> sorted, non-overlapping replacements of `raw` (the text as the document library extracted it).
 * Findings are offsets into the NFC text; `norm` maps them back. Ranges separated only by whitespace merge and a replacement may span a newline: DocCloak places bars per line and splits at DOCX paragraph breaks itself (ADR 0004).
 */
export function toReplacements(findings: Pick<Finding, 'start' | 'end' | 'enabled'>[], raw: string, norm?: Normalized): Replacement[] {
  const on = findings.filter((f) => f.enabled);
  const ranges = (norm ? toOriginal(norm, on) : on).sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: { start: number; end: number }[] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && (r.start <= last.end || raw.slice(last.end, r.start).trim() === '')) last.end = Math.max(last.end, r.end);
    else merged.push({ start: r.start, end: r.end });
  }
  return merged.map((r) => ({ ...r, replacement: blocks(raw.slice(r.start, r.end).replace(/\s+/g, ' ')) }));
}
