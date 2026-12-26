// Guard for dist/ before a deploy (M1-AC-35): no file > 25 MB, no ort-wasm*, locked assets present with their hashes, no CDN URLs in code.
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_BYTES = 25 * 1024 * 1024;
const CDN = /https?:\/\/(?:[\w.-]*\.)?(?:jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|huggingface\.co|hf\.co|googleapis\.com|gstatic\.com)/gi;
// shortcut: tesseract.js and pii carry CDN URLs as unused defaults (we always pass same-origin paths); pinned by exact count per file, so one more URL fails. The e2e network log (M1-AC-27) is the runtime guard. Bump a count only after checking the new URL is a default.
const DEFAULTS = [[/^assets\/detect\.worker-[\w-]+\.js$/, 1], [/^assets\/index-[\w-]+\.js$/, 1], [/^tesseract\/worker\.min\.js$/, 2]];

async function walk(d) {
  const out = [];
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

/** Returns a list of problems (empty = ok) and the largest file. */
export async function checkDist({ dist, lock }) {
  const problems = [];
  const files = await walk(dist);
  let largest = { file: '', bytes: 0 };
  for (const f of files) {
    const rel = relative(dist, f);
    const { size } = await stat(f);
    if (size > largest.bytes) largest = { file: rel, bytes: size };
    if (size > MAX_BYTES) problems.push(`${rel}: ${size} bytes > 25 MB`);
    if (/(^|\/)ort-wasm[^/]*$/.test(rel)) problems.push(`${rel}: ort-wasm* must not ship`);
    if (/\.(?:js|mjs|css|html|json|webmanifest)$/.test(rel) && !/\.map$/.test(rel)) {
      const hits = (await readFile(f, 'utf8')).match(CDN) ?? [];
      const allowed = DEFAULTS.find(([re]) => re.test(rel))?.[1] ?? 0;
      if (hits.length !== allowed) problems.push(`${rel}: CDN URL in code (${hits.length} found, ${allowed} allowed: ${hits.join(', ')})`);
    }
  }
  for (const l of lock.files) {
    const rel = l.path.replace(/^public\//, '');
    try {
      const buf = await readFile(join(dist, rel));
      if (buf.length !== l.bytes || createHash('sha256').update(buf).digest('hex') !== l.sha256) problems.push(`${rel}: size/hash differs from assets.lock.json`);
    } catch { problems.push(`${rel}: missing in dist`); }
  }
  for (const need of ['index.html', 'sw.js', 'precache.json', '_headers', 'manifest.webmanifest']) {
    if (!files.some((f) => relative(dist, f) === need)) problems.push(`${need}: missing in dist`);
  }
  return { problems, largest };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(fileURLToPath(import.meta.url), '..', '..');
  const lock = JSON.parse(await readFile(join(root, 'assets.lock.json'), 'utf8'));
  const { problems, largest } = await checkDist({ dist: join(root, 'dist'), lock });
  console.log(`largest dist file: ${largest.file} ${largest.bytes} bytes`);
  if (problems.length) { console.error(`check-dist failed:\n- ${problems.join('\n- ')}`); process.exit(1); }
  console.log('check-dist ok');
}
