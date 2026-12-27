import { addManual } from '../detect/merge';
import type { Lang } from '../detect/types';
import { assetPaths } from '../io/assets';
import { outputName, zipName, zipResults } from '../io/batch';
import { readDocument, writeDocument, type IoOptions } from '../io/document';
import { toDocError } from '../io/errors';
import { MAX_FILES } from '../io/gate';
import { createOcr, ocrLangs } from '../io/ocr';
import { redactText } from '../io/text';
import { createDetectClient } from './detect-client';
import { h } from './h';
import { getLang, initLang, setLang, t, type StringKey } from './i18n';
import { renderReview } from './review';
import { PASTED, SAMPLE, type Item } from './types';

const save = (blob: Blob, name: string): void => {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export function startApp(root: HTMLElement): void {
  initLang();
  const paths = assetPaths(location.origin);
  const items: Item[] = [];
  let nextId = 1;
  let open: Item | null = null;
  let model = { pct: 0, ready: false, error: '' };
  let note: { text: string; kind: 'ok' | 'err' } | null = null;
  let busy = '';

  const ocrWorkers = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  const ocr = createOcr({
    langs: ocrLangs(), concurrency: ocrWorkers,
    assets: { workerPath: paths.ocr.workerPath, corePath: paths.ocr.corePath, langPath: paths.ocr.langPath },
  });
  const io = (onOcr?: (d: number, n: number) => void): IoOptions => ({ assets: paths.pdf, recognizeText: ocr.recognizeText, ocrConcurrency: ocrWorkers, onOcrProgress: onOcr });

  const detector = createDetectClient((loaded, total) => { model.pct = total ? Math.round((loaded / total) * 100) : 0; renderStatus(); });
  detector.ready.then(() => { model = { pct: 100, ready: true, error: '' }; renderStatus(); }, (e: Error) => { model.error = e.message; renderStatus(); });

  const statusEl = h('div', { id: 'model-status', role: 'status', class: 'sirka' });
  const mainEl = h('main', {});
  const picker = h('input', { type: 'file', id: 'file-input', class: 'skryte-hlaseni', multiple: true, accept: '.pdf,.docx', tabindex: -1, 'aria-hidden': 'true', onchange: (e: Event) => { const i = e.target as HTMLInputElement; void addFiles([...i.files ?? []]); i.value = ''; } });
  let view: 'app' | 'guide' = location.hash === '#navod' ? 'guide' : 'app';

  function renderStatus(): void {
    statusEl.replaceChildren(...(model.error
      ? [h('span', { class: 'zprava chyba', role: 'alert' }, t('status.modelError', { msg: model.error }))]
      : model.ready ? [h('span', {}, t('status.modelReady'))]
        : [h('span', {}, t('status.model', { pct: model.pct })), h('progress', { max: 100, value: model.pct, 'aria-label': t('status.model', { pct: model.pct }) })]));
  }

  const go = (v: 'app' | 'guide'): void => { view = v; history.replaceState(null, '', v === 'guide' ? '#navod' : location.pathname); render(); window.scrollTo(0, 0); };
  const tab = (v: 'app' | 'guide', key: StringKey): HTMLElement =>
    h('a', { href: v === 'guide' ? '#navod' : '#', ...(view === v ? { 'aria-current': 'page' } : {}), onclick: (e: Event) => { e.preventDefault(); go(v); rebuild(); } }, t(key));

  function headerEl(): HTMLElement {
    const lang = (l: Lang): HTMLElement => h('button', { type: 'button', id: `lang-${l}`, lang: l, 'aria-pressed': String(getLang() === l), 'aria-label': `${t('lang.ui')}: ${t(`lang.${l}` as StringKey)}`, onclick: () => { setLang(l); rebuild(); } }, l);
    return h('header', { class: 'web' }, h('div', { class: 'sirka' },
      h('a', { class: 'znacka', href: '#', onclick: (e: Event) => { e.preventDefault(); items.length = 0; open = null; note = null; go('app'); rebuild(); } }, h('img', { class: 'znak', src: '/ikona.svg', alt: '' }), 'pruh.kryhut.dev', h('small', {}, t('brand.sub'))),
      h('nav', { 'aria-label': t('nav.aria') }, tab('app', 'nav.redact'), tab('guide', 'nav.guide'), h('div', { class: 'jazyk', role: 'group', 'aria-label': t('lang.ui') }, lang('cs'), lang('en')))));
  }

  function footerEl(): HTMLElement {
    const link = (v: 'app' | 'guide', key: StringKey): HTMLElement => h('a', { href: v === 'guide' ? '#navod' : '#', onclick: (e: Event) => { e.preventDefault(); go(v); rebuild(); } }, t(key));
    return h('footer', {}, h('div', { class: 'sirka' },
      h('div', {}, h('strong', {}, t('app.title')), h('p', {}, t('footer.t1'))),
      h('div', {}, h('strong', {}, t('footer.h2')), h('p', {}, link('app', 'nav.redact')), h('p', {}, link('guide', 'nav.guide'))),
      h('div', {}, h('strong', {}, t('about.title')), h('p', {}, t('about.text')), h('p', {}, t('footer.fiction')), h('p', {}, h('a', { href: 'https://github.com/jankryh/cerny-pruh-engine', rel: 'noopener' }, t('footer.copy')))),
      h('div', { class: 'meta' }, h('span', {}, 'pruh.kryhut.dev'), h('span', {}, t('footer.meta', { v: __VERSION__ })), h('span', {}, t('footer.local')), h('span', {}, t('footer.sent')))));
  }

  function rebuild(): void {
    root.replaceChildren(headerEl(), h('div', { class: 'model-stav' }, statusEl), mainEl, footerEl());
    renderStatus();
    render();
  }

  const setNote = (text: string, kind: 'ok' | 'err' = 'ok'): void => { note = { text, kind }; render(); };
  const errText = (e: unknown, name: string): string => t(toDocError(e).messageKey as StringKey, { name });

  /* ---------- input ---------- */
  async function detectItem(it: Item, lang: Lang | 'auto'): Promise<void> {
    it.progress = { key: 'progress.detecting', vars: { name: it.name } };
    render();
    const l = lang === 'auto' ? it.lang : lang;
    it.findings = await detector.detect(it.text, l);
    it.lang = l;
  }

  async function addText(text: string, name = PASTED): Promise<void> {
    if (!text.trim()) return;
    const { detectLang } = await import('../detect/lang');
    const it: Item = { id: nextId++, name, kind: 'text', status: 'running', text, lang: detectLang(text), findings: [] };
    items.push(it);
    open = null;
    try { await detectItem(it, 'auto'); it.status = 'review'; open = it; } catch (e) { fail(it, 'err.detect', { msg: (e as Error).message }); }
    render();
  }

  function fail(it: Item, key: StringKey, vars: Record<string, string | number> = {}): void {
    it.status = 'error'; it.error = { key, vars }; it.progress = undefined;
  }

  async function addFiles(files: File[]): Promise<void> {
    note = null;
    if (!files.length) return;
    if (items.filter((i) => i.file).length + files.length > MAX_FILES) { setNote(t('err.tooManyFiles'), 'err'); return; }
    const batch = files.map((file): Item => ({ id: nextId++, name: file.name, kind: file.name.toLowerCase().endsWith('.docx') ? 'docx' : 'pdf', status: 'queued', file, text: '', lang: 'cs', findings: [] }));
    items.push(...batch);
    render();
    for (const it of batch) {
      it.status = 'running';
      it.progress = { key: 'progress.reading', vars: { name: it.name } };
      render();
      try {
        const doc = await readDocument(it.file!, io((done, total) => { it.progress = { key: 'progress.ocr', vars: { done, total } }; render(); }));
        it.doc = doc; it.text = doc.text; it.lang = doc.lang; it.kind = doc.kind;
        await detectItem(it, doc.lang);
        it.status = 'review';
        open ??= it;
      } catch (e) {
        const d = toDocError(e);
        fail(it, d.messageKey as StringKey, { name: it.name });
      }
      it.progress = undefined;
      render();
    }
    await ocr.terminate();
  }

  /* ---------- review actions ---------- */
  const redetect = async (it: Item, lang: Lang): Promise<void> => {
    const manual = it.findings.filter((f) => f.enabled && f.sources.includes('manual'));
    try {
      await detectItem(it, lang);
      for (const m of manual) it.findings = addManual(it.text, it.findings, m.start, m.end);
    } catch (e) { setNote(t('err.detect', { msg: (e as Error).message }), 'err'); return; }
    render();
  };

  const addRanges = (it: Item, ranges: [number, number][]): void => {
    for (const [s, e] of ranges) it.findings = addManual(it.text, it.findings, s, e);
    (it.expanded ??= new Set()).add('MANUAL');
    render();
  };

  async function outputOf(it: Item, ui: Lang, taken: Set<string>): Promise<{ name: string; blob: Blob; scanPages: number[] }> {
    if (it.kind === 'text') return { name: outputName(it.name, ui, taken), blob: new Blob([redactText(it.text, it.findings)], { type: 'text/plain;charset=utf-8' }), scanPages: [] };
    const r = await writeDocument(it.doc!, it.findings, io(), it.manual);
    return { name: outputName(it.name, ui, taken), blob: r.blob, scanPages: r.scanPages };
  }

  async function download(it: Item): Promise<void> {
    busy = t('out.busy'); note = null; render();
    try {
      const o = await outputOf(it, getLang(), new Set());
      save(o.blob, o.name);
      note = o.scanPages.length ? { text: t('review.scanWarn', { pages: o.scanPages.map((p) => p + 1).join(', ') }), kind: 'ok' } : null;
    } catch (e) {
      // fail closed: no output, never a skip-verify option
      note = { text: errText(e, it.name), kind: 'err' };
    }
    busy = '';
    render();
  }

  async function downloadAll(): Promise<void> {
    busy = t('out.busy'); note = null; render();
    const taken = new Set<string>();
    const ok: { name: string; blob: Blob }[] = [];
    const bad: string[] = [];
    const msgs: string[] = [];
    for (const it of items.filter((i) => i.status === 'review')) {
      try { const o = await outputOf(it, getLang(), taken); ok.push(o); } catch (e) { bad.push(it.name); msgs.push(errText(e, it.name)); }
    }
    if (ok.length) save(await zipResults(ok), zipName(getLang()));
    note = bad.length ? { text: `${t('out.zipSkipped', { names: bad.join(', ') })} ${msgs.join(' ')}`, kind: 'err' } : null;
    busy = '';
    render();
  }

  async function copy(it: Item): Promise<void> {
    try { await navigator.clipboard.writeText(redactText(it.text, it.findings)); setNote(t('out.copied')); } catch { setNote(t('out.copyFailed'), 'err'); }
  }

  /* ---------- render ---------- */
  const reset = (): void => { items.length = 0; open = null; note = null; render(); window.scrollTo(0, 0); };

  async function loadSample(): Promise<void> {
    try {
      const res = await fetch('/ukazka-smlouva.txt');
      if (!res.ok) throw new Error(String(res.status));
      await addText(await res.text(), SAMPLE);
    } catch { setNote(t('home.sampleFail'), 'err'); }
  }

  const BARS = ['Jan Svoboda', '800101/1234', 'Dlouhá 12, Brno', 'Marie Nováková', '777 123 456', '1A2 3456', '123456789/0100'];
  function sampleCard(): HTMLElement {
    const bar = (v: string): HTMLElement => { const b = h('button', { type: 'button', class: 'pruh', 'aria-pressed': 'true', onclick: () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')) }, v); return b; };
    /* the comma stays glued to its bar: no line may start with it */
    const glue = (b: HTMLElement): HTMLElement => h('span', { class: 'nz' }, b, ',');
    const [n1, rc, adr, n2, tel, rz, acc] = BARS.map(bar) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    const card = h('figure', { class: 'ukazka' },
      h('div', { class: 'slozka' },
        h('span', { class: 'slozka-stitek' }, h('span', {}, t('card.tag')), h('span', { class: 'jen-siroke' }, t('card.date'))),
        h('div', { class: 'list' }, h('h2', {}, t('card.title')),
          h('p', {}, t('card.p1a'), glue(n1), t('card.p1b'), glue(rc), t('card.p1c'), adr),
          h('p', {}, t('card.p2a'), glue(n2), t('card.p2b'), tel),
          h('p', {}, t('card.p3a'), glue(rz), t('card.p3b'), acc, '.'))),
      h('div', { class: 'ukazka-lista' }, h('figcaption', {}, t('card.note')),
        h('button', { type: 'button', class: 'vedlejsi maly', id: 'reveal-all', onclick: () => card.querySelectorAll('.pruh').forEach((b) => b.setAttribute('aria-pressed', 'false')) }, t('card.reveal'))));
    return card;
  }

  function homeView(): HTMLElement[] {
    const ta = h('textarea', { id: 'paste', rows: 6 });
    const pasteBox = h('div', { class: 'vlozit', id: 'paste-box', hidden: true },
      h('label', { for: 'paste' }, t('input.textLabel')), ta,
      h('button', { type: 'button', class: 'vedlejsi', id: 'paste-go', onclick: () => void addText(ta.value) }, t('input.textGo')));
    const drop = h('div', {
      class: 'vhoz', id: 'drop', role: 'group', 'aria-label': t('input.dropAria'),
      ondragover: (e: DragEvent) => { e.preventDefault(); drop.classList.add('nad'); },
      ondragleave: () => drop.classList.remove('nad'),
      ondrop: (e: DragEvent) => { e.preventDefault(); drop.classList.remove('nad'); void addFiles([...e.dataTransfer?.files ?? []]); },
    },
    h('button', { type: 'button', class: 'hlavni', id: 'pick', onclick: () => picker.click() }, t('home.open')),
    h('p', { class: 'vhoz-pomoc' }, t('home.help', { max: MAX_FILES })),
    h('div', { class: 'odkazy' },
      h('button', { type: 'button', class: 'jako-odkaz', id: 'sample', onclick: () => void loadSample() }, t('home.sample')),
      h('button', { type: 'button', class: 'jako-odkaz', id: 'paste-toggle', 'aria-expanded': 'false', onclick: (e: Event) => { pasteBox.hidden = !pasteBox.hidden; (e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!pasteBox.hidden)); if (!pasteBox.hidden) ta.focus(); } }, t('home.paste'))),
    pasteBox);
    const benefit = (n: 1 | 2 | 3): HTMLElement => h('div', {}, h('dt', {}, t(`benefit.${n}.t` as StringKey)), h('dd', {}, t(`benefit.${n}.d` as StringKey)));
    return [
      h('section', { class: 'stul-uvod' }, h('div', { class: 'sirka stul-mrizka' },
        h('div', { class: 'stul-akce' },
          h('p', { class: 'index' }, t('home.eyebrow')),
          h('h1', {}, t('home.h1a'), h('span', { class: 'h-pruh' }, t('home.h1b')), t('home.h1c')),
          h('p', { class: 'stul-perex' }, t('home.lead')),
          drop),
        sampleCard())),
      h('section', { class: 'fakta', 'aria-label': t('app.title') }, h('div', { class: 'sirka' }, h('dl', { class: 'fakta-radek' }, benefit(1), benefit(2), benefit(3)))),
    ];
  }

  /** Confirming a document must not re-render (the checkbox keeps focus): update the batch button and the per-file status in place. */
  function syncConfirm(): void {
    const ready = items.filter((i) => i.status === 'review');
    const ok = ready.length > 0 && ready.every((i) => i.confirmed);
    const all = document.getElementById('download-all') as HTMLButtonElement | null;
    if (all) all.disabled = !!busy || !ok;
    const hint = document.getElementById('all-hint');
    if (hint) hint.hidden = ok;
    document.querySelectorAll<HTMLElement>('#items li').forEach((li, i) => { const it = items[i]; const sm = li.querySelector('small'); if (it?.status === 'review' && sm) sm.textContent = t(it.confirmed ? 'items.confirmed' : 'items.review'); });
  }

  function itemsView(): HTMLElement {
    const ready = items.filter((i) => i.status === 'review');
    const allConfirmed = ready.length > 0 && ready.every((i) => i.confirmed);
    const status = (it: Item): HTMLElement | null =>
      it.status === 'review' ? h('small', {}, t(it.confirmed ? 'items.confirmed' : 'items.review'))
        : it.status === 'queued' ? h('small', {}, t('progress.queued'))
          : it.status === 'running' && it.progress ? h('small', { role: 'status' }, t(it.progress.key, it.progress.vars))
            : it.status === 'error' && it.error ? h('small', { class: 'chyba-text', role: 'alert' }, t(it.error.key, it.error.vars)) : null;
    return h('section', { class: 'sirka', id: 'items', 'aria-label': t('items.title') },
      h('ul', { class: 'soubory files' }, ...items.map((it) => h('li', { 'data-status': it.status, class: it === open ? 'aktivni' : '' },
        h('div', {}, h('strong', { class: 'name' }, it.name), status(it)),
        it.status === 'review' ? h('button', { type: 'button', class: 'vedlejsi maly open', onclick: () => { open = it; render(); } }, t('items.open')) : null))),
      h('div', { class: 'pod-seznamem' },
        h('button', { type: 'button', class: 'vedlejsi', id: 'add-files', onclick: () => picker.click() }, t('items.add')),
        ready.length > 1 ? h('button', { type: 'button', class: 'hlavni', id: 'download-all', disabled: !!busy || !allConfirmed, 'aria-describedby': 'all-hint', onclick: () => void downloadAll() }, t('out.downloadAll')) : null,
        ready.length > 1 && !allConfirmed ? h('p', { class: 'vhoz-pomoc', id: 'all-hint' }, t('out.hintAll')) : null));
  }

  function guideView(): HTMLElement {
    return h('div', { class: 'sirka text' },
      h('h1', {}, t('guide.title')), h('p', { class: 'perex' }, t('guide.lead')),
      h('h2', {}, t('guide.h1')), h('p', {}, t('guide.p1')),
      h('h2', {}, t('guide.h2')), h('ul', {}, h('li', {}, t('guide.l1')), h('li', {}, t('guide.l2')), h('li', {}, t('guide.l3'))),
      h('h2', {}, t('guide.h3')), h('p', {}, t('guide.p3')));
  }

  function render(): void {
    if (view === 'guide') { mainEl.replaceChildren(guideView(), picker); return; }
    const parts: (HTMLElement | null)[] = [];
    const noteEl = note ? h('div', { class: 'sirka' }, h('p', { class: note.kind === 'err' ? 'zprava chyba' : 'zprava dobre', role: note.kind === 'err' ? 'alert' : 'status', id: 'note' }, note.text)) : null;
    if (!items.length) parts.push(...homeView(), noteEl);
    else {
      parts.push(items.length > 1 || items[0]!.status !== 'review' ? itemsView() : null, noteEl);
      if (open) {
        const it = open;
        const review = h('section', { class: 'sirka', id: 'review' });
        renderReview(review, it, { redetect: (l) => void redetect(it, l), add: (r) => addRanges(it, r), download: () => void download(it), copy: () => void copy(it), other: reset, busy, confirmed: syncConfirm });
        parts.push(review);
      }
    }
    mainEl.replaceChildren(...parts.filter((x): x is HTMLElement => !!x), picker);
  }

  root.append(headerEl(), h('div', { class: 'model-stav' }, statusEl), mainEl, footerEl());
  renderStatus();
  render();
}
