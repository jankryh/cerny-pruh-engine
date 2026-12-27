import { readFileSync } from 'node:fs';
import { expect, test, CS, confirmAndDownload, foreign, fx, fileText, leaksIn, modelReady, origin, watch } from './helpers';

const specCsp = /^\s*CSP: `(.+)`/m.exec(readFileSync(new URL('../../SPEC.md', import.meta.url), 'utf8'))![1]!;

test.describe('part C platform', () => {
  test('M1-AC-28 CSP: served header equals the SPEC CSP, <meta robots noindex>, X-Robots-Tag, no violations on load', async ({ app: page, net }) => {
    const res = await page.request.get(origin + '/');
    expect(res.headers()['content-security-policy']).toBe(specCsp);
    expect(res.headers()['x-robots-tag']).toBe('noindex');
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
    await modelReady(page);
    expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
    expect(net.consoleCsp).toEqual([]);
  });

  test('M1-AC-30 Czech ALWAYS by default (even en-GB), English only via the switch, the switch persists, localStorage holds only the language', async ({ browser }) => {
    const en = await browser.newContext({ locale: 'en-GB' });
    const q = await en.newPage();
    await q.goto(origin + '/');
    await expect(q.locator('html')).toHaveAttribute('lang', 'cs');
    await expect(q.locator('h1')).toContainText('Co do AI nepatří, zmizí pod pruhem.');
    expect(await q.evaluate(() => Object.keys(localStorage))).toEqual([]);
    await q.locator('#lang-en').click();
    await expect(q.locator('html')).toHaveAttribute('lang', 'en');
    await expect(q.locator('#pick')).toHaveText('Open document');
    await q.reload();
    await expect(q.locator('#pick')).toHaveText('Open document');
    await q.locator('#lang-cs').click();
    await expect(q.locator('#pick')).toHaveText('Otevřít dokument');
    expect(await q.evaluate(() => Object.keys(localStorage))).toEqual(['lang']);
    await en.close();
  });

  test('header has exactly the tabs Začernit and Návod (no restore tab), the model status is not in the header', async ({ app: page }) => {
    await expect(page.locator('header.web nav a')).toHaveText(['Začernit', 'Návod']);
    await expect(page.locator('header.web nav a[aria-current]')).toHaveText('Začernit');
    await expect(page.locator('header.web #model-status')).toHaveCount(0);
    await expect(page.getByText(/Vrátit údaje/)).toHaveCount(0);
    await page.locator('header.web nav a', { hasText: 'Návod' }).click();
    await expect(page.locator('h1')).toHaveText('Návod');
  });

  test('mobile 390px: no horizontal overflow on home and on review', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(origin + '/');
    await modelReady(p);
    const over = (): Promise<number> => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await over()).toBeLessThanOrEqual(0);
    await p.locator('#sample').click();
    await expect(p.locator('.rows li').first()).toBeAttached();
    expect(await over()).toBeLessThanOrEqual(0);
    const [pv, pn] = await Promise.all([p.locator('#preview').boundingBox(), p.locator('.panel').boundingBox()]);
    expect(pn!.y).toBeGreaterThan(pv!.y + pv!.height - 1); // panel below the preview
    await ctx.close();
  });

  test('M1-AC-34 model loading shows a progress indicator with a percentage', async ({ context, page, net }) => {
    await context.route('**/model/**', async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
    await watch(context, page, net);
    await page.goto('/');
    await expect(page.locator('#model-status progress')).toBeVisible();
    await expect(page.locator('#model-status')).toContainText(/\d+ %/);
    await modelReady(page);
  });

  test('M1-AC-29 + M1-AC-27 + M1-AC-33 offline after one full load: paste, PDF and scan still redact; 0 foreign requests; storage hygiene', async ({ context, page, net }) => {
    await watch(context, page, net);
    await page.goto('/');
    await modelReady(page);
    // wait until the SW has precached the shell + model
    await expect.poll(() => page.evaluate(async () => {
      const pre = (await (await fetch('/precache.json', { cache: 'no-store' })).json()) as { version: string; files: string[] };
      const c = await caches.open('pruh-' + pre.version);
      return (await c.keys()).length >= pre.files.length && !!navigator.serviceWorker.controller;
    }), { timeout: 240_000, intervals: [1000] }).toBe(true);
    const pre = await page.evaluate(async () => ((await (await fetch('/precache.json')).json()) as { files: string[] }).files);
    expect(pre.some((u) => u.endsWith('model_q4e.onnx')), 'precache.json lists the model').toBe(true);
    expect(pre.filter((u) => /^\/(?:tesseract|pdfjs)\//.test(u)), 'OCR and pdf.js are lazy (Q5), not precached').toEqual([]);
    // Q5: OCR and pdf.js are cached on first use, so one scan online makes scans work offline
    await page.locator('#file-input').setInputFiles([fx('sample-scan.pdf')]);
    await expect(page.locator('#preview mark').first()).toBeAttached({ timeout: 240_000 });
    await page.locator('#other').click();
    await context.setOffline(true);
    await page.reload();
    await modelReady(page);
    await page.locator('#paste-toggle').click();
    await page.locator('#paste').fill(readFileSync(fx('sample.txt'), 'utf8'));
    await page.locator('#paste-go').click();
    await expect(page.locator('.rows li').first()).toBeAttached();
    const t = await confirmAndDownload(page);
    expect(leaksIn(CS, t.buf.toString('utf8'))).toEqual([]);

    await page.locator('#file-input').setInputFiles([fx('sample.pdf'), fx('sample-scan.pdf')]);
    await expect(page.locator('.files li[data-status=review]')).toHaveCount(2, { timeout: 240_000 });
    for (const [i, name] of ['sample.pdf', 'sample-scan.pdf'].entries()) {
      await page.locator('.files li').nth(i + 1).locator('button.open').click();
      const d = await confirmAndDownload(page);
      expect(d.name).toBe(name.replace('.pdf', '_zacerneno.pdf'));
      expect(leaksIn(CS, fileText(d.name, d.buf)), name).toEqual([]);
    }
    expect(foreign(net), 'requests outside the test origin').toEqual([]);

    // AC-33
    const st = await page.evaluate(async () => ({
      ls: Object.keys(localStorage),
      idb: (await indexedDB.databases()).map((d) => d.name),
      cache: (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat(),
    }));
    expect(st.ls.filter((k) => k !== 'lang')).toEqual([]); // the language key is written only once the user switches
    expect(st.idb).toEqual([]);
    expect(st.cache.length).toBeGreaterThan(30); // shell + model precached, OCR/pdf.js entries added on first use (Q5)
    expect(st.cache.some((u) => u.includes('/tesseract/')), 'OCR data was runtime-cached by the online scan').toBe(true);
    expect(st.cache.filter((u) => !u.startsWith(origin + '/')), 'cache entries outside the origin / blob:').toEqual([]);
  });

  test('M1-AC-27 network log summary', async ({ app: page, net }) => {
    await modelReady(page);
    await page.locator('#paste-toggle').click();
    await page.locator('#paste').fill('Jan Novák, tel. +420 604 218 937');
    await page.locator('#paste-go').click();
    await expect(page.locator('.rows li').first()).toBeAttached();
    const kinds = new Set(net.urls.map((u) => new URL(u).origin));
    expect([...kinds]).toEqual([origin]);
    console.log(`NETLOG ${net.urls.length} requests, origins: ${[...kinds].join(',')}, foreign: ${foreign(net).length}`);
  });
});


test.describe('takeover of an origin that had another app', () => {
  test('an old SW + cache at scope / is replaced: old cache gone, our SW controls the page', async ({ context, page }) => {
    const oldSw = "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(clients.claim()));self.addEventListener('fetch',e=>e.respondWith(new Response('OLD APP',{headers:{'content-type':'text/html'}})));";
    await context.route('**/sw.js', (r) => r.fulfill({ contentType: 'text/javascript', body: oldSw }));
    await page.goto(origin + '/robots.txt');
    await page.evaluate(async () => { await (await caches.open('old-app-v1')).put('/x', new Response('old')); await navigator.serviceWorker.register('/sw.js', { scope: '/' }); await navigator.serviceWorker.ready; });
    expect(await page.evaluate(() => caches.keys())).toContain('old-app-v1');
    await context.unroute('**/sw.js');
    await page.goto(origin + '/'); // the browser re-checks /sw.js (it is no-cache) and finds our file
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('old-app-v1')), { timeout: 120_000 }).toBe(false);
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration('/'))?.active?.scriptURL ?? ''), { timeout: 60_000 }).toBe(origin + '/sw.js');
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true); // the page was already controlled by the old SW, so it switches to the new one without claim()
    await page.reload();
    await expect(page.locator('h1')).toContainText('Co do AI nepatří');
    expect((await page.evaluate(() => caches.keys())).every((k) => k.startsWith('pruh-'))).toBe(true);
  });
});
