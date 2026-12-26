import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';

export const fx = (name: string): string => new URL(`../fixtures/${name}`, import.meta.url).pathname;
export const text = (name: string): string => readFileSync(fx(name), 'utf8');
export const items = (name: string): { id: number; type: string; value: string }[] => JSON.parse(text(name)).items;
export const CS = items('sample.expected.json');
export const EN = items('sample-en.expected.json');

const squash = (s: string): string => s.replace(/\s+/g, '').normalize('NFC');
export const leaksIn = (its: { value: string }[], hay: string): string[] => its.filter((i) => squash(hay).includes(squash(i.value))).map((i) => i.value);

/** Text of a downloaded file as an attacker would read it: pdftotext (text layer), every xml part of a docx, every entry of a zip. */
export function fileText(name: string, buf: Buffer): string {
  if (name.endsWith('.pdf')) {
    const p = join(mkdtempSync(join(tmpdir(), 'e2e-')), 'o.pdf');
    writeFileSync(p, buf);
    return execFileSync('pdftotext', [p, '-']).toString();
  }
  return buf.toString('utf8');
}
export async function docxText(buf: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  let all = '';
  for (const n of Object.keys(zip.files)) if (/\.(xml|rels)$/.test(n)) all += (await zip.file(n)!.async('string')).replace(/<[^>]+>/g, '') + '\n';
  return all;
}

export interface Net { urls: string[]; cspViolations: string[]; consoleCsp: string[] }

/** Every request of the context (page, workers, SW) + CSP violations, from before the first navigation. */
export const test = base.extend<{ net: Net; app: Page }>({
  net: async ({}, use) => { await use({ urls: [], cspViolations: [], consoleCsp: [] }); }, // eslint-disable-line no-empty-pattern
  app: async ({ context, page, net }, use) => {
    await watch(context, page, net);
    await page.goto('/');
    await use(page);
  },
});

export async function watch(context: BrowserContext, page: Page, net: Net): Promise<void> {
  context.on('request', (r) => net.urls.push(r.url()));
  page.on('console', (m) => { if (/Content Security Policy|violates the following/i.test(m.text())) net.consoleCsp.push(m.text()); });
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
}

export const origin = 'http://localhost:4173';
export const foreign = (net: Net): string[] => net.urls.filter((u) => !u.startsWith(origin + '/') && !u.startsWith('blob:') && !u.startsWith('data:'));

export async function modelReady(page: Page): Promise<void> {
  await expect(page.locator('#model-status')).toContainText(/připraven|ready/i, { timeout: 120_000 });
}

export async function download(page: Page, click: () => Promise<void>): Promise<{ name: string; buf: Buffer }> {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), click()]);
  const p = await dl.path();
  return { name: dl.suggestedFilename(), buf: readFileSync(p) };
}

export { expect };

/** Select the n-th occurrence of `needle` in plain (not redacted) preview text, like a user dragging over it. */
export async function selectInPreview(page: Page, needle: string, nth = 0): Promise<void> {
  await page.evaluate(([n, k]) => {
    let seen = 0;
    for (const span of document.querySelectorAll<HTMLElement>('#preview > span')) {
      const node = span.firstChild!;
      let i = node.textContent!.indexOf(n as string);
      while (i !== -1) {
        if (seen++ === k) {
          const r = document.createRange();
          r.setStart(node, i);
          r.setEnd(node, i + (n as string).length);
          const sel = document.getSelection()!;
          sel.removeAllRanges();
          sel.addRange(r);
          return;
        }
        i = node.textContent!.indexOf(n as string, i + 1);
      }
    }
    throw new Error('not found in preview: ' + n);
  }, [needle, nth] as const);
}

/** The findings panel folds each category; open them all so the value rows can be used. */
export async function expandAll(page: Page): Promise<void> {
  const closed = page.locator('.druh button[aria-expanded=false]');
  while (await closed.count()) await closed.first().click(); // the filter re-matches after each click
}

/** The download is gated by the "I went through the whole document" checkbox: tick it, then click. */
export async function confirmAndDownload(page: Page): Promise<{ name: string; buf: Buffer }> {
  await page.locator('#confirm').check();
  return download(page, () => page.locator('#download').click());
}
