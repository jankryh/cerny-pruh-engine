import type { Finding, Lang } from '../detect/types';
import type { FromWorker, ToWorker } from '../worker/protocol';

export interface DetectClient { ready: Promise<void>; detect(text: string, lang: Lang): Promise<Finding[]> }

/** Promise wrapper around detect.worker.ts; `onProgress` gets the model download progress. */
export function createDetectClient(onProgress: (loaded: number, total: number) => void): DetectClient {
  const worker = new Worker(new URL('../worker/detect.worker.ts', import.meta.url), { type: 'module' });
  const send = (m: ToWorker): void => worker.postMessage(m);
  const pending = new Map<number, { ok: (f: Finding[]) => void; fail: (e: Error) => void }>();
  let nextId = 1;
  let readyOk!: () => void, readyFail!: (e: Error) => void;
  const ready = new Promise<void>((ok, fail) => { readyOk = ok; readyFail = fail; });
  ready.catch(() => undefined); // surfaced by detect() and by the status line
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    if (m.type === 'progress') onProgress(m.loaded, m.total);
    else if (m.type === 'ready') readyOk();
    else if (m.type === 'result') { pending.get(m.id)?.ok(m.findings); pending.delete(m.id); }
    else if (m.id === undefined) readyFail(new Error(m.message));
    else { pending.get(m.id)?.fail(new Error(m.message)); pending.delete(m.id); }
  };
  worker.onerror = (e) => readyFail(new Error(e.message || 'worker error'));
  send({ type: 'init' });
  return {
    ready,
    async detect(text, lang) {
      await ready;
      const id = nextId++;
      return new Promise((ok, fail) => { pending.set(id, { ok, fail }); send({ type: 'detect', id, text, lang }); });
    },
  };
}
