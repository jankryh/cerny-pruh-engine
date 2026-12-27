import { readDocx, writeAnonymizedDocxWithReport, type DocxExtraction } from '@doccloak/core/dom';
import { applyPdfEdits, readPdf, writeAnonymizedPdfWithReport, type PdfRegion, type PdfAssetPaths, type PdfExtraction, type PdfWriteOptionsInternal, type CanvasFactory, type RecognizeRegion } from '@doccloak/core/pdf';
import type { Finding, Lang } from '../detect/types';
import { detectLang } from '../detect/lang';
import { DocError, toDocError } from './errors';
import { gate, type Kind } from './gate';
import { normalizeNfc, type Normalized } from './nfc';
import { blocks } from './text';
import { toReplacements } from './replacements';
import { planAreas } from './pdf-areas';

export interface Doc {
  name: string;
  kind: Kind;
  /** NFC text the detector runs on (offsets of findings refer to it). */
  text: string;
  lang: Lang;
  norm: Normalized;
  raw: string;
  extraction: PdfExtraction | DocxExtraction;
  /** Pages OCR could not read etc., shown in review. */
  warnings: string[];
}

export interface IoOptions {
  assets?: PdfAssetPaths;
  recognizeText?: RecognizeRegion;
  ocrConcurrency?: number;
  onOcrProgress?: (done: number, total: number) => void;
  canvasFactory?: CanvasFactory;
  /** Language the user picked; undefined = auto. */
  lang?: Lang;
}

/** Fail closed: any DocCloak refusal or non-empty `unredactable` ends in a DocError and no output. */
export async function readDocument(file: File, o: IoOptions = {}): Promise<Doc> {
  const kind = await gate(file);
  try {
    const extraction = kind === 'pdf'
      ? await readPdf(file, { assets: o.assets, recognizeText: o.recognizeText, ocrConcurrency: o.ocrConcurrency, onOcrProgress: o.onOcrProgress, canvasFactory: o.canvasFactory })
      : await readDocx(file);
    if (extraction.unredactable.length) throw new DocError('err.unredactable', extraction.unredactable.map((u) => u.label).join(', '));
    const raw = extraction.plainText;
    const norm = normalizeNfc(raw);
    return { name: file.name, kind, text: norm.text, lang: o.lang ?? detectLang(norm.text), norm, raw, extraction, warnings: extraction.warnings };
  } catch (e) {
    throw toDocError(e);
  }
}

export async function writeDocument(doc: Doc, findings: Finding[], o: IoOptions = {}, manual: PdfRegion[] = []): Promise<{ blob: Blob; warnings: string[]; scanPages: number[] }> {
  let reps = toReplacements(findings, doc.raw, doc.norm);
  try {
    if (doc.kind === 'docx') {
      const r = await writeAnonymizedDocxWithReport(doc.extraction as DocxExtraction, reps, [], {});
      return { blob: r.blob, warnings: r.warnings, scanPages: [] };
    }
    // A value read from a scan's OCR layer is hidden as an area: DocCloak paints it solid black on the value's ink (a marker bar) and drops the word from the text layer.
    let ex = doc.extraction as PdfExtraction;
    const { keep, regions } = planAreas(ex, doc.raw, reps, manual);
    if (regions.length) {
      const edited = applyPdfEdits(ex, { regions });
      // A value cut by an area keeps a bar over each surviving piece (dropping it would print the rest in clear).
      reps = keep.flatMap((r) => edited.kept.flatMap((k) => {
        const s = Math.max(k.from, r.start), e = Math.min(k.from + k.length, r.end);
        return e > s ? [{ start: k.to + s - k.from, end: k.to + e - k.from, replacement: blocks(doc.raw.slice(s, e).replace(/\s+/g, ' ')) }] : [];
      }));
      ex = edited.extraction;
    }
    const opts: PdfWriteOptionsInternal = { assets: o.assets, canvasFactory: o.canvasFactory };
    const r = await writeAnonymizedPdfWithReport(ex, reps, [], opts);
    return { blob: r.blob, warnings: r.warnings, scanPages: r.scanPages };
  } catch (e) {
    throw toDocError(e);
  }
}
