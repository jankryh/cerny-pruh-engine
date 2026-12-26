import type { Lang } from './types';

const CS_WORDS = new Set(['a', 'je', 'se', 'na', 'že', 'do', 'to', 've', 'za', 'pro', 'jako', 'který', 'smlouva', 'smlouvy', 'strany', 'dne', 'bytem', 'podle', 'jeho', 'jsou', 'nebo']);
const EN_WORDS = new Set(['the', 'and', 'of', 'to', 'is', 'in', 'that', 'for', 'with', 'by', 'this', 'between', 'agreement', 'shall', 'are', 'be']);

/** cs when Czech-only diacritics or Czech stop words dominate, otherwise en. */
export function detectLang(text: string): Lang {
  const diacritics = (text.match(/[ěščřžýůďťň]/gi) ?? []).length;
  if (diacritics >= 3 && diacritics / Math.max(text.length, 1) > 0.005) return 'cs';
  const words = text.toLowerCase().match(/[a-zá-ž]+/g) ?? [];
  let cs = 0, en = 0;
  for (const w of words) { if (CS_WORDS.has(w)) cs++; if (EN_WORDS.has(w)) en++; }
  return cs > en ? 'cs' : 'en';
}
