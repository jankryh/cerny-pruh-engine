import { describe, expect, it } from 'vitest';
import { clipAtBlankLines, propagate, unionSpans } from '../../src/detect/merge';

const run = (t: string, end: number) => propagate(t, unionSpans(t, [{ start: 0, end, label: 'PERSON', source: 'model' }])).map((f) => f.text);

describe('M1-AC-05 propagation is whole-word only', () => {
  it('M1-AC-05 does not hit substrings of other words, does hit punctuation-delimited repeats', () => {
    // "Petra" is the genitive of the name and is covered since the declension audit; a longer word (Petrohradské) is not
    expect(run('Petr Novák bydlí v Petrohradské ulici, Petra zná.', 4)).toEqual(['Petr', 'Petra']);
    expect(run('Brno a Brnoměsto', 4)).toEqual(['Brno']);
    expect(run('Brno a (Brno), Brno.', 4)).toEqual(['Brno', 'Brno', 'Brno']);
    expect(run('Brno a 1Brno', 4)).toEqual(['Brno']);
  });

  it('B7 combining marks and non-ASCII letters count as word chars (NFD and NFC)', () => {
    const nfd = (t: string) => t.normalize('NFD');
    expect(run(nfd('Petr a Petře, Petrů, Petrův.'), 4)).toEqual(['Petr']); // right side, NFD
    expect(run(nfd('Petr a ŠPetr, Petr.'), 4)).toEqual(['Petr', 'Petr']); // left side, NFD (mark before match)
    expect(run('Petr a Petře, Petrů, ŠPetr.', 4)).toEqual(['Petr']); // NFC neighbours
  });

  it('clips a model span before trailing spaces and a blank line', () => {
    const t = 'Jana Malá   \n\nAdresa';
    expect(clipAtBlankLines(t, [{ start: 0, end: t.length, label: 'PERSON', source: 'model' }]).map((s) => t.slice(s.start, s.end))).toEqual(['Jana Malá', 'Adresa']);
  });

  it('keeps the original finding labels free of PROPAGATED', () => {
    const t = 'Petr a Petr';
    const out = propagate(t, unionSpans(t, [{ start: 0, end: 4, label: 'PERSON', source: 'model' }]));
    expect(out.map((f) => f.labels)).toEqual([['PERSON'], ['PROPAGATED']]);
  });
});

describe('review A carry-over', () => {
  it('propagate label filter: a seed that also propagates into another finding ends with no PROPAGATED label', () => {
    const t = 'Jan Novák podepsal. Novák souhlasí.';
    const seeds = unionSpans(t, [{ start: 0, end: 9, label: 'PERSON', source: 'model' }, { start: 20, end: 25, label: 'PERSON', source: 'model' }]);
    const out = propagate(t, seeds);
    expect(out.map((f) => f.text)).toEqual(['Jan Novák', 'Novák']);
    expect(out.flatMap((f) => f.labels)).not.toContain('PROPAGATED');
  });

  it('keeps a clipped remainder after a blank line (over-redaction beats a leak)', () => {
    const t = 'CZ65 0800 0000 1920 0014 5399\n\n1.';
    const sp = (a: number, b: number) => ({ start: a, end: b, label: 'FINANCIAL', source: 'model' as const });
    expect(clipAtBlankLines(t, [sp(0, t.length)]).map((s) => t.slice(s.start, s.end))).toEqual(['CZ65 0800 0000 1920 0014 5399', '1.']);
    expect(clipAtBlankLines('1.', [sp(0, 2)]).length).toBe(1);
    const u = 'Jana Malá\n\nAdresa';
    expect(clipAtBlankLines(u, [sp(0, u.length)]).length).toBe(2);
  });
});

describe('OCR text (no blank lines)', () => {
  it('a model span that ran onto a next line keeps it (no line-break clip)', () => {
    const sp = (t: string) => ({ start: 0, end: t.length, label: 'FINANCIAL', source: 'model' as const });
    const a = 'IBAN CZ87 0800 0000 0048 2910 6702\n1.';
    expect(clipAtBlankLines(a, [sp(a)]).map((s) => a.slice(s.start, s.end))).toEqual([a]);
    const b = 'Jana Malá\nBrno';
    expect(clipAtBlankLines(b, [sp(b)]).map((s) => b.slice(s.start, s.end))).toEqual([b]);
  });
});
