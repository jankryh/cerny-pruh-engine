/// <reference lib="webworker" />
import { createRedactor, type Redactor } from '@newmean-ai/pii';
import { detect } from '../detect/pipeline';
import type { FromWorker, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;
const post = (m: FromWorker): void => self.postMessage(m);
let redactor: Redactor | null = null;
let loading: Promise<Redactor> | null = null;

function load(): Promise<Redactor> {
  // self-hosted model, same origin only (privacy rule: never Hugging Face / CDN)
  loading ??= createRedactor({
    size: 'large',
    modelUrl: new URL('/model/', self.location.origin).href,
    verify: true,
    wholeWords: true,
    onProgress: (p) => post({ type: 'progress', loaded: p.loaded, total: p.total }),
  });
  return loading;
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      redactor = await load();
      post({ type: 'ready', info: { modelVersion: redactor.info.modelVersion, verified: redactor.info.verified } });
    } else {
      redactor ??= await load();
      post({ type: 'result', id: msg.id, findings: await detect(msg.text, msg.lang, redactor) });
    }
  } catch (err) {
    post({ type: 'error', id: msg.type === 'detect' ? msg.id : undefined, message: err instanceof Error ? err.message : String(err) });
  }
};
