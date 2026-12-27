import { applyPdfEdits, type GlyphRun, type PdfExtraction, type PdfRegion, type Rect } from '@doccloak/core/pdf';
import type { Replacement } from './replacements';

export interface Range { start: number; end: number }

/** Box of glyphs `from..to-1` of a run in user space: 0.8 em above and 0.2 em below the baseline, so the lines around are not touched. */
function glyphBox(run: GlyphRun, from: number, to: number): Rect | null {
  const exLen = Math.hypot(run.emX[0], run.emX[1]) || 1;
  const eyLen = Math.hypot(run.emY[0], run.emY[1]) || 1;
  const [ux, uy, vx, vy] = [run.emX[0] / exLen, run.emX[1] / exLen, run.emY[0] / eyLen, run.emY[1] / eyLen];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = from; i < to; i++) {
    const g = run.glyphs[i]!;
    if (!g.unicode.trim()) continue;
    const w = g.advance * (exLen / (run.local.fontSize * run.local.hscale || 1));
    for (const [along, up] of [[0, -0.2], [w, -0.2], [0, 0.8], [w, 0.8]] as const) {
      xs.push(g.x + ux * along + vx * up * g.fontSize);
      ys.push(g.y + uy * along + vy * up * g.fontSize);
    }
  }
  return xs.length ? { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } : null;
}

/** The glyph boxes of a range of the extracted (raw) text, one per run piece; `ocr` is true when a piece lies in an OCR layer. */
export function rangeBoxes(ex: PdfExtraction, r: Range): { regions: PdfRegion[]; ocr: boolean } {
  const regions: PdfRegion[] = [];
  let ocr = false;
  for (const run of ex.runs) {
    if (run.textEnd <= r.start || run.textStart >= r.end || run.space) continue;
    let from = -1;
    let to = -1;
    run.textOffsets.forEach((o, i) => {
      const len = run.glyphs[i]!.unicode.length;
      if (len > 0 && o < r.end && o + len > r.start) { if (from < 0) from = i; to = i + 1; }
    });
    const rect = from < 0 ? null : glyphBox(run, from, to);
    if (!rect) continue;
    if (run.ocr) ocr = true;
    regions.push({ page: run.page, rect });
  }
  return { regions, ocr };
}

/**
 * Values read from a scan's OCR layer are hidden as areas (DocCloak paints them solid black on the ink: a marker bar), every occurrence of the value too;
 * the rest stay replacements for the text writer. Shared by the writer and the page view, so the view shows what the file gets.
 */
export function planAreas(ex: PdfExtraction, raw: string, reps: Replacement[], manual: PdfRegion[]): { keep: Replacement[]; regions: PdfRegion[] } {
  const regions: PdfRegion[] = [...manual];
  const keep = reps.filter((r) => {
    const b = rangeBoxes(ex, r);
    if (!b.ocr) return true;
    regions.push(...b.regions);
    const v = raw.slice(r.start, r.end);
    for (let i = raw.indexOf(v); i !== -1; i = raw.indexOf(v, i + v.length)) if (i !== r.start) regions.push(...rangeBoxes(ex, { start: i, end: i + v.length }).regions);
    return false;
  });
  return { keep, regions };
}

const hit = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** For the page view: per item (a bar or a kept outline) the rectangles to draw, and every other area the file gets black (hand-drawn, other occurrences). */
export function previewAreas(ex: PdfExtraction, raw: string, reps: Replacement[], items: (Range & { bar: boolean })[], manual: PdfRegion[]): { rects: PdfRegion[][]; black: PdfRegion[] } {
  const { regions } = planAreas(ex, raw, reps, manual);
  const covered = regions.length ? applyPdfEdits(ex, { regions }).covered : [];
  const rects = items.map((it) => {
    const own = rangeBoxes(ex, it);
    if (!it.bar || !own.ocr) return own.regions;
    return own.regions.flatMap((reg) => { const c = covered.filter((x) => x.page === reg.page && hit(x.rect, reg.rect)); return c.length ? c : [reg]; });
  });
  const mine = rects.flat();
  return { rects, black: [...manual, ...covered.filter((c) => !mine.some((m) => m.page === c.page && hit(m.rect, c.rect)))] };
}
