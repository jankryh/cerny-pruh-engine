import { afterAll, describe, expect, it } from 'vitest';
import { openPdfPreview, userRectToPixelRect, type PdfExtraction, type PdfRegion } from '@doccloak/core/pdf';
import { readDocument, writeDocument } from '../../src/io/document';
import { rangeBoxes } from '../../src/io/pdf-areas';
import { detectFull, readItems } from '../helpers/fixtures';
import { canvasFactory, fixtureFile, leaks, nodeIo, pdfLayerText, reOcr } from '../helpers/io';

const io = nodeIo();
afterAll(() => io.terminate());

/** Share of black pixels (all channels < 40) of user-space boxes on the rendered pages of a PDF. */
async function blackShare(blob: Blob, boxes: PdfRegion[]): Promise<number[]> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const pv = await openPdfPreview({ bytes, assets: io.assets } as never, { canvasFactory });
  try {
    const pages = new Map<number, Awaited<ReturnType<typeof pv.render>>>();
    return await Promise.all(boxes.map(async (b) => {
      const r = pages.get(b.page) ?? await pv.render(b.page, 2);
      pages.set(b.page, r);
      const px = r.canvas.getImageData();
      const q = userRectToPixelRect(r.transform, b.rect);
      let on = 0, n = 0;
      for (let y = Math.max(0, Math.ceil(q.y0)); y < Math.min(r.heightPx, Math.floor(q.y1)); y++)
        for (let x = Math.max(0, Math.ceil(q.x0)); x < Math.min(r.widthPx, Math.floor(q.x1)); x++) { n++; if (px[(y * r.widthPx + x) * 4]! < 40) on++; }
      return n ? on / n : 0;
    }));
  } finally { await pv.close(); }
}

describe('M2-AC-01 scan pages: solid black bars in the picture (slow)', () => {
  it('every found value box is >= 95 % black, 0 leaks in text layer and re-OCR; a drawn region is black', async () => {
    const doc = await readDocument(fixtureFile('sample-scan.pdf'), io);
    const findings = await detectFull(doc.text, doc.lang);
    const items = readItems('sample.expected.json');
    const ex = doc.extraction as PdfExtraction;
    // boxes of the expected values as the OCR layer places them (only the ones the detector found are redacted)
    const found = items.filter((i) => findings.some((f) => f.enabled && f.text.replace(/\s+/g, '').includes(i.value.replace(/\s+/g, ''))));
    expect(found.length).toBeGreaterThanOrEqual(23);
    const boxes = found.flatMap((i) => { const at = doc.raw.indexOf(i.value); return at < 0 ? [] : rangeBoxes(ex, { start: at, end: at + i.value.length }).regions; });
    expect(boxes.length).toBeGreaterThanOrEqual(20);

    // an area on an empty part of page 1 (bottom right: signature place)
    const drawn: PdfRegion = { page: 0, rect: { x0: 400, y0: 40, x1: 540, y1: 90 } };
    const out = await writeDocument(doc, findings, io, [drawn]);
    const shares = await blackShare(out.blob, boxes);
    const weak = shares.map((s, i) => [s, boxes[i]] as const).filter(([s]) => s < 0.95);
    expect(weak, `boxes below 95 % black: ${JSON.stringify(weak)}`).toEqual([]);
    expect((await blackShare(out.blob, [drawn]))[0]).toBeGreaterThanOrEqual(0.99);

    expect(leaks(items, await pdfLayerText(out.blob))).toEqual([]);
    expect(leaks(items, await reOcr(out.blob, io))).toEqual([]);
    const again = await writeDocument(doc, findings, io); // without the drawn area it stays white
    expect((await blackShare(again.blob, [drawn]))[0]).toBeLessThan(0.05);
  }, 240_000);
});

describe('M2-AC-02 a hand-drawn area over part of a finding keeps the rest redacted', () => {
  it('half a name drawn over on a text-layer PDF: the surname is not in the layer', async () => {
    const doc = await readDocument(fixtureFile('sample.pdf'), io);
    const findings = await detectFull(doc.text, doc.lang);
    const at = doc.raw.indexOf('Jaroslav Kubíček');
    const manual = rangeBoxes(doc.extraction as PdfExtraction, { start: at, end: at + 8 }).regions;
    const out = await writeDocument(doc, findings, io, manual);
    const layer = await pdfLayerText(out.blob);
    expect(layer).not.toContain('Kubíček');
    expect(layer).not.toContain('Jaroslav');
    expect(leaks(readItems('sample.expected.json'), layer)).toEqual([]);
  }, 120_000);
});
