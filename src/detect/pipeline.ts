import { clipAtBlankLines, propagate, unionSpans } from './merge';
import { detectLang } from './lang';
import { detectAlways } from './rules-common';
import { detectCs } from './rules-cs';
import { detectEn } from './rules-en';
import type { Detector, Finding, Lang, Span } from './types';

/** Rules only (no model): language rules + always-on rules. */
export function detectRules(text: string, lang: Lang): Span[] {
  return [...(lang === 'cs' ? detectCs(text) : detectEn(text)), ...detectAlways(text)];
}

/** detect = clip(model) ∪ rules(lang) ∪ rules(always) → union → propagation. `redactor` may be null (rules only). */
export async function detect(text: string, lang: Lang | 'auto', redactor: Detector | null): Promise<Finding[]> {
  const l = lang === 'auto' ? detectLang(text) : lang;
  const model: Span[] = redactor
    ? clipAtBlankLines(text, (await redactor.detect(text)).map((s) => ({ ...s, source: 'model' as const })))
    : [];
  return propagate(text, unionSpans(text, [...model, ...detectRules(text, l)]));
}
