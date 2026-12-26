import type { Finding, Lang } from '../detect/types';

export type ToWorker = { type: 'init' } | { type: 'detect'; id: number; text: string; lang: Lang };
export type FromWorker =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; info: { modelVersion: string; verified: boolean } }
  | { type: 'result'; id: number; findings: Finding[] }
  | { type: 'error'; id?: number; message: string };
