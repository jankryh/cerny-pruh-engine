import { afterAll, describe, expect, it } from 'vitest';
import { assetPaths, assertSameOrigin } from '../../src/io/assets';
import { zipResults, outputName, runBatch } from '../../src/io/batch';
import { gate, MAX_FILE_BYTES } from '../../src/io/gate';
import { fixtureFile, nodeIo } from '../helpers/io';

const f = (name: string, bytes: BlobPart = 'x') => new File([bytes], name);
const key = async (file: File): Promise<string> => gate(file).then(() => 'ok', (e: { messageKey: string }) => e.messageKey);

const io = nodeIo();
afterAll(() => io.terminate());

describe('M1-AC-19 input gate', () => {
  it('M1-AC-19 .doc, .xlsx, .png, a .pdf-named ZIP are rejected with distinct keys before parsing', async () => {
    const keys = [await key(f('a.doc')), await key(f('a.xlsx')), await key(f('a.png')), await key(f('a.pdf', 'PK\x03\x04zip')), await key(f('a.txt'))];
    expect(keys).toEqual(['err.legacyDoc', 'err.spreadsheet', 'err.image', 'err.typeMismatch', 'err.unsupportedType']);
    expect(new Set(keys).size).toBe(5);
  });
  it('M1-AC-19 real PDF and DOCX pass (magic bytes match the extension)', async () => {
    expect(await gate(fixtureFile('sample.pdf'))).toBe('pdf');
    expect(await gate(fixtureFile('sample.docx'))).toBe('docx');
    expect(await key(f('a.docx', '%PDF-1.7'))).toBe('err.typeMismatch');
  });
  it('M1-AC-19 the 21st file is rejected before any file is read', async () => {
    const files = Array.from({ length: 21 }, (_, i) => f(`f${i}.pdf`));
    await expect(runBatch(files, 'cs', async () => [])).rejects.toMatchObject({ messageKey: 'err.tooManyFiles' });
    // exactly 20 are accepted into the queue (all fail the magic check here, none throws)
    expect((await runBatch(files.slice(0, 20), 'cs', async () => [])).items).toHaveLength(20);
  });
  it('the per-file gate is exactly 25 MB', () => { expect(MAX_FILE_BYTES).toBe(26_214_400); });
  it('per-file limit: 25 MB passes the size check, 25 MB + 1 gives a clear error', async () => {
    const big = { name: 'a.pdf', size: MAX_FILE_BYTES + 1, slice: () => { throw new Error('read'); } } as unknown as File;
    expect(await key(big)).toBe('err.tooLarge');
    const edge = new File([new Uint8Array(MAX_FILE_BYTES)], 'a.pdf');
    expect(await key(edge)).toBe('err.typeMismatch'); // got past the size check
  });
});

describe('carry-over 1+2: same-origin assets', () => {
  it('every OCR / pdf.js / model URL is same-origin and absolute', () => {
    const a = assetPaths('https://pruh.example');
    const urls = [...Object.values(a.pdf), ...Object.values(a.ocr), a.modelUrl];
    expect(urls.length).toBe(8);
    for (const u of urls) expect(new URL(u).origin).toBe('https://pruh.example');
    expect(a.modelUrl).toBe('https://pruh.example/model/');
  });
  it('fails if any URL leaves the origin (CDN defaults of tesseract.js and pii)', () => {
    expect(() => assertSameOrigin(['https://cdn.jsdelivr.net/npm/tesseract.js@v7.0.0/dist/worker.min.js'], 'https://pruh.example')).toThrow(/same-origin/);
    expect(() => assertSameOrigin(['https://huggingface.co/newmean-ai/pii-large/'], 'https://pruh.example')).toThrow();
    expect(() => assetPaths('https://pruh.example', 'https://evil.example/')).toThrow();
  });
});

describe('M1-AC-21 names and zip', () => {
  it('names follow the UI language, duplicates get -2, -3', () => {
    const taken = new Set<string>();
    expect(['a.pdf', 'a.pdf', 'a.pdf', 'b.docx'].map((n) => outputName(n, 'cs', taken))).toEqual(['a_zacerneno.pdf', 'a_zacerneno-2.pdf', 'a_zacerneno-3.pdf', 'b_zacerneno.docx']);
    expect(outputName('x.pdf', 'en', new Set())).toBe('x_redacted.pdf');
  });
  it('names differing only by case stay distinct (case-insensitive FS)', () => {
    const taken = new Set<string>();
    expect(['a.pdf', 'A.pdf'].map((n) => outputName(n, 'cs', taken))).toEqual(['a_zacerneno.pdf', 'A_zacerneno-2.pdf']);
  });
  it('batch: a.pdf + A.pdf give two distinct zip entries, in input order', async () => {
    const JSZip = (await import('jszip')).default;
    const src = fixtureFile('sample.pdf');
    const files = ['z.pdf', 'a.pdf', 'A.pdf'].map((n) => new File([src], n));
    const r = await runBatch(files, 'cs', async () => [], io);
    const z = await JSZip.loadAsync(await r.zip!.arrayBuffer());
    expect(Object.keys(z.files)).toEqual(['z_zacerneno.pdf', 'a_zacerneno.pdf', 'A_zacerneno-2.pdf']);
  }, 120_000);
  it('zipResults keeps exactly the given entries', async () => {
    const JSZip = (await import('jszip')).default;
    const z = await JSZip.loadAsync(await (await zipResults([{ name: 'a.txt', blob: new Blob(['1']) }, { name: 'b.txt', blob: new Blob(['2']) }])).arrayBuffer());
    expect(Object.keys(z.files).sort()).toEqual(['a.txt', 'b.txt']);
  });
});

describe('M1-AC-37 OCR language choice', () => {
  it('M1-AC-37 ces+eng by default, one language only when picked', async () => {
    const { ocrLangs } = await import('../../src/io/ocr');
    expect([ocrLangs(), ocrLangs('cs'), ocrLangs('en')]).toEqual(['ces+eng', 'ces', 'eng']);
  });
});
