import { h } from './h';
import { t, type StringKey } from './i18n';
import type { Item } from './types';
import { PASTED, SAMPLE } from './types';

const chevron = (): SVGSVGElement => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M5 8l5 5 5-5'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.5');
  s.append(p);
  return s;
};
import { openPdfPreview } from '@doccloak/core/pdf';
import { createPageView } from './pages';
import { docWarning, groupFindings, previewSegments, selectionOffsets } from './view-model';

const docWarnings = (ws: string[]): string[] => ws.map(docWarning).map((d) => t(d.key, { page: d.page ?? '?', n: d.n ?? '' }));

export interface ReviewHooks {
  redetect(lang: 'cs' | 'en'): void;
  /** ranges are offsets into item.text */
  add(ranges: [number, number][]): void;
  download(): void;
  copy(): void;
  other(): void;
  /** the confirm checkbox changed */
  confirmed(): void;
  /** non-empty while an output is being built */
  busy: string;
}

const LABELS = new Set(['PERSON', 'ADDRESS', 'ID_NUMBER', 'FINANCIAL', 'PHONE', 'EMAIL', 'DATE_OF_BIRTH', 'DATE', 'HEALTH', 'SECRET', 'USERNAME', 'MANUAL']);

/** Review screen: preview page (left), sticky findings panel with the download gate (right). Toggling only repaints the preview; adding repaints everything. */
export function renderReview(host: HTMLElement, it: Item, hooks: ReviewHooks): void {
  const join = it.kind !== 'text';
  const expanded = (it.expanded ??= new Set<string>());
  const preview = h('div', { class: 'papir', id: 'preview', tabindex: 0, role: 'region', 'aria-label': t('review.previewAria') });
  const total = h('p', { class: 'hint', role: 'status' });
  const list = h('div', { id: 'findings' });
  let sel: [number, number] | null = null;
  const isPdf = it.kind === 'pdf' && !!it.doc;
  it.mode ??= isPdf ? 'pages' : 'text';
  const hand = (it.manual ??= []);
  const pagesHost = h('div', { class: 'papir', id: 'pages', role: 'region', 'aria-label': t('review.pagesAria') });
  const areaList = h('ul', { class: 'oblasti', id: 'areas' });
  const drawBtn = h('button', { type: 'button', class: 'vedlejsi', id: 'draw-area', 'aria-pressed': 'false', onclick: () => view?.draw(!view.isDrawing()) }, t('review.drawArea'));
  const redactBtn = h('button', { type: 'button', id: 'redact-sel', class: 'vedlejsi', disabled: true, onclick: () => { if (sel) hooks.add([sel]); } }, t('review.redactSel'));

  const focusRowOf = (ids: string[]): void => {
    const box = [...list.querySelectorAll<HTMLInputElement>('.rows input[type=checkbox]')].find((c) => c.dataset.ids!.split(' ').some((i) => ids.includes(i)));
    if (!box) return;
    const rows = box.closest<HTMLElement>('.rows')!;
    if (rows.hidden) rows.parentElement!.querySelector<HTMLButtonElement>('.druh button')!.click();
    box.scrollIntoView({ block: 'nearest' });
    box.focus();
  };
  const jumpTo = (ids: string[]): void => {
    const m = [...preview.querySelectorAll<HTMLElement>('mark')].find((x) => x.dataset.ids!.split(' ').some((i) => ids.includes(i)));
    m?.scrollIntoView({ block: 'center' });
    m?.focus();
  };

  // A click on a bar uncovers its value, a click on a kept value covers it again; the whole value toggles, as its row in the list does.
  const toggleMark = (s: { start: number; kind: string; ids: string[] }): void => {
    if (document.getSelection()?.isCollapsed === false) return; // dragging over a bar selects text, it does not toggle
    const texts = new Set(it.findings.filter((f) => s.ids.includes(f.id)).map((f) => f.text));
    const on = s.kind === 'off';
    for (const f of it.findings) if (texts.has(f.text)) f.enabled = on;
    paintList();
    paint();
    preview.querySelector<HTMLElement>(`mark[data-s="${s.start}"]`)?.focus();
  };

  const paint = (): void => {
    preview.replaceChildren(...previewSegments(it.text, it.findings, join).map((s) => {
      const base = { 'data-s': s.start, 'data-e': s.end };
      if (s.kind === 'plain') return h('span', base, s.shown);
      return h('mark', {
        ...base, class: s.kind === 'off' ? 'off' : 'bar', 'data-ids': s.ids.join(' '), tabindex: 0, role: 'button',
        title: s.kind === 'off' ? t('review.off') : undefined,
        'aria-label': s.kind === 'bar' ? t('review.bar', { text: s.shown }) : s.shown,
        onclick: () => toggleMark(s),
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') { e.preventDefault(); focusRowOf(s.ids); }
          if (e.key === ' ') { e.preventDefault(); toggleMark(s); }
        },
      }, s.shown);
    }));
    view?.repaint();
    total.textContent = t('review.total', { n: groupFindings(it.findings.filter((f) => f.enabled)).reduce((n, g) => n + g.rows.length, 0) });
  };

  const paintAreas = (): void => {
    areaList.replaceChildren(...hand.map((r, i) => h('li', {}, h('span', {}, t('review.area', { n: r.page + 1 })),
      h('button', { type: 'button', class: 'vedlejsi maly', 'aria-label': t('review.areaRemove', { n: r.page + 1 }), onclick: () => { hand.splice(i, 1); paintAreas(); view?.repaint(); } }, t('review.remove')))));
  };

  const paintList = (): void => {
    const groups = groupFindings(it.findings);
    list.replaceChildren(...(groups.length ? groups.map((g) => {
      const name = t((LABELS.has(g.label) ? `label.${g.label}` : 'label.OTHER') as StringKey);
      const open = expanded.has(g.label);
      const boxes: HTMLInputElement[] = [];
      const setIds = (ids: string[], on: boolean): void => { for (const f of it.findings) if (ids.includes(f.id)) f.enabled = on; };
      const all = h('input', {
        type: 'checkbox', 'aria-label': name,
        onchange: (e: Event) => {
          const on = (e.target as HTMLInputElement).checked;
          g.rows.forEach((r, i) => { setIds(r.ids, on); boxes[i]!.checked = on; });
          paint();
        },
      });
      const sync = (): void => {
        const n = boxes.filter((b) => b.checked).length;
        all.checked = n === boxes.length;
        all.indeterminate = n > 0 && n < boxes.length;
      };
      const rows = h('ul', { class: 'rows vyskyty', hidden: !open }, ...g.rows.map((r) => {
        const box = h('input', {
          type: 'checkbox', 'data-ids': r.ids.join(' '),
          onchange: (e: Event) => { setIds(r.ids, (e.target as HTMLInputElement).checked); sync(); paint(); },
          onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); jumpTo(r.ids); } },
        });
        box.checked = r.enabled;
        boxes.push(box);
        return h('li', {}, h('label', {}, box, h('span', { class: 'val' }, r.text), h('span', { class: 'cnt' }, t('review.occ', { n: r.count }))));
      }));
      const toggle = h('button', {
        title: t('review.counts'),
        type: 'button', 'aria-expanded': String(open), 'aria-label': t('review.expand', { label: name }),
        onclick: () => {
          const now = rows.hidden;
          rows.hidden = !now;
          toggle.setAttribute('aria-expanded', String(now));
          if (now) expanded.add(g.label); else expanded.delete(g.label);
        },
      }, h('span', {}, `${g.rows.length} / ${g.rows.reduce((n, r) => n + r.count, 0)}×`), chevron());
      sync();
      return h('div', { class: 'skupina', 'data-label': g.label }, h('div', { class: 'druh' }, h('label', {}, all, h('span', { class: 'druh-nazev' }, name)), toggle), rows);
    }) : [h('p', { class: 'hint' }, t('review.none'))]));
  };

  let view: ReturnType<typeof createPageView> | undefined;
  if (isPdf) {
    void (async () => {
      try {
        it.pv ??= await openPdfPreview(it.doc!.extraction as never);
        view = createPageView(it, it.pv, {
          toggle: (s) => toggleMark(s),
          jump: (ids) => focusRowOf(ids),
          drawn: (region) => { hand.push(region); paintAreas(); view?.repaint(); },
        });
        view.el.addEventListener('drawmode', (e) => drawBtn.setAttribute('aria-pressed', String((e as CustomEvent<boolean>).detail)));
        pagesHost.replaceChildren(view.el);
      } catch { pagesHost.replaceChildren(h('p', { class: 'hint' }, t('review.pagesFail'))); }
    })();
  }
  const setMode = (m: 'pages' | 'text'): void => {
    it.mode = m;
    pagesHost.hidden = m !== 'pages';
    preview.hidden = m !== 'text';
    redactBtn.hidden = m !== 'text';
    drawBtn.hidden = m !== 'pages';
    if (m === 'text') view?.draw(false);
    for (const b of switcher?.querySelectorAll('button') ?? []) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  };
  const switcher = isPdf ? h('div', { class: 'pohled', role: 'group', 'aria-label': t('review.viewAria') },
    ...(['pages', 'text'] as const).map((m) => h('button', { type: 'button', 'data-mode': m, 'aria-pressed': String(it.mode === m), onclick: () => setMode(m) }, t(m === 'pages' ? 'review.viewPages' : 'review.viewText')))) : null;

  const langSel = h('select', { id: 'doc-lang', onchange: (e: Event) => hooks.redetect((e.target as HTMLSelectElement).value as 'cs' | 'en') },
    h('option', { value: 'cs' }, t('lang.cs')), h('option', { value: 'en' }, t('lang.en')));
  langSel.value = it.lang;

  const manual = h('input', { type: 'text', id: 'manual-text', autocomplete: 'off', enterkeyhint: 'done' });
  const manualMsg = h('p', { class: 'hint', role: 'status' });
  const addManual = (): void => {
    const q = manual.value.trim();
    if (!q) return;
    const ranges: [number, number][] = [];
    for (let i = it.text.indexOf(q); i !== -1; i = it.text.indexOf(q, i + q.length)) ranges.push([i, i + q.length]);
    if (!ranges.length) manualMsg.textContent = t('review.manualNone');
    else hooks.add(ranges);
  };

  document.addEventListener('selectionchange', function onSel() {
    if (!host.isConnected || !preview.isConnected) { document.removeEventListener('selectionchange', onSel); return; }
    const s = document.getSelection();
    if (!s || !s.rangeCount) return;
    const r = s.getRangeAt(0);
    if (!preview.contains(r.commonAncestorContainer)) return; // clicking the button must not drop the selection
    sel = r.collapsed ? null : selectionOffsets(preview, r, it.text.length);
    redactBtn.disabled = !sel;
  });

  /* ---------- download gate: nothing is built until the whole document is confirmed ---------- */
  const dl = h('button', { type: 'button', class: 'hlavni', id: 'download', disabled: !it.confirmed || !!hooks.busy, 'aria-describedby': 'proc', onclick: hooks.download }, t('out.download'));
  const cp = it.kind === 'text' ? h('button', { type: 'button', class: 'vedlejsi', id: 'copy', disabled: !it.confirmed, onclick: hooks.copy }, t('out.copy')) : null;
  const proc = h('p', { id: 'proc', hidden: !!it.confirmed }, t('out.hint'));
  const confirm = h('input', {
    type: 'checkbox', id: 'confirm',
    onchange: (e: Event) => {
      it.confirmed = (e.target as HTMLInputElement).checked;
      dl.disabled = !it.confirmed || !!hooks.busy;
      if (cp) cp.disabled = !it.confirmed;
      proc.hidden = it.confirmed;
      hooks.confirmed();
    },
  });
  confirm.checked = !!it.confirmed;

  paint();
  paintList();
  paintAreas();
  setMode(it.mode);
  host.append(
    h('header', { class: 'zahlavi' },
      h('div', {}, h('h1', { id: 'review-title', tabindex: -1 }, t('review.heading')), h('p', { id: 'doc-sub' }, it.name === SAMPLE ? t('review.sample') : it.name === PASTED ? t('kind.text') : `${it.name} · ${t(`kind.${it.kind}` as StringKey)}`)),
      h('button', { type: 'button', class: 'vedlejsi', id: 'other', onclick: hooks.other }, t('review.other'))),
    h('div', { class: 'kontrola' },
      h('section', { 'aria-label': t('review.heading') },
        h('ul', { class: 'legenda' }, h('li', {}, h('i', {}), t('review.legendBar')), h('li', { class: 'l-necha' }, h('i', {}), t('review.legendOff'))),
        h('p', { class: 'navod' }, t('review.selHint')),
        h('div', { class: 'stranka' }, h('h2', { class: 'stranka-nadpis' }, it.name === SAMPLE ? t('card.title') : it.name === PASTED ? t('kind.text') : it.name), switcher, pagesHost, preview),
        h('div', { class: 'pod-papirem' },
          redactBtn, drawBtn,
          h('div', { class: 'pridat' }, h('label', { for: 'manual-text' }, t('review.manualLabel')),
            h('div', {}, manual, h('button', { type: 'button', class: 'vedlejsi', id: 'manual-go', onclick: addManual }, t('review.manualGo'))), manualMsg)),
        join ? h('p', { class: 'hint', id: 'text-help' }, t('review.help')) : null,
        isPdf ? h('p', { class: 'hint', id: 'pages-help' }, t('review.pagesHelp')) : null,
        it.kind === 'pdf' ? h('p', { class: 'hint' }, t('review.metaNote')) : null,
        h('div', { class: 'dolu' }, h('span', {}, t('review.groups')), h('a', { href: '#panel' }, t('review.toPanel')))),
      h('aside', { class: 'panel', id: 'panel', 'aria-label': t('review.groups') },
        h('div', { class: 'obsah' },
          h('div', { class: 'ucel' }, h('label', { for: 'doc-lang' }, t('review.docLang')), langSel, h('p', { id: 'lang-badge' }, t('review.badge', { lang: t(`lang.${it.lang}` as StringKey) }))),
          ...docWarnings(it.doc?.warnings ?? []).map((w) => h('p', { class: 'zprava pozor' }, w)),
          total,
          isPdf ? areaList : null,
          h('div', { class: 'skupina-nadpis' }, h('span', {}, t('review.groups')), h('small', {}, t('review.counts'))),
          list),
        h('div', { class: 'stazeni' },
          h('label', { class: 'potvrzeni' }, confirm, t('review.confirm')),
          dl, cp,
          hooks.busy ? h('p', { role: 'status', id: 'busy' }, hooks.busy) : null,
          proc))),
  );
}
