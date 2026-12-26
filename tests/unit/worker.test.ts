import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detect } from '../../src/detect/pipeline';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { loadRedactor, readText } from '../helpers/fixtures';

/**
 * Runs the real worker module in-process: a fake DedicatedWorkerGlobalScope whose postMessage feeds a queue.
 * The model is served from public/model through a file-system fetch (no network).
 */
async function startWorker() {
  const out: FromWorker[] = [];
  const waiters: (() => void)[] = [];
  const scope = {
    location: { origin: 'http://local' },
    postMessage: (m: FromWorker) => { out.push(m); waiters.splice(0).forEach((w) => w()); },
    onmessage: null as null | ((e: { data: ToWorker }) => unknown),
  };
  (globalThis as Record<string, unknown>).self = scope;
  const realFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = (async (url: string) => {
    requested.push(String(url));
    return new Response(readFileSync(new URL(`../../public${new URL(String(url)).pathname}`, import.meta.url)));
  }) as typeof fetch;
  await import('../../src/worker/detect.worker');
  const next = async (pred: (m: FromWorker) => boolean): Promise<FromWorker> => {
    for (;;) {
      const m = out.find(pred);
      if (m) return m;
      await new Promise<void>((r) => waiters.push(r));
    }
  };
  return { requested, send: (m: ToWorker) => scope.onmessage!({ data: m }), next, restore: () => { globalThis.fetch = realFetch; } };
}

describe('M1-AC-13 detection worker', () => {
  it('M1-AC-13 init → ready(verified: true); detect → same findings as pipeline.detect', async () => {
    const w = await startWorker();
    w.send({ type: 'init' });
    const ready = await w.next((m) => m.type === 'ready' || m.type === 'error');
    expect(ready).toMatchObject({ type: 'ready', info: { verified: true } });
    const text = readText('sample.txt');
    w.send({ type: 'detect', id: 7, text, lang: 'cs' });
    const res = await w.next((m) => m.type === 'result' || m.type === 'error');
    w.restore();
    expect(w.requested.length).toBeGreaterThan(0);
    for (const u of w.requested) {
      const url = new URL(u, 'http://local');
      expect(url.origin, u).toBe('http://local');
      expect(url.pathname, u).toMatch(/^\/model\//);
    }
    expect(res.type).toBe('result');
    const direct = await detect(text, 'cs', await loadRedactor());
    expect((res as Extract<FromWorker, { type: 'result' }>).findings).toEqual(direct);
    expect((res as { id: number }).id).toBe(7);
  });
});
