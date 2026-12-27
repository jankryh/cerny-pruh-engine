import { pixelRectToUserRect, userRectToPixelRect, type CanvasFactory, type PdfPreview, type PdfRegion } from '@doccloak/core/pdf';
import { previewAreas } from '../io/pdf-areas';
import { toReplacements } from '../io/replacements';
import { toOriginal } from '../io/nfc';
import type { PdfExtraction } from '@doccloak/core/pdf';
import { h } from './h';
import { t } from './i18n';
import type { Item } from './types';
import { previewSegments } from './view-model';

/** pdf.js draws straight onto a canvas that lives in the page (canvas pixels are not covered by the style CSP). */
export const domCanvas: CanvasFactory = {
  create(w, hh) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = hh;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    return { canvas, context, toPng: async () => new Uint8Array(), getImageData: () => context.getImageData(0, 0, w, hh).data };
  },
};

export interface PageHooks {
  toggle(s: { start: number; kind: string; ids: string[] }): void;
  jump(ids: string[]): void;
  /** a rectangle was drawn on `page` (0-based) */
  drawn(region: PdfRegion): void;
}

interface Shown { canvas: HTMLCanvasElement; transform: number[]; layer: HTMLElement }

/** Rendered pages (lazy) with the output's black areas drawn over them; the same rectangles the writer paints. */
export function createPageView(it: Item, pv: PdfPreview, hooks: PageHooks): { el: HTMLElement; repaint(): void; draw(on: boolean): void; isDrawing(): boolean } {
  const el = h('div', { class: 'strany' });
  const shown = new Map<number, Shown>();
  let drawing = false;

  const geometry = (): { rects: Map<string, PdfRegion[]>; segs: ReturnType<typeof previewSegments>; black: PdfRegion[] } => {
    const doc = it.doc!;
    const ex = doc.extraction as PdfExtraction;
    const segs = previewSegments(it.text, it.findings, true).filter((s) => s.kind !== 'plain');
    const raw = segs.map((s) => ({ ...toOriginal(doc.norm, [s])[0]!, bar: s.kind === 'bar' }));
    const reps = toReplacements(it.findings, doc.raw, doc.norm);
    const { rects, black } = previewAreas(ex, doc.raw, reps, raw, it.manual ?? []);
    return { rects: new Map(segs.map((s, i) => [String(s.start), rects[i]!])), segs, black };
  };

  const box = (cls: string, s: Shown, r: PdfRegion, extra: Record<string, string | number | boolean | undefined | ((e: never) => void)> = {}): HTMLElement => {
    const p = userRectToPixelRect(s.transform, r.rect);
    const b = h('div', { class: `box ${cls}`, ...extra });
    const W = s.canvas.width, H = s.canvas.height;
    Object.assign(b.style, { left: `${(p.x0 / W) * 100}%`, top: `${(p.y0 / H) * 100}%`, width: `${((p.x1 - p.x0) / W) * 100}%`, height: `${((p.y1 - p.y0) / H) * 100}%` });
    return b;
  };

  // shortcut: on text-layer PDFs these bars are glyph boxes, the output paints narrower █ runs; upgrade by sizing the bars from the output's run widths.
  const repaint = (): void => {
    if (!shown.size) return;
    const g = geometry();
    for (const [page, s] of shown) {
      const kids: HTMLElement[] = [];
      for (const seg of g.segs) {
        const mine = (g.rects.get(String(seg.start)) ?? []).filter((r) => r.page === page);
        mine.forEach((r, i) => kids.push(box(seg.kind === 'off' ? 'off' : 'bar', s, r, {
          'data-ids': seg.ids.join(' '), role: 'button', tabindex: i === 0 ? 0 : -1,
          'aria-label': seg.kind === 'bar' ? t('review.bar', { text: seg.shown }) : seg.shown,
          title: seg.kind === 'off' ? t('review.off') : undefined,
          onclick: () => hooks.toggle(seg),
          onkeydown: (e: KeyboardEvent) => {
            if (e.key === 'Enter') { e.preventDefault(); hooks.jump(seg.ids); }
            if (e.key === ' ') { // repaint replaces the boxes: put focus back on the same one
              e.preventDefault();
              const at = [...s.layer.children].indexOf(e.currentTarget as Element);
              hooks.toggle(seg);
              (s.layer.children[at] as HTMLElement | undefined)?.focus();
            }
          },
        })));
      }
      for (const r of g.black) if (r.page === page) kids.push(box('bar fixed', s, r, { 'aria-hidden': 'true' }));
      for (const [i, r] of (it.manual ?? []).entries()) if (r.page === page) kids.push(box('bar hand', s, r, { 'data-area': i, 'aria-label': t('review.areaMark', { n: page + 1 }) }));
      s.layer.replaceChildren(...kids);
    }
  };

  const showPage = async (index: number, host: HTMLElement): Promise<void> => {
    const r = await pv.render(index, 1.5 * Math.min(2, window.devicePixelRatio || 1), domCanvas);
    const canvas = r.canvas.canvas as HTMLCanvasElement;
    const layer = h('div', { class: 'vrstva' });
    host.replaceChildren(canvas, layer);
    shown.set(index, { canvas, transform: r.transform, layer });
    repaint();
  };

  const attach = (index: number, host: HTMLElement): void => {
    let band: HTMLElement | null = null;
    let from: { x: number; y: number } | null = null;
    const at = (e: PointerEvent): { x: number; y: number } => {
      const b = host.getBoundingClientRect();
      return { x: Math.min(Math.max(e.clientX - b.left, 0), b.width), y: Math.min(Math.max(e.clientY - b.top, 0), b.height) };
    };
    const stop = (): void => { band?.remove(); band = null; from = null; };
    host.addEventListener('pointerdown', (e) => {
      if (!drawing || !shown.has(index) || e.button > 0) return;
      e.preventDefault();
      host.setPointerCapture(e.pointerId);
      from = at(e);
      band = h('div', { class: 'gumka' });
      host.append(band);
    });
    host.addEventListener('pointermove', (e) => {
      if (!from || !band) return;
      const p = at(e);
      Object.assign(band.style, { left: `${Math.min(from.x, p.x)}px`, top: `${Math.min(from.y, p.y)}px`, width: `${Math.abs(p.x - from.x)}px`, height: `${Math.abs(p.y - from.y)}px` });
    });
    host.addEventListener('pointerup', (e) => {
      if (!from) return;
      const a = from, p = at(e), s = shown.get(index)!;
      stop();
      const k = s.canvas.width / host.getBoundingClientRect().width;
      if (Math.abs(p.x - a.x) * k < 6 || Math.abs(p.y - a.y) * k < 6) return; // a click, not an area
      hooks.drawn({ page: index, rect: pixelRectToUserRect(s.transform, { x0: Math.min(a.x, p.x) * k, y0: Math.min(a.y, p.y) * k, x1: Math.max(a.x, p.x) * k, y1: Math.max(a.y, p.y) * k }) });
    });
    host.addEventListener('pointercancel', stop);
    document.addEventListener('keydown', function esc(e) {
      if (!host.isConnected) { document.removeEventListener('keydown', esc); return; }
      if (e.key === 'Escape') { if (from) stop(); else if (drawing) draw(false); }
    });
  };

  const draw = (on: boolean): void => { drawing = on; el.classList.toggle('kresli', on); el.dispatchEvent(new CustomEvent('drawmode', { detail: on })); };

  void (async () => {
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io!.unobserve(e.target); void showPage(Number((e.target as HTMLElement).dataset.page), e.target as HTMLElement).catch(() => e.target.replaceChildren(h('p', { class: 'hint' }, t('review.pagesFail')))); } }), { rootMargin: '600px' }) : null;
    for (let i = 0; i < pv.pageCount; i++) {
      const sz = await pv.pageSize(i);
      const pg = h('div', { class: 'pg', 'data-page': i, role: 'group', 'aria-label': t('review.pageAria', { n: i + 1, total: pv.pageCount }) });
      pg.style.aspectRatio = `${sz.width} / ${sz.height}`;
      el.append(pg);
      attach(i, pg);
      if (io) io.observe(pg); else void showPage(i, pg);
    }
  })();

  return { el, repaint, draw, isDrawing: () => drawing };
}
