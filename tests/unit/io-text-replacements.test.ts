import { describe, expect, it } from 'vitest';
import { addManual } from '../../src/detect/merge';
import type { Finding } from '../../src/detect/types';
import { normalizeNfc } from '../../src/io/nfc';
import { toReplacements } from '../../src/io/replacements';
import { redactText } from '../../src/io/text';
import { detectFull, readItems, readText } from '../helpers/fixtures';

const f = (start: number, end: number, enabled = true): Finding => ({ id: 'x', start, end, text: '', labels: [], sources: [], enabled });

describe('M1-AC-14 redactText', () => {
  for (const [txt, lang, exp] of [['sample.txt', 'cs', 'sample.expected.json'], ['sample-en.txt', 'en', 'sample-en.expected.json']] as const) {
    it(`M1-AC-14 ${txt}: no expected string survives, █ appear`, async () => {
      const text = readText(txt);
      const out = redactText(text, await detectFull(text, lang));
      expect(readItems(exp).filter((i) => out.includes(i.value)).map((i) => i.value)).toEqual([]);
      expect(out).toContain('█');
    });
  }

  it('M1-AC-14 one █ per grapheme (NFD é, emoji family) and disabled findings stay verbatim', () => {
    const t = 'A e\u0301 👨‍👩‍👧 B Petr';
    expect(redactText(t, [f(2, 4), f(5, t.indexOf(' B')), f(t.length - 4, t.length, false)])).toBe('A █ █ B Petr');
    expect(redactText('abc def', [f(0, 3, false)])).toBe('abc def');
    expect(redactText('abc def', [f(0, 3), f(2, 5)])).toBe('█████ef'); // overlap: no double output
  });
});

describe('M1-AC-20 replacements', () => {
  it('M1-AC-20 toggled-off findings produce no replacement', () => {
    expect(toReplacements([f(0, 3, false), f(4, 7)], 'abc def')).toEqual([{ start: 4, end: 7, replacement: '███' }]);
  });
  it('M1-AC-20 manual findings (with propagation) are included', () => {
    const text = 'zahrada a zahrada.';
    const out = toReplacements(addManual(text, [], 0, 7), text);
    expect(out.map((r) => [r.start, r.end])).toEqual([[0, 7], [10, 17]]);
  });
  it('M1-AC-20 overlapping inputs give sorted non-overlapping replacements', () => {
    const out = toReplacements([f(5, 9), f(0, 3), f(2, 6)], 'abcdefghij');
    expect(out).toEqual([{ start: 0, end: 9, replacement: '█████████' }]);
    out.forEach((r, i) => i && expect(r.start).toBeGreaterThanOrEqual(out[i - 1]!.end));
  });
  it('M1-AC-20 a replacement may span a newline; whitespace-only gaps join, other gaps do not', () => {
    expect(toReplacements([f(0, 7)], 'abc\ndef')).toEqual([{ start: 0, end: 7, replacement: '███████' }]);
    expect(toReplacements([f(0, 3), f(4, 7)], 'abc\ndef').map((r) => [r.start, r.end])).toEqual([[0, 7]]);
    expect(toReplacements([f(0, 3), f(6, 9)], 'abc x def').map((r) => [r.start, r.end])).toEqual([[0, 3], [6, 9]]);
  });
  it('m9 whitespace-only gaps of any kind (tab, CRLF, NBSP) join', () => {
    for (const gap of ['\t', '\r\n', '\u00a0', ' \n\t ']) {
      const raw = `abc${gap}def`;
      expect(toReplacements([f(0, 3), f(3 + gap.length, 6 + gap.length)], raw).map((r) => [r.start, r.end]), JSON.stringify(gap)).toEqual([[0, raw.length]]);
    }
  });
  it('m10 a nested range does not shrink its container', () => {
    expect(toReplacements([f(0, 10), f(2, 5)], 'abcdefghijkl').map((r) => [r.start, r.end])).toEqual([[0, 10]]);
  });
  it('carry-over 3: NFC offsets map back to the NFD original (whole combining chunk)', () => {
    const raw = 'Jan Nove\u0301 ok'; // NFD "é"
    const norm = normalizeNfc(raw);
    expect(norm.text).toBe('Jan Nové ok');
    const i = norm.text.indexOf('Nové');
    expect(toReplacements([f(i, i + 4)], raw, norm).map((r) => raw.slice(r.start, r.end))).toEqual(['Nove\u0301']);
  });
});
