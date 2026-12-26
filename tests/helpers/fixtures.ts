import { readFileSync } from 'node:fs';
import { createRedactor, type Redactor } from '@newmean-ai/pii';
import { detect } from '../../src/detect/pipeline';
import type { Finding, Lang } from '../../src/detect/types';

const dir = new URL('../fixtures/', import.meta.url);
export interface Item { id: number; type: string; value: string }
export const readText = (name: string): string => readFileSync(new URL(name, dir), 'utf8').normalize('NFC');
export const readItems = (name: string): Item[] => JSON.parse(readFileSync(new URL(name, dir), 'utf8')).items;

let shared: Promise<Redactor> | undefined;
/** Real model served from public/model/ through a file-system fetch (no network). */
export function loadRedactor(): Promise<Redactor> {
  shared ??= createRedactor({
    size: 'large',
    modelUrl: 'http://local/model/',
    cache: false,
    verify: true,
    fetch: async (url) => {
      try { return new Response(readFileSync(new URL(`../../public${new URL(String(url)).pathname}`, import.meta.url))); } catch { return new Response(null, { status: 404 }); }
    },
  });
  return shared;
}

export interface Score { found: number; total: number; byType: Record<string, [number, number]>; missed: string[]; fpSpans: string[] }

/** An item is found when every occurrence of its value is fully covered (spaces ignored); FP = span overlapping no occurrence. */
export function score(text: string, items: Item[], findings: Pick<Finding, 'start' | 'end' | 'text'>[]): Score {
  const occ = items.flatMap((it) => {
    const r: { id: number; start: number; end: number }[] = [];
    for (let i = text.indexOf(it.value); i !== -1; i = text.indexOf(it.value, i + 1)) r.push({ id: it.id, start: i, end: i + it.value.length });
    if (!r.length) throw new Error(`expected value not in text: ${it.value}`);
    return r;
  });
  const covered = (o: { start: number; end: number }): boolean => {
    for (let k = o.start; k < o.end; k++) if (text[k] !== ' ' && !findings.some((f) => f.start <= k && k < f.end)) return false;
    return true;
  };
  const byType: Score['byType'] = {};
  const missed: string[] = [];
  let found = 0;
  for (const it of items) {
    const t = (byType[it.type] ??= [0, 0]);
    t[1]++;
    if (occ.filter((o) => o.id === it.id).every(covered)) { t[0]++; found++; } else missed.push(it.value);
  }
  const fpSpans = findings.filter((f) => !occ.some((o) => f.start < o.end && o.start < f.end)).map((f) => f.text);
  return { found, total: items.length, byType, missed, fpSpans };
}

export async function detectFull(text: string, lang: Lang): Promise<Finding[]> {
  return detect(text, lang, await loadRedactor());
}
