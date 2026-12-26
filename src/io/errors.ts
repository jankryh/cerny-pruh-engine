import { isUnsupportedDocumentError } from '@doccloak/core/dom';
import { PdfVerifyError } from '@doccloak/core/pdf';

/** Message keys (strings live in part C's strings.{cs,en}.ts). */
export type ErrorKey =
  | 'err.legacyDoc' | 'err.spreadsheet' | 'err.image' | 'err.unsupportedType' | 'err.typeMismatch'
  | 'err.tooLarge' | 'err.tooManyFiles' | 'err.encrypted' | 'err.unredactable' | 'err.verify'
  | 'err.invalid' | 'err.fastSaved' | 'err.ocr' | 'err.unknown';

export class DocError extends Error {
  constructor(readonly messageKey: ErrorKey, detail?: string) {
    super(detail ? `${messageKey}: ${detail}` : messageKey);
    this.name = 'DocError';
  }
}

/** Map DocCloak refusals and anything else to a DocError; fail closed, never produce output. */
export function toDocError(e: unknown): DocError {
  if (e instanceof DocError) return e;
  if (e instanceof PdfVerifyError) return new DocError('err.verify', e.message);
  if (isUnsupportedDocumentError(e)) {
    const key: Record<string, ErrorKey> = {
      encrypted: 'err.encrypted', 'too-large': 'err.tooLarge', 'unredactable-parts': 'err.unredactable',
      'invalid-package': 'err.invalid', 'fast-saved': 'err.fastSaved', 'unrecognized-namespace': 'err.invalid',
    };
    return new DocError(key[e.code] ?? 'err.unknown', e.message);
  }
  // DocCloak throws a plain Error for a ZIP that is not a Word package
  if (e instanceof Error && /Invalid \.docx file/.test(e.message)) return new DocError('err.invalid', e.message);
  return new DocError('err.unknown', e instanceof Error ? e.message : String(e));
}
