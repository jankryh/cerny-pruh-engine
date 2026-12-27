import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string): string => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

describe('takeover of the pruh.kryhut.dev origin', () => {
  it('_redirects maps every old section to the new app (301)', () => {
    const rules = read('public/_redirects').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
    expect(rules).toEqual([
      ['/anonymizace/*', '/:splat', '301'], ['/vratit-udaje*', '/', '301'], ['/navod*', '/#navod', '301'], ['/jak-to-funguje*', '/', '301'],
      ['/co-anonymizujeme*', '/', '301'], ['/co-rika-zakon*', '/', '301'], ['/podnet*', '/', '301'],
    ]);
  });
  it('_headers: no-cache for the shell and sw.js, immutable hashed assets', () => {
    const h = read('public/_headers');
    for (const p of ['/', '/index.html', '/sw.js', '/manifest.webmanifest']) expect(h, p).toMatch(new RegExp('^' + p.replace('.', '\\.') + '\\n {2}Cache-Control: no-cache$', 'm'));
    expect(h).toMatch(/^\/assets\/\*\n {2}Cache-Control: public, max-age=31536000, immutable$/m);
  });
  it('sw.js: skipWaiting on install, deletes foreign caches then claims', () => {
    const s = read('src/sw.ts');
    expect(s).toContain('sw.skipWaiting()');
    expect(s).toMatch(/caches\.delete\(k\)[\s\S]*clients\.claim\(\)/);
    expect(s).not.toMatch(/k\.startsWith\(PREFIX\) && k !== keep/);
  });
  it('sw.js never stores an HTML response in the runtime cache (stale asset after a deploy)', () => {
    expect(read('src/sw.ts')).toMatch(/res\.ok && !\(res\.headers\.get\('content-type'\) \?\? ''\)\.includes\('text\/html'\)\) \(await caches\.open\(PREFIX \+ 'runtime'\)\)\.put/);
  });
  it('a missing file is a 404, not the SPA index (hash routing only)', () => {
    expect(read('wrangler.jsonc')).toMatch(/"not_found_handling": "none"/);
  });
  it('footer version comes from package.json (__VERSION__), not a literal', () => {
    expect(read('vite.config.ts')).toContain('__VERSION__: JSON.stringify(version)');
    expect(read('src/ui/strings.cs.ts')).toContain("'engine {v}'");
  });
});

describe('hygiene script check-no-url-credentials.sh', () => {
  const script = new URL('../../scripts/check-no-url-credentials.sh', import.meta.url).pathname;
  const run = (setup: (d: string) => void): number => {
    const d = mkdtempSync(join(tmpdir(), 'hyg-'));
    mkdirSync(join(d, 'scripts'));
    copyFileSync(script, join(d, 'scripts/check-no-url-credentials.sh'));
    setup(d);
    execFileSync('git', ['init', '-q'], { cwd: d });
    execFileSync('git', ['add', '-A'], { cwd: d });
    return spawnSync('bash', ['scripts/check-no-url-credentials.sh'], { cwd: d }).status ?? -1;
  };
  it('passes with only its own URL-credential-looking comment in the repo', () => expect(run(() => undefined)).toBe(0));
  it('fails on a planted URL credential in src/', () => expect(run((d) => { mkdirSync(join(d, 'src')); writeFileSync(join(d, 'src/a.ts'), "const u = 'https://bob:" + "hunter2@example.com';\n"); })).toBe(1));
});
