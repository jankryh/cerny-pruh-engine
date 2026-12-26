// Build-time asset fetch (ADR 0002): download pinned files, verify size + SHA-256, copy files from node_modules.
// Never runs in the browser; the app only ever fetches same-origin copies.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function valid(file, entry) {
  try {
    if ((await stat(file)).size !== entry.bytes) return false;
    return sha256(await readFile(file)) === entry.sha256;
  } catch { return false; }
}

/** Ensures every locked file exists with the right size/hash. Returns the number of downloads. Throws on mismatch. */
export async function fetchAssets({ root, lock, fetchFn = fetch, log = () => {} }) {
  let downloads = 0;
  for (const entry of lock.files) {
    const file = join(root, entry.path);
    if (await valid(file, entry)) { log(`ok (cached) ${entry.path}`); continue; }
    log(`download ${entry.path}`);
    const res = await fetchFn(entry.url);
    if (!res.ok) throw new Error(`${entry.url}: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    downloads++;
    if (buf.length !== entry.bytes) throw new Error(`${entry.path}: expected ${entry.bytes} bytes, got ${buf.length}`);
    if (sha256(buf) !== entry.sha256) throw new Error(`${entry.path}: SHA-256 mismatch`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.part`, buf);
    await rename(`${file}.part`, file);
  }
  return downloads;
}

export async function copyAssets({ root, lock }) {
  for (const c of lock.copies) {
    const to = join(root, c.to);
    await mkdir(c.glob ? to : dirname(to), { recursive: true });
    if (!c.glob) { await cp(join(root, c.from), to, { recursive: true }); continue; }
    const [prefix, ext] = [c.glob.split('*')[0], c.glob.match(/\{(.*)\}/)[1].split(',')];
    const re = new RegExp(`^${prefix}.*-lstm\\.(?:${ext.map((e) => e.replace('.', '\\.')).join('|')})$`);
    for (const f of (await readdir(join(root, c.from))).filter((f) => re.test(f))) await cp(join(root, c.from, f), join(to, f));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // FETCH_ASSETS_ROOT / FETCH_ASSETS_LOCK: test hooks to run the CLI against a temp root and lock.
  const root = process.env.FETCH_ASSETS_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '..');
  const lock = JSON.parse(await readFile(process.env.FETCH_ASSETS_LOCK ?? join(root, 'assets.lock.json'), 'utf8'));
  try {
    const n = await fetchAssets({ root, lock, log: console.log });
    await copyAssets({ root, lock });
    console.log(`assets ready (${n} downloaded)`);
  } catch (e) {
    console.error(`fetch-assets failed: ${e.message}`);
    process.exit(1);
  }
}
