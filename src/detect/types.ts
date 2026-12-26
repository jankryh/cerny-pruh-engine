export type Lang = 'cs' | 'en';
export type Source = 'model' | 'rule' | 'propagated' | 'manual';

/** Candidate range from one source, before merging. Offsets are UTF-16 code units of the detected text. */
export interface Span {
  start: number;
  end: number;
  label: string;
  source: Source;
}

export interface Finding {
  id: string;
  start: number;
  end: number;
  text: string;
  labels: string[];
  sources: Source[];
  enabled: boolean;
}

/** The part of @newmean-ai/pii's Redactor the pipeline uses (tests may inject a stub). */
export interface Detector {
  detect(text: string): Promise<{ start: number; end: number; label: string }[]>;
}
