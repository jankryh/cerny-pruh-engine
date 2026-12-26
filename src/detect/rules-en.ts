import { validNi, validSsn } from './checksums';
import { runRules, type Rule } from './rules-common';
import type { Span } from './types';

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec';
const EN_DATE = `(?:\\d{1,2}(?:st|nd|rd|th)? (?:${MONTHS}),? \\d{4}|(?:${MONTHS}) \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}|\\d{4}-\\d{2}-\\d{2})`;
const PLACE = '[A-Z][a-z]+(?: [A-Z][a-z]+)?';
const STREET = 'Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Close|Way|Place|Court|Boulevard|Blvd';
const POSTCODE = '[A-Z]{1,2}\\d[A-Z\\d]? ?\\d[A-Z]{2}';
const US_STATES = 'A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY]';

export const EN_RULES: Rule[] = [
  { label: 'DATE_OF_BIRTH', re: new RegExp(`\\b(?:born(?: on)?|DOB:?|D\\.O\\.B\\.:?|date of birth:?)\\s*(${EN_DATE})`, 'gi'), group: 1 },
  { label: 'ID_NUMBER', re: /\b[A-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g, ok: (m) => validNi(m[0]) },
  { label: 'ID_NUMBER', re: /\b\d{3}-\d{2}-\d{4}\b/g, ok: (m) => validSsn(m[0]) },
  { label: 'ADDRESS', re: new RegExp(`\\b${POSTCODE}\\b`, 'g') },
  { label: 'ADDRESS', re: new RegExp(`\\b(?:${US_STATES}) \\d{5}(?:-\\d{4})?\\b`, 'g') },
  { label: 'ADDRESS', re: new RegExp(`\\b\\d{1,5} (?:[A-Z][a-z]+ ){1,3}(?:${STREET})\\b`, 'g') },
  {
    label: 'HEALTH',
    re: /\b(?:diagnosed with|suffers from|suffering from|treated for|diagnosis of)\s+((?:type \d )?[a-z]+(?: [a-z]+){0,2}?)(?=[,.;]| and\b| therefore\b|$)/gim,
    group: 1,
  },
  { label: 'ADDRESS', re: new RegExp(`\\bSigned (?:at|in) (${PLACE})\\b`, 'g'), group: 1 },
  { label: 'DATE', re: new RegExp(`\\bSigned (?:at|in) ${PLACE} on (${EN_DATE})`, 'g'), group: 1 },
];

export const detectEn = (text: string): Span[] => runRules(text, EN_RULES);
