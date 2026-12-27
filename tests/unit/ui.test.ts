import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script
import { checkDist } from '../../scripts/check-dist.mjs';
import type { Finding } from '../../src/detect/types';
import { cs } from '../../src/ui/strings.cs';
import { en } from '../../src/ui/strings.en';
import { docWarning, groupFindings, previewSegments } from '../../src/ui/view-model';

const f = (id: string, start: number, end: number, text: string, enabled = true, labels = ['PERSON']): Finding => ({ id, start, end, text, labels, sources: ['rule'], enabled });

describe('M1-AC-30 strings', () => {
  it('M1-AC-30 strings.cs.ts and strings.en.ts have identical key sets and the same {placeholders}', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cs).sort());
    const ph = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(cs) as (keyof typeof cs)[]) expect(ph(en[k]), k).toEqual(ph(cs[k]));
  });
  it('M1-AC-30 no restore / placeholder-map wording (non-goal)', () => {
    expect(JSON.stringify(cs)).not.toMatch(/Vrátit údaje|mapa zástupn/i);
  });
});

describe('m11 preview mirrors the output', () => {
  const text = 'Jan Novák, tel.\n+420 604 218 937, konec';
  it('m11 a joined range across a line break is ONE bar on one line in documents (like the file), but per finding in plain text', () => {
    const a = f('a', 0, 10, 'Jan Novák,'), b = f('b', 16, 32, '+420 604 218 937');
    const doc = previewSegments(text, [a, b], true).filter((s) => s.kind === 'bar');
    expect(doc.map((s) => s.shown)).toEqual(['Jan Novák, tel.'.slice(0, 10)].concat(['+420 604 218 937']));
    const gap = f('g', 0, 32, text.slice(0, 32)); // whitespace-only gap between two findings
    const one = previewSegments('abc\ndef', [f('x', 0, 3, 'abc'), f('y', 4, 7, 'def')], true).filter((s) => s.kind === 'bar');
    expect(one).toHaveLength(1);
    expect(one[0]!.shown).toBe('abc def'); // single line, no fake per-line bars
    expect(previewSegments('abc\ndef', [f('x', 0, 3, 'abc'), f('y', 4, 7, 'def')], false).filter((s) => s.kind === 'bar')).toHaveLength(2);
    void gap;
  });
  it('m11 segments cover the text exactly once and disabled findings get an outline', () => {
    const segs = previewSegments(text, [f('a', 0, 10, 'Jan Novák,', false)], true);
    expect(segs.map((s) => text.slice(s.start, s.end)).join('')).toBe(text);
    expect(segs[0]!.kind).toBe('off');
  });
  it('one span is counted once: an account that is also a NUMBER is listed only as FINANCIAL; a wider finding swallows the narrower one', () => {
    const g = groupFindings([f('1', 0, 14, '19-7031582607/0100', true, ['ID_NUMBER']), f('2', 0, 14, '19-7031582607/0100', true, ['FINANCIAL']), f('3', 20, 30, 'Jan Novák', true, ['PERSON']), f('4', 20, 23, 'Jan', true, ['PERSON'])]);
    expect(g.map((x) => [x.label, x.rows.map((r) => r.text)])).toEqual([['PERSON', ['Jan Novák']], ['FINANCIAL', ['19-7031582607/0100']]]);
    expect(g[1]!.rows[0]!.ids.sort()).toEqual(['1', '2']); // toggling the row toggles both findings
    expect(g.flatMap((x) => x.rows).reduce((n, r) => n + r.count, 0)).toBe(2);
  });
  it('groups one row per distinct value with an occurrence count, MANUAL last', () => {
    const g = groupFindings([f('1', 0, 3, 'Jan'), f('2', 10, 13, 'Jan'), f('3', 20, 24, 'zahr', true, ['MANUAL']), f('4', 30, 40, 'a@b.cz', true, ['EMAIL'])]);
    expect(g.map((x) => x.label)).toEqual(['PERSON', 'EMAIL', 'MANUAL']);
    expect(g[0]!.rows).toEqual([expect.objectContaining({ text: 'Jan', count: 2, ids: ['1', '2'] })]);
  });
});

describe('M1-AC-35 check:dist', () => {
  const mk = (extra: (d: string) => void) => {
    const dist = mkdtempSync(join(tmpdir(), 'dist-'));
    for (const n of ['index.html', 'sw.js', 'precache.json', '_headers', 'manifest.webmanifest']) writeFileSync(join(dist, n), '{}');
    mkdirSync(join(dist, 'model'), { recursive: true });
    writeFileSync(join(dist, 'model/m.bin'), 'abc');
    extra(dist);
    const lock = { files: [{ path: 'public/model/m.bin', bytes: 3, sha256: createHash('sha256').update('abc').digest('hex') }] };
    return checkDist({ dist, lock }) as Promise<{ problems: string[] }>;
  };
  it('M1-AC-35 pinned CDN defaults pass; one more URL in assets/index-*.js fails', async () => {
    const url = 'https://cdn.jsdelivr.net/npm/x@1/a.js';
    const put = (n: number) => (d: string) => { mkdirSync(join(d, 'assets')); writeFileSync(join(d, 'assets/index-abc123.js'), Array(n).fill(`"${url}"`).join(';')); };
    expect((await mk(put(1))).problems).toEqual([]);
    expect((await mk(put(2))).problems.join()).toMatch(/index-abc123\.js: CDN URL in code \(2 found, 1 allowed/);
  });
  it('M1-AC-35 a clean dist passes', async () => { expect((await mk(() => undefined)).problems).toEqual([]); });
  it('M1-AC-35 a file over 25 MB fails', async () => {
    expect((await mk((d) => writeFileSync(join(d, 'big.bin'), Buffer.alloc(25 * 1024 * 1024 + 1)))).problems.join()).toMatch(/big\.bin.*25 MB/);
  });
  it('M1-AC-35 ort-wasm*, a tampered locked file, a missing locked file and a CDN URL in code fail', async () => {
    expect((await mk((d) => writeFileSync(join(d, 'ort-wasm-x.wasm'), '1'))).problems.join()).toMatch(/ort-wasm/);
    expect((await mk((d) => writeFileSync(join(d, 'model/m.bin'), 'abd'))).problems.join()).toMatch(/differs from assets.lock/);
    expect((await mk((d) => writeFileSync(join(d, 'index.html'), '<script src="https://cdn.jsdelivr.net/x.js">'))).problems.join()).toMatch(/CDN/);
    const dist = mkdtempSync(join(tmpdir(), 'dist-'));
    expect((await checkDist({ dist, lock: { files: [{ path: 'public/model/m.bin', bytes: 3, sha256: 'x' }] } })).problems.join()).toMatch(/model\/m\.bin: missing/);
  });
});

describe('document warnings are shown in the UI language, never as the raw library string', () => {
  it('maps the known shapes and falls back to a generic page line', () => {
    expect(docWarning('page 1: no text layer; DocCloak read the page with its own OCR (292 words), check it before sharing')).toEqual({ key: 'warn.scanPage', page: 1, n: 292 });
    expect(docWarning('page 3: the picture shows text its OCR layer does not have (4 lines, for example a table); DocCloak read it with its own OCR (40 words), check it before sharing')).toEqual({ key: 'warn.imageText', page: 3, n: 4 });
    expect(docWarning('page 2: an image on the page shows text its text layer does not have (2 lines, for example a table or a stamp); it cannot be found or redacted, check it before sharing')).toEqual({ key: 'warn.imageTextUnread', page: 2, n: 2 });
    expect(docWarning('page 5: something new')).toEqual({ key: 'warn.other', page: 5, n: null });
  });
});
