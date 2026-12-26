import JSZip from 'jszip';
import type { Finding, Lang } from '../detect/types';
import { readDocument, writeDocument, type IoOptions } from './document';
import { DocError, toDocError, type ErrorKey } from './errors';
import { MAX_FILES } from './gate';

/** `<base>_zacerneno.<ext>` (cs UI) / `<base>_redacted.<ext>` (en UI); duplicates get -2, -3. */
export function outputName(name: string, ui: Lang, taken: Set<string>): string {
  const m = /^(.*)\.([^.]+)$/.exec(name);
  const base = m?.[1] ?? name;
  const ext = m?.[2] ?? '';
  const suffix = ui === 'cs' ? '_zacerneno' : '_redacted';
  let out = `${base}${suffix}.${ext}`;
  for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${base}${suffix}-${n}.${ext}`;
  taken.add(out.toLowerCase());
  return out;
}

export const zipName = (ui: Lang): string => (ui === 'cs' ? 'zacerneno.zip' : 'redacted.zip');

export async function zipResults(files: { name: string; blob: Blob }[]): Promise<Blob> {
  // jszip reads Blobs only where FileReader exists; ArrayBuffer works everywhere
  const data = await Promise.all(files.map((f) => f.blob.arrayBuffer()));
  const zip = new JSZip();
  files.forEach((f, i) => zip.file(f.name, data[i]!, { date: new Date(Date.UTC(2000, 0, 1)) }));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export interface BatchItem { file: string; status: 'done' | 'error'; output?: { name: string; blob: Blob }; errorKey?: ErrorKey; error?: string; warnings: string[] }

/** Sequential queue. `detect` supplies the findings of a document (part C adds the review step in between). */
export async function runBatch(
  files: File[], ui: Lang, detect: (text: string, lang: Lang) => Promise<Finding[]>, o: IoOptions = {},
  onStatus?: (i: number, item: BatchItem | 'running') => void,
): Promise<{ items: BatchItem[]; zip?: Blob; zipName: string }> {
  if (files.length > MAX_FILES) throw new DocError('err.tooManyFiles', String(files.length));
  const taken = new Set<string>();
  const items: BatchItem[] = [];
  for (const [i, f] of files.entries()) {
    onStatus?.(i, 'running');
    let item: BatchItem;
    try {
      const doc = await readDocument(f, o);
      const r = await writeDocument(doc, await detect(doc.text, doc.lang), o);
      item = { file: f.name, status: 'done', output: { name: outputName(f.name, ui, taken), blob: r.blob }, warnings: [...doc.warnings, ...r.warnings] };
    } catch (e) {
      const d = toDocError(e);
      item = { file: f.name, status: 'error', errorKey: d.messageKey, error: d.message, warnings: [] };
    }
    items.push(item);
    onStatus?.(i, item);
  }
  const ok = items.flatMap((x) => (x.output ? [x.output] : []));
  return { items, zip: ok.length ? await zipResults(ok) : undefined, zipName: zipName(ui) };
}
