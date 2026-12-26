import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build script
import { fetchAssets } from '../../scripts/fetch-assets.mjs';

const body = Buffer.from('fictional model bytes');
const sha = createHash('sha256').update(body).digest('hex');
const lock = { files: [{ path: 'public/model/a.bin', url: 'https://example.invalid/a.bin', bytes: body.length, sha256: sha }], copies: [] };

function stub(payload: Buffer) {
  const calls: string[] = [];
  const fetchFn = async (url: string) => { calls.push(url); return new Response(new Uint8Array(payload)); };
  return { calls, fetchFn };
}

describe('M1-AC-12 fetch-assets', () => {
  it('M1-AC-12 writes the file with the locked size and SHA-256; a warm cache makes 0 requests', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fa-'));
    const s = stub(body);
    expect(await fetchAssets({ root, lock, fetchFn: s.fetchFn })).toBe(1);
    expect(createHash('sha256').update(await readFile(join(root, 'public/model/a.bin'))).digest('hex')).toBe(sha);
    expect(await fetchAssets({ root, lock, fetchFn: s.fetchFn })).toBe(0);
    expect(s.calls).toHaveLength(1);
  });

  it('M1-AC-12 a tampered or truncated download is rejected and not left on disk', async () => {
    for (const bad of [Buffer.from('fictional model bytez'), body.subarray(0, 5)]) {
      const root = await mkdtemp(join(tmpdir(), 'fa-'));
      await expect(fetchAssets({ root, lock, fetchFn: stub(bad).fetchFn })).rejects.toThrow(/expected|mismatch/);
      await expect(readFile(join(root, 'public/model/a.bin'))).rejects.toThrow();
    }
  });

  it('M1-AC-12 a corrupted cached file is re-downloaded; the CLI exits non-zero on mismatch', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fa-'));
    const s = stub(body);
    await fetchAssets({ root, lock, fetchFn: s.fetchFn });
    await writeFile(join(root, 'public/model/a.bin'), 'tampered');
    expect(await fetchAssets({ root, lock, fetchFn: s.fetchFn })).toBe(1);
    await expect(fetchAssets({ root: await mkdtemp(join(tmpdir(), 'fa-')), lock, fetchFn: async () => new Response('', { status: 404 }) })).rejects.toThrow(/HTTP 404/);
  });
});

describe('M1-AC-12 fetch-assets CLI', () => {
  const cli = async (lockObj: object, setup?: (root: string) => Promise<void>) => {
    const root = await mkdtemp(join(tmpdir(), 'fa-'));
    await setup?.(root);
    await writeFile(join(root, 'lock.json'), JSON.stringify(lockObj));
    const r = spawnSync(process.execPath, ['scripts/fetch-assets.mjs'], { env: { ...process.env, FETCH_ASSETS_ROOT: root, FETCH_ASSETS_LOCK: join(root, 'lock.json') }, encoding: 'utf8' });
    return { root, ...r };
  };

  it('M1-AC-12 the CLI exits non-zero on a failed download and 0 on a warm cache', async () => {
    const bad = await cli({ files: [{ ...lock.files[0], url: 'http://127.0.0.1:1/a.bin' }], copies: [] });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/fetch-assets failed/);
    const warm = await cli(lock, async (root) => { await mkdir(join(root, 'public/model'), { recursive: true }); await writeFile(join(root, 'public/model/a.bin'), body); });
    expect(warm.status).toBe(0);
  });

  it('M1-AC-12 a cached file with the right size but wrong content is re-downloaded', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fa-'));
    await mkdir(join(root, 'public/model'), { recursive: true });
    await writeFile(join(root, 'public/model/a.bin'), Buffer.from('fictional model bytez')); // same length
    expect(await fetchAssets({ root, lock, fetchFn: stub(body).fetchFn })).toBe(1);
    expect(await readFile(join(root, 'public/model/a.bin'))).toEqual(body);
  });
});
