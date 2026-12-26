import { createWorker, type Worker } from 'tesseract.js';
import type { RecognizeRegion } from '@doccloak/core/pdf';
import type { Lang } from '../detect/types';
import type { OcrAssetPaths } from './assets';

/** `ces+eng` unless the user picked one language, then that one only (M1-AC-37). */
export const ocrLangs = (picked?: Lang): string => (picked === 'cs' ? 'ces' : picked === 'en' ? 'eng' : 'ces+eng');

export interface OcrOptions {
  langs: string;
  assets: Partial<OcrAssetPaths>; // Node tests pass only langPath (a directory); browsers pass all three, same-origin
  concurrency?: number;
  /** Crop `region` out of the page canvas into something tesseract.js reads (browser: an OffscreenCanvas). */
  crop?: (canvas: unknown, region: { x0: number; y0: number; x1: number; y1: number }) => Promise<unknown> | unknown;
}

export const defaultCrop: NonNullable<OcrOptions['crop']> = (canvas, r) => {
  const w = Math.ceil(r.x1 - r.x0);
  const h = Math.ceil(r.y1 - r.y0);
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d')!.drawImage(canvas as CanvasImageSource, r.x0, r.y0, w, h, 0, 0, w, h);
  return c;
};

/** Host OCR for DocCloak's `recognizeText`: lazy worker pool (nothing is created for PDFs with a text layer), tesseract data self-hosted. */
export function createOcr(o: OcrOptions): { recognizeText: RecognizeRegion; terminate: () => Promise<void> } {
  const max = Math.max(1, o.concurrency ?? 1);
  const all: Promise<Worker>[] = [];
  const idle: Worker[] = [];
  const waiting: (() => void)[] = [];
  const take = async (): Promise<Worker> => {
    for (;;) {
      const w = idle.pop();
      if (w) return w;
      if (all.length < max) {
        const p = createWorker(o.langs, 1, { ...o.assets, ...(o.assets.workerPath ? { workerBlobURL: false } : {}), cacheMethod: 'none', gzip: false });
        all.push(p);
        try { return await p; } catch (e) { all.splice(all.indexOf(p), 1); throw e; }
      }
      await new Promise<void>((r) => waiting.push(r));
    }
  };
  const recognizeText: RecognizeRegion = async (canvas, region) => {
    const w = await take();
    try {
      const img = await (o.crop ?? defaultCrop)(canvas, region);
      const { data } = await w.recognize(img as never, {}, { blocks: true });
      return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({
        baseline: l.baseline,
        words: l.words.map((wd) => ({ text: wd.text, bbox: wd.bbox, confidence: wd.confidence, symbols: wd.symbols.map((s) => ({ text: s.text, bbox: s.bbox })) })),
      }))));
    } finally {
      idle.push(w);
      waiting.shift()?.();
    }
  };
  const terminate = async (): Promise<void> => {
    await Promise.all(all.splice(0).map(async (p) => { try { await (await p).terminate(); } catch { /* never started */ } }));
    idle.length = 0;
  };
  return { recognizeText, terminate };
}
