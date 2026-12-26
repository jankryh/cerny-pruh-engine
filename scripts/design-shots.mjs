// Screenshots of home, review (sample loaded) and batch (2 files) at 1280 and 390 px into docs/design/.
// Needs `npm run build` and a running `npm run preview -- --port 4173`. Usage: node scripts/design-shots.mjs
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = new URL('../docs/design/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const fx = (n) => new URL(`../tests/fixtures/${n}`, import.meta.url).pathname;
const base = process.env.BASE ?? 'http://localhost:4173';

const browser = await chromium.launch();
for (const [w, h] of [[1280, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'cs-CZ' });
  const p = await ctx.newPage();
  const shot = (n) => p.screenshot({ path: `${out}${n}-${w}.png`, fullPage: true });
  await p.goto(base);
  await p.getByText(/Model je připraven/).waitFor({ timeout: 120_000 });
  await shot('home');
  await p.locator('#sample').click();
  await p.locator('.rows li').first().waitFor({ state: 'attached' });
  await shot('review');
  if (w === 1280) { await p.locator('.stranka').evaluate((e) => e.scrollIntoView({ block: 'end', behavior: 'instant' })); await p.screenshot({ path: `${out}review-scrolled-1280.png` }); await p.evaluate(() => window.scrollTo(0, 0)); }
  await p.goto(base);
  await p.getByText(/Model je připraven/).waitFor({ timeout: 120_000 });
  await p.locator('#file-input').setInputFiles([fx('sample.pdf'), fx('sample.docx')]);
  await p.locator('.files li[data-status=review]').nth(1).waitFor({ timeout: 240_000 });
  await shot('batch');
  await ctx.close();
}
await browser.close();
