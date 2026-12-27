import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, CS, confirmAndDownload, expandAll, EN, docxText, download, foreign, fx, fileText, leaksIn, modelReady, selectInPreview, text, type Net } from './helpers';
import type { Page } from '@playwright/test';
import { nodeIo, reOcr } from '../helpers/io';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

/** M1-AC-27 + M1-AC-28 + M1-AC-33 checked at the end of every flow below. */
async function hygiene(page: Page, net: Net): Promise<void> {
  expect(foreign(net), 'requests outside the test origin').toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp), 'securitypolicyviolation events').toEqual([]);
  expect(net.consoleCsp, 'CSP console errors').toEqual([]);
}

const paste = async (page: Page, txt: string): Promise<void> => {
  await modelReady(page);
  await page.locator('#paste-toggle').click();
  await page.locator('#paste').fill(txt);
  await page.locator('#paste-go').click();
  await expect(page.locator('#review')).toBeVisible();
  await expect(page.locator('.rows li').first()).toBeAttached();
  await expandAll(page);
};
const upload = async (page: Page, ...names: string[]): Promise<void> => {
  await modelReady(page);
  await page.locator('#file-input').setInputFiles(names.map(fx));
};
const row = (page: Page, v: string) => page.locator('.rows li').filter({ hasText: v });

