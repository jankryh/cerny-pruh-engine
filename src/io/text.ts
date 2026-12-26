import type { Finding } from '../detect/types';

const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** One █ per grapheme of the original (so the bar width follows the text). */
export const blocks = (s: string): string => '█'.repeat(Math.max(1, [...seg.segment(s)].length));

/** Replace every enabled finding of a plain text by █ blocks; disabled findings stay verbatim. */
export function redactText(text: string, findings: Pick<Finding, 'start' | 'end' | 'enabled'>[]): string {
  let out = '';
  let at = 0;
  for (const f of [...findings].filter((x) => x.enabled).sort((a, b) => a.start - b.start)) {
    if (f.end <= at) continue;
    const start = Math.max(f.start, at);
    out += text.slice(at, start) + blocks(text.slice(start, f.end));
    at = f.end;
  }
  return out + text.slice(at);
}
