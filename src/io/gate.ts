import { DocError } from './errors';

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_FILES = 20;
export type Kind = 'pdf' | 'docx';

const starts = (b: Uint8Array, s: string): boolean => [...s].every((c, i) => b[i] === c.charCodeAt(0));

/** Reject before any parsing: by extension first (distinct keys), then size, then magic bytes. */
export async function gate(file: File): Promise<Kind> {
  const ext = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase() ?? '';
  if (ext === 'doc') throw new DocError('err.legacyDoc');
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) throw new DocError('err.spreadsheet');
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff'].includes(ext)) throw new DocError('err.image');
  if (ext !== 'pdf' && ext !== 'docx') throw new DocError('err.unsupportedType');
  if (file.size > MAX_FILE_BYTES) throw new DocError('err.tooLarge', `${file.size} > ${MAX_FILE_BYTES}`);
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const magic: Kind | null = starts(head, '%PDF-') ? 'pdf' : starts(head, 'PK\x03\x04') ? 'docx' : null;
  if (magic !== ext) throw new DocError('err.typeMismatch');
  return ext;
}