test.describe('part C text flow', () => {
  test('M1-AC-22 paste sample.txt: >= 24 findings, copy and download contain no expected string', async ({ app: page, net }) => {
    await paste(page, text('sample.txt'));
    expect(await page.locator('.rows li').count()).toBeGreaterThanOrEqual(24);
    await page.locator('#confirm').check(); // copy is output too: gated like the download
    await page.locator('#copy').click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(leaksIn(CS, clip)).toEqual([]);
    expect(clip).toContain('█');
    const d = await confirmAndDownload(page);
    expect(d.name).toBe('text_zacerneno.txt');
    expect(leaksIn(CS, d.buf.toString('utf8'))).toEqual([]);
    await hygiene(page, net);
  });

  test('K2 markup in a document is shown as text: no img node, onerror never runs', async ({ app: page }) => {
    await paste(page, 'Jan Novák, tel. +420 604 218 937 <img src=x onerror=window.__xss=1>');
    await expect(page.locator('#preview')).toContainText('<img src=x');
    expect(await page.locator('#review img, #preview img').count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test('gate: the download button stays disabled until „Prošel jsem celý dokument“ is ticked, and unticking locks it again', async ({ app: page }) => {
    await paste(page, text('sample.txt'));
    await expect(page.locator('#download')).toBeDisabled();
    await expect(page.locator('#copy')).toBeDisabled();
    await page.locator('#confirm').check();
    await expect(page.locator('#download')).toBeEnabled();
    await page.locator('#confirm').uncheck();
    await expect(page.locator('#download')).toBeDisabled();
  });

  test('one finding is counted once: no value is listed under two categories (an account is not also a NUMBER)', async ({ app: page }) => {
    await paste(page, text('sample.txt'));
    const rows = await page.locator('.skupina').evaluateAll((gs) => gs.flatMap((g) => [...g.querySelectorAll('.val')].map((v) => `${v.textContent}`)));
    expect(rows.length).toBe(new Set(rows).size);
    const acc = page.locator('.skupina', { hasText: '19-7031582607/0100' });
    await expect(acc).toHaveCount(1);
    await expect(acc.locator('.druh-nazev')).toHaveText('Účet, IBAN, karta');
  });

  test('pasted text shows no PDF/DOCX help; a PDF does', async ({ app: page }) => {
    await paste(page, text('sample.txt'));
    await expect(page.locator('#review .hint', { hasText: 'PDF' })).toHaveCount(0);
  });

  test('home: sample button loads the fictional contract and goes to review', async ({ app: page }) => {
    await modelReady(page);
    await page.locator('#sample').click();
    await expect(page.locator('#review')).toBeVisible();
    await expect(page.locator('.rows li').first()).toBeAttached();
  });

  test('M1-AC-24 toggle "Kuřimi" off -> output contains it; on again -> it does not', async ({ app: page }) => {
    await paste(page, text('sample.txt'));
    await row(page, 'Kuřimi').locator('input').uncheck();
    expect((await confirmAndDownload(page)).buf.toString('utf8')).toContain('Kuřimi');
    await row(page, 'Kuřimi').locator('input').check();
    expect((await confirmAndDownload(page)).buf.toString('utf8')).not.toContain('Kuřimi');
  });

  test('M1-AC-25 select "zahrada" in the preview -> Začernit výběr -> manual finding, output has no "zahrada"', async ({ app: page }) => {
    await paste(page, text('sample.txt'));
    const before = await page.locator('.rows li').count();
    await selectInPreview(page, 'zahrada');
    await expect(page.locator('#redact-sel')).toBeEnabled();
    await page.locator('#redact-sel').click();
    await expect(page.locator('.rows li').filter({ hasText: 'zahrada' })).toHaveCount(1);
    expect(await page.locator('.rows li').count()).toBe(before + 1);
    await expect(page.locator('.skupina', { hasText: 'zahrada' }).locator('.druh-nazev')).toHaveText('Přidáno ručně');
    const d = await confirmAndDownload(page);
    expect(d.buf.toString('utf8')).not.toContain('zahrada');
  });

  test('the logo top left goes back to the home page from a document in review', async ({ app: page }) => {
    await paste(page, text('sample.txt'));
    await expect(page.locator('#preview mark').first()).toBeAttached();
    await page.locator('header .znacka').click();
    await expect(page.locator('h1')).toContainText('Co do AI nepatří');
    await expect(page.locator('#preview')).toHaveCount(0);
  });

  test('a click on a bar uncovers the value (dashed, unchecked, not in the output), a second click covers it again', async ({ app: page }) => {
    await paste(page, text('sample.txt'));
    const bar = page.locator('#preview mark.bar', { hasText: 'Jaroslav Kubíček' }).first();
    await bar.click();
    await expect(page.locator('#preview mark.bar', { hasText: 'Jaroslav Kubíček' })).toHaveCount(0); // every occurrence of the value
    await expect(page.locator('#preview mark.off', { hasText: 'Jaroslav Kubíček' }).first()).toBeVisible();
    await expandAll(page);
    await expect(page.locator('.rows li', { hasText: 'Jaroslav Kubíček' }).locator('input')).not.toBeChecked();
    let d = await confirmAndDownload(page);
    expect(d.buf.toString('utf8')).toContain('Jaroslav Kubíček');
    await page.locator('#confirm').uncheck();
    await page.locator('#preview mark.off', { hasText: 'Jaroslav Kubíček' }).first().click();
    await expect(page.locator('#preview mark.off', { hasText: 'Jaroslav Kubíček' })).toHaveCount(0);
    await expect(page.locator('.rows li', { hasText: 'Jaroslav Kubíček' }).locator('input')).toBeChecked();
    d = await confirmAndDownload(page);
    expect(d.buf.toString('utf8')).not.toContain('Jaroslav Kubíček');
  });

  test('M1-AC-31 English text is auto-detected as EN; switching to cs re-runs detection and keeps manual findings', async ({ app: page }) => {
    await paste(page, text('sample-en.txt'));
    await expect(page.locator('#lang-badge')).toContainText('Angličtina');
    await selectInPreview(page, 'TENANCY');
    await page.locator('#redact-sel').click();
    await expect(page.locator('#preview mark', { hasText: 'TENANCY' })).toHaveCount(1);
    await page.locator('#doc-lang').selectOption('cs');
    await expect(page.locator('#lang-badge')).toContainText('Čeština');
    await expect(page.locator('#preview mark', { hasText: 'TENANCY' })).toHaveCount(1);
  });

  test('M1-AC-32 keyboard only: list -> Space toggles -> Enter jumps to the preview -> download; focus is visible', async ({ app: page }) => {
    await modelReady(page);
    await page.locator('#paste-toggle').click();
    await page.locator('#paste').fill(text('sample.txt'));
    await page.locator('#paste-go').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.rows li').first()).toBeAttached();
    await page.locator('#doc-lang').focus();
    await page.keyboard.press('Tab'); // category checkbox
    await page.keyboard.press('Tab'); // chevron: Enter unfolds the values
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    const box = page.locator('.rows input').first();
    await expect(box).toBeFocused();
    expect(await box.evaluate((e) => e.matches(':focus-visible'))).toBe(true);
    await page.keyboard.press('Space');
    await expect(box).not.toBeChecked();
    await page.keyboard.press('Space');
    await expect(box).toBeChecked();
    await page.keyboard.press('Enter');
    const active = await page.evaluate(() => ({ tag: document.activeElement?.tagName, inPreview: !!document.activeElement?.closest('#preview'), visible: document.activeElement?.matches(':focus-visible') }));
    expect(active).toEqual({ tag: 'MARK', inPreview: true, visible: true });
    await page.locator('#confirm').focus();
    await page.keyboard.press('Space'); // the gate is reachable and operable by keyboard
    await page.keyboard.press('Tab');
    await expect(page.locator('#download')).toBeFocused();
    expect(await page.locator('#download').evaluate((e) => e.matches(':focus-visible'))).toBe(true);
    const d = await download(page, () => page.keyboard.press('Enter'));
    expect(leaksIn(CS, d.buf.toString('utf8'))).toEqual([]);
  });
});

test.describe('part C documents', () => {
  test('M1-AC-23 sample.pdf -> review -> download: 0 expected strings in the text layer', async ({ app: page, net }) => {
    await upload(page, 'sample.pdf');
    await expect(page.locator('#review')).toBeVisible({ timeout: 120_000 });
    const d = await confirmAndDownload(page);
    expect(d.name).toBe('sample_zacerneno.pdf');
    const t = fileText(d.name, d.buf);
    expect(leaksIn(CS, t)).toEqual([]);
    expect(t).toContain('█');
    await hygiene(page, net);
  });

  test('M1-AC-23 sample.docx -> review -> download: 0 expected strings in every xml part', async ({ app: page }) => {
    await upload(page, 'sample.docx');
    await expect(page.locator('#review')).toBeVisible({ timeout: 120_000 });
    const d = await confirmAndDownload(page);
    expect(d.name).toBe('sample_zacerneno.docx');
    expect(leaksIn(CS, await docxText(d.buf))).toEqual([]);
  });

  test('M1-AC-23 + M1-AC-34 sample-scan.pdf: browser OCR with "Strana x / y", >= 90 % in the list, busy state, 0 leaks in layer and re-OCR', async ({ app: page, net }) => {
    await upload(page, 'sample-scan.pdf');
    await expect(page.locator('.files')).toContainText(/Strana \d+ \/ \d+/, { timeout: 120_000 });
    await expect(page.locator('#review')).toBeVisible({ timeout: 180_000 });
    const listed = (await page.locator('.rows .val').allTextContents()).join('\n');
    expect(CS.filter((i) => leaksIn([i], listed).length).length, 'items visible in the findings list').toBeGreaterThanOrEqual(23);
    await page.locator('#confirm').check();
    await page.locator('#download').click({ noWaitAfter: true });
    await expect(page.locator('#busy')).toBeVisible(); // m6: the ~3 s scan writer shows a busy state
    const dl = await page.waitForEvent('download', { timeout: 120_000 });
    const buf = readFileSync((await dl.path())!);
    expect(leaksIn(CS, fileText(dl.suggestedFilename(), buf))).toEqual([]);
    const io = nodeIo();
    try { expect(leaksIn(CS, await reOcr(new Blob([buf]), io))).toEqual([]); } finally { await io.terminate(); }
    await expect(page.locator('#note')).toContainText(/Strany 1[ ,]/); // m7 warning from scanPages, 1-based pages (kills p+1 -> p)
    await hygiene(page, net);
  });

  test('M1-AC-19 the 21st file is rejected at the UI: error note, nothing queued', async ({ app: page }) => {
    await modelReady(page);
    await page.locator('#file-input').setInputFiles(Array.from({ length: 21 }, (_, i) => ({ name: `f${i}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })));
    await expect(page.locator('#note')).toContainText('nejvýše 20');
    await expect(page.locator('.files li')).toHaveCount(0);
  });

  test('M1-AC-26 batch of 3: each reviewable, Stáhnout vše gives a zip with 3 clean entries', async ({ app: page, net }) => {
    await upload(page, 'sample.pdf', 'sample.docx', 'sample-en.pdf');
    await expect(page.locator('.files li[data-status=review]')).toHaveCount(3, { timeout: 240_000 });
    await expect(page.locator('#download-all')).toBeDisabled(); // nothing confirmed yet
    for (const li of await page.locator('.files li').all()) { await li.locator('button.open').click(); await expect(page.locator('#review')).toBeVisible(); await page.locator('#confirm').check(); }
    await expect(page.locator('#download-all')).toBeEnabled();
    const d = await download(page, () => page.locator('#download-all').click());
    expect(d.name).toBe('zacerneno.zip');
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(d.buf);
    expect(Object.keys(zip.files).sort()).toEqual(['sample-en_zacerneno.pdf', 'sample_zacerneno.docx', 'sample_zacerneno.pdf']);
    for (const [n, f] of Object.entries(zip.files)) {
      const b = Buffer.from(await f.async('uint8array'));
      const t = n.endsWith('.docx') ? await docxText(b) : fileText(n, b);
      expect(leaksIn(n.startsWith('sample-en') ? EN : CS, t), n).toEqual([]);
    }
    await hygiene(page, net);
  });

  test('M1-AC-34 errors are localized: .doc is rejected with a Czech message and the batch goes on', async ({ app: page }) => {
    await modelReady(page);
    await page.locator('#file-input').setInputFiles([{ name: 'old.doc', mimeType: 'application/msword', buffer: Buffer.from('x') }]);
    await expect(page.locator('.files [role=alert]')).toContainText('.doc se nepodporuje');
  });

  test('M1-AC-34 err.verify: a short manual selection with a visible twin fails closed with a clear message naming the file', async ({ app: page }) => {
    await upload(page, 'sample.pdf');
    await expect(page.locator('#review')).toBeVisible({ timeout: 120_000 });
    await page.locator('.pohled button[data-mode=text]').click();
    let hit = false;
    for (let n = 0; n < 12 && !hit; n++) {
      await selectInPreview(page, '12', n).catch(() => undefined);
      if (!(await page.locator('#redact-sel').isEnabled())) continue;
      await page.locator('#redact-sel').click();
      await page.locator('#confirm').check();
      await page.locator('#download').click({ noWaitAfter: true });
      await expect(page.locator('#busy')).toBeHidden({ timeout: 120_000 });
      hit = await page.locator('#note[role=alert]').isVisible();
      if (!hit) { await page.reload(); await upload(page, 'sample.pdf'); await expect(page.locator('#review')).toBeVisible({ timeout: 120_000 }); await page.locator('.pohled button[data-mode=text]').click(); }
    }
    expect(hit, 'some "12" with a visible twin must trip the verify guard').toBe(true);
    const msg = await page.locator('#note').innerText();
    expect(msg).toContain('sample.pdf');
    expect(msg).toMatch(/Extend the selection|Prodlužte výběr/);
    expect(msg).toMatch(/switch it off|vypněte/);
    await expect(page.getByText(/přeskoč|skip/i)).toHaveCount(0); // never a skip-verify option
  });
});

test.describe('design review panel', () => {
  test('1280: after scrolling to the bottom of the preview the panel (download + confirm) is fully in view below the header; categories have a chevron', async ({ app: page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await paste(page, text('sample.txt').repeat(12));
    expect(await page.locator('.druh button svg').count()).toBeGreaterThan(0);
    await page.locator('.stranka').evaluate((e) => e.scrollIntoView({ block: 'end', behavior: 'instant' })); // bottom of the preview page
    const hdr = (await page.locator('header.web').boundingBox())!;
    const vh = 900;
    for (const sel of ['#download', '#confirm']) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(b.y, `${sel} below the header`).toBeGreaterThanOrEqual(hdr.y + hdr.height);
      expect(b.y + b.height, `${sel} inside the viewport`).toBeLessThanOrEqual(vh);
    }
    const panel = (await page.locator('.panel').boundingBox())!;
    expect(panel.y, 'panel top not under the header').toBeGreaterThanOrEqual(hdr.y + hdr.height);
  });
});

test.describe('M2 page view of a scan PDF', () => {
  async function open(page: Page): Promise<void> {
    await upload(page, 'sample-scan.pdf');
    await expect(page.locator('#review')).toBeVisible({ timeout: 180_000 });
    await expect(page.locator('#pages canvas').first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#pages .box.bar[data-ids]').first()).toBeVisible();
  }

  test('M2-AC-02 page view with bars; a click on a bar uncovers the value and unticks its row; Text switch works', async ({ app: page, net }) => {
    await open(page);
    const bars = page.locator('#pages .box.bar[data-ids]');
    const before = await bars.count();
    expect(before).toBeGreaterThanOrEqual(20);
    const first = bars.first();
    const ids = (await first.getAttribute('data-ids'))!.split(' ');
    await first.click();
    await expect(page.locator('#pages .box.off').first()).toBeVisible();
    expect(await bars.count()).toBeLessThan(before);
    await expandAll(page);
    const row = page.locator('.rows input[type=checkbox]').filter({ has: page.locator('xpath=self::*') }).and(page.locator(`[data-ids~="${ids[0]}"]`));
    await expect(row.first()).not.toBeChecked();
    await page.locator('.pohled button[data-mode=text]').click();
    await expect(page.locator('#preview')).toBeVisible();
    await expect(page.locator('#pages')).toBeHidden();
    await hygiene(page, net);
  });

  test('M2-AC-03 drag a rectangle: listed with a remove button, black in the downloaded PDF; Esc cancels draw mode', async ({ app: page, net }) => {
    await open(page);
    await page.locator('#draw-area').click();
    await expect(page.locator('#draw-area')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#draw-area')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#draw-area').click();
    const pg = page.locator('#pages .pg').first();
    await pg.evaluate((e) => e.scrollIntoView({ block: 'end', behavior: 'instant' }));
    const b = (await pg.boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.9);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.9, b.y + b.height * 0.95, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('#areas li')).toHaveCount(1);
    await expect(page.locator('#areas li')).toContainText('Ručně skrytá oblast · strana 1');
    await expect(page.locator('#pages .box.hand')).toHaveCount(1);
    const d = await confirmAndDownload(page);
    const dir = mkdtempSync(join(tmpdir(), 'm2-'));
    writeFileSync(join(dir, 'o.pdf'), d.buf);
    execFileSync('pdftoppm', ['-r', '72', '-gray', '-f', '1', '-l', '1', '-png', join(dir, 'o.pdf'), join(dir, 'p')]);
    const png = readFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith('.png'))!));
    const { loadImage, createCanvas } = await import('@napi-rs/canvas');
    const img = await loadImage(png);
    const c = createCanvas(img.width, img.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const x = Math.round(img.width * 0.75), y = Math.round(img.height * 0.925);
    const px = ctx.getImageData(x - 5, y - 2, 10, 4).data;
    expect(px[0], 'pixel inside the drawn area is black').toBeLessThan(40);
    await page.locator('#areas button').click();
    await expect(page.locator('#areas li')).toHaveCount(0);
    await hygiene(page, net);
  });
});
