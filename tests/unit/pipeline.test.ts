import { describe, expect, it } from 'vitest';
import { detect } from '../../src/detect/pipeline';
import { detectFull, readItems, readText, score } from '../helpers/fixtures';

const run = async (file: string, exp: string, lang: 'cs' | 'en') => {
  const text = readText(file);
  const findings = await detectFull(text, lang);
  return { text, s: score(text, readItems(exp), findings) };
};

describe('detect() with the real model', () => {
  it('M1-AC-07 sample.txt: 26/26 covered, span precision 100 %', async () => {
    const { s } = await run('sample.txt', 'sample.expected.json', 'cs');
    console.log('recall_per_type sample.txt', JSON.stringify(s.byType));
    expect(s.missed).toEqual([]);
    expect(s.found).toBe(26);
    expect(s.fpSpans).toEqual([]);
  });

  it('M1-AC-08 sample-en.txt: ≥ 19/20 covered', async () => {
    const { s } = await run('sample-en.txt', 'sample-en.expected.json', 'en');
    console.log('recall_per_type sample-en.txt', JSON.stringify(s.byType), 'missed', s.missed, 'fp', s.fpSpans);
    expect(s.found).toBeGreaterThanOrEqual(19);
  });

  it('M1-AC-09 control.txt: 14/14 covered, 0 false-positive spans', async () => {
    const { s } = await run('control.txt', 'control.expected.json', 'cs');
    console.log('recall_per_type control.txt', JSON.stringify(s.byType));
    expect(s.missed).toEqual([]);
    expect(s.found).toBe(14);
    expect(s.fpSpans).toEqual([]);
  });

  it('detect() without a model (rules only) still works and "auto" picks the language', async () => {
    const f = await detect(readText('sample.txt'), 'auto', null);
    expect(f.length).toBeGreaterThan(10);
  });
});

describe('values wrapped across a line break keep their tail (B1)', () => {
  it.each([
    ['telefon: +420 604 218\n93', '93'],
    ['bytem Lipová\n12', '12'],
    ['e-mail: jaroslav.kubicek@example.\ncz', 'cz'],
  ])('%j leaves no tail', async (text, tail) => {
    const f = await detectFull(text, 'cs');
    expect(f.some((x) => x.end === text.length), `tail ${tail} covered`).toBe(true);
  });
});

describe('wrapped tails shaped like list markers stay covered (B1b)', () => {
  it.each([
    ['Jaroslav Kubíček, trvale bytem Lipová\n12. Dále jen „kupující“.', '12'],
    ['rodné číslo 760512/123\n4.', '4'],
    ['číslo účtu 19-2000145399/\n800.', '800'],
    ['bytem Lipová\n12.', '12'],
    ['bytem Lipová\n12)', '12'],
    ['telefon: +420 604 218\n\n93', '93'],
  ])('%j leaves no tail', async (text, tail) => {
    const f = await detectFull(text, 'cs');
    const at = text.lastIndexOf(tail);
    expect(f.some((x) => x.start <= at && x.end >= at + tail.length), `tail ${tail} covered`).toBe(true);
  });
});
