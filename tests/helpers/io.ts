import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { JSDOM } from 'jsdom';
import JSZip from 'jszip';
import type { CanvasFactory } from '@doccloak/core/pdf';
import type { IoOptions } from '../../src/io/document';
import { createOcr } from '../../src/io/ocr';
import type { Item } from './fixtures';

const root = new URL('../../', import.meta.url);
const nm = new URL('node_modules/', root).href;

/** Node stand-ins for browser APIs: DOMParser (jsdom, DOCX) and file: fetch (pdf.js cmaps, fonts). Test harness only. */
let ready = false;
export function nodeEnv(): void {
  if (ready) return;
  ready = true;
  const { window } = new JSDOM('');
  Object.assign(globalThis, { DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer });
  (globalThis as Record<string, unknown>).Node ??= window.Node;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: unknown, ...r: unknown[]) => {
    const s = String((u as { url?: string })?.url ?? u);
    return s.startsWith('file:') ? new Response(readFileSync(new URL(s))) : realFetch(u as string, ...(r as []));
  }) as typeof fetch;
}

export const canvasFactory: CanvasFactory = {
  create: (w, h) => {
    const canvas = createCanvas(w, h);
    const context = canvas.getContext('2d');
    return { canvas, context: context as never, toPng: async () => new Uint8Array(await canvas.encode('png')), getImageData: () => context.getImageData(0, 0, w, h).data };
  },
};

export const nodeAssets = {
  pdfjsWorkerUrl: `${nm}pdfjs-dist/legacy/build/pdf.worker.mjs`,
  cMapUrl: `${nm}pdfjs-dist/cmaps/`,
  standardFontDataUrl: `${nm}pdfjs-dist/standard_fonts/`,
  fontsUrl: `${nm}@doccloak/core/fonts/liberation/`,
};

export const fixtureFile = (name: string): File => new File([readFileSync(new URL(`tests/fixtures/${name}`, root))], name);

export function nodeIo(langs = 'ces+eng'): IoOptions & { terminate: () => Promise<void> } {
  nodeEnv();
  const ocr = createOcr({
    langs, assets: { langPath: new URL('public/tesseract/', root).pathname },
    crop: (canvas, r) => {
      const w = Math.ceil(r.x1 - r.x0), h = Math.ceil(r.y1 - r.y0), c = createCanvas(w, h);
      c.getContext('2d').drawImage(canvas as never, r.x0, r.y0, w, h, 0, 0, w, h);
      return c.encode('png');
    },
  });
  return { assets: nodeAssets, canvasFactory, recognizeText: ocr.recognizeText, terminate: ocr.terminate };
}

const squash = (s: string): string => s.replace(/\s+/g, '').normalize('NFC');

/** Expected values still present (whitespace-insensitive, NFC). */
export const leaks = (items: Item[], haystack: string): string[] => items.filter((i) => squash(haystack).includes(squash(i.value))).map((i) => i.value);

export async function pdfLayerText(blob: Blob): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'io-'));
  const p = join(dir, 'o.pdf');
  writeFileSync(p, Buffer.from(await blob.arrayBuffer()));
  return execFileSync('pdftotext', [p, '-']).toString();
}

export async function pdfjsText(blob: Blob): Promise<string> {
  const { openWithOracle } = await import('@doccloak/core/pdf');
  const doc = await openWithOracle(new Uint8Array(await blob.arrayBuffer()), nodeAssets);
  try {
    let t = '';
    for (let i = 0; i < doc.pageCount; i++) t += await doc.pageText(i);
    return t;
  } finally { await doc.close(); }
}

export async function docxXmlText(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  let all = '';
  for (const n of Object.keys(zip.files)) if (/\.(xml|rels)$/.test(n)) all += `${(await zip.file(n)!.async('string')).replace(/<[^>]+>/g, '')}\n`;
  return all;
}

/** Re-OCR every page of a PDF rendered with poppler at 200 dpi (independent of our OCR config). */
export async function reOcr(blob: Blob, ocr: IoOptions): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'reocr-'));
  writeFileSync(join(dir, 'o.pdf'), Buffer.from(await blob.arrayBuffer()));
  execFileSync('pdftoppm', ['-r', '200', '-gray', '-png', join(dir, 'o.pdf'), join(dir, 'p')]);
  let text = '';
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.png')).sort()) {
    const png = readFileSync(join(dir, f));
    const img = await (await import('@napi-rs/canvas')).loadImage(png);
    const c = createCanvas(img.width, img.height);
    c.getContext('2d').drawImage(img, 0, 0);
    const lines = await ocr.recognizeText!(c, { x0: 0, y0: 0, x1: img.width, y1: img.height }, 200);
    text += lines.map((l) => l.words.map((w) => w.text).join(' ')).join('\n') + '\n';
  }
  return text;
}
