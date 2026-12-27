import JSZip from 'jszip';
import type { Lang } from '../detect/types';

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
