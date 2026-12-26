import { describe, expect, it } from 'vitest';
import { addManual, clipAtBlankLines, propagate, unionSpans } from '../../src/detect/merge';
import type { Span } from '../../src/detect/types';

const sp = (start: number, end: number, label: string, source: Span['source'] = 'rule'): Span => ({ start, end, label, source });

describe('M1-AC-05 merge', () => {
  it('M1-AC-05 overlapping and touching spans become one finding with merged labels/sources', () => {
    const text = 'abcdefghij';
    const f = unionSpans(text, [sp(0, 4, 'A', 'model'), sp(3, 6, 'B'), sp(6, 8, 'C'), sp(9, 10, 'D')]);
    expect(f.map((x) => [x.start, x.end])).toEqual([[0, 8], [9, 10]]);
    expect(f[0]!.labels).toEqual(['A', 'B', 'C']);
    expect(f[0]!.sources.sort()).toEqual(['model', 'rule']);
  });

  it('M1-AC-05 model spans are clipped at blank lines', () => {
    const text = 'CZ87 0800\n\n1. Subject';
    const out = clipAtBlankLines(text, [sp(0, text.length, 'FINANCIAL', 'model')]);
    expect(out.map((s) => text.slice(s.start, s.end))).toEqual(['CZ87 0800', '1. Subject']);
    expect(clipAtBlankLines('a\nb', [sp(0, 3, 'X')]).map((s) => [s.start, s.end])).toEqual([[0, 3]]); // a single newline stays
  });

  it('M1-AC-05 propagation covers every exact occurrence of values ≥ 4 chars, not shorter ones', () => {
    const text = 'Emily Rose Carter signs. Later: Emily Rose Carter, Seller. Tom and Tom.';
    const f = propagate(text, unionSpans(text, [sp(0, 17, 'PERSON', 'model'), sp(text.indexOf('Tom'), text.indexOf('Tom') + 3, 'PERSON', 'model')]));
    expect(f.map((x) => x.text)).toEqual(['Emily Rose Carter', 'Emily Rose Carter', 'Tom']);
    expect(f[1]!.sources).toContain('propagated');
  });

  it('M1-AC-05 a disabled finding is not propagated', () => {
    const text = 'Kuřim here and Kuřim there';
    const f = unionSpans(text, [sp(0, 5, 'ADDRESS')]);
    f[0]!.enabled = false;
    const out = propagate(text, f);
    expect(out).toHaveLength(1);
    expect(out[0]!.enabled).toBe(false);
  });

  it('M1-AC-05 manual addition is propagated', () => {
    const text = 'zahrada a zahrada';
    const out = addManual(text, [], 0, 7);
    expect(out.map((x) => [x.start, x.end])).toEqual([[0, 7], [10, 17]]);
    expect(out[0]!.sources).toContain('manual');
  });
});

describe('findings never include edge whitespace', () => {
  it('trailing space trimmed, whitespace-only span dropped', () => {
    const text = 'syn Tomášem Holubem.';
    const f = unionSpans(text, [sp(4, 12, 'PERSON', 'model'), sp(3, 4, 'X')]);
    expect(f.map((x) => x.text)).toEqual(['Tomášem']);
    expect(f[0]!.end).toBe(11);
  });
});
