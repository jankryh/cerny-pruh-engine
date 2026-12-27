import type { Doc } from '../io/document';
import type { Finding, Lang } from '../detect/types';
import type { PdfPreview, PdfRegion } from '@doccloak/core/pdf';
import type { StringKey } from './i18n';

export type ItemStatus = 'queued' | 'running' | 'review' | 'error';

/** Names the UI treats specially: the bundled sample and a real paste. */
export const PASTED = 'text.txt';
export const SAMPLE = 'ukazka-smlouva.txt';

export interface Item {
  id: number;
  name: string;
  kind: 'text' | 'pdf' | 'docx';
  status: ItemStatus;
  file?: File;
  doc?: Doc;
  text: string;
  lang: Lang;
  findings: Finding[];
  /** live progress line while running */
  progress?: { key: StringKey; vars: Record<string, string | number> };
  error?: { key: StringKey; vars: Record<string, string | number> };
  /** owner confirmed the whole document was reviewed: gates the download */
  confirmed?: boolean;
  /** finding groups unfolded in the panel */
  expanded?: Set<string>;
  /** areas hidden by hand on the page view (PDF only) */
  manual?: PdfRegion[];
  /** pdf.js opened once for the page view */
  pv?: PdfPreview;
  /** 'pages' is the default for a PDF */
  mode?: 'pages' | 'text';
}
