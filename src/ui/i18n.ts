import type { Lang } from '../detect/types';
import { cs } from './strings.cs';
import { en } from './strings.en';

export type StringKey = keyof typeof cs;
const tables: Record<Lang, Record<StringKey, string>> = { cs, en };
const KEY = 'lang'; // the only thing ever put in localStorage
let current: Lang = 'cs';

export function initLang(): Lang {
  const saved = localStorage.getItem(KEY);
  current = saved === 'en' ? 'en' : 'cs'; // owner decision: Czech unless the user switched
  document.documentElement.lang = current;
  return current;
}
export const getLang = (): Lang => current;
export function setLang(l: Lang): void {
  current = l;
  localStorage.setItem(KEY, l);
  document.documentElement.lang = l;
}

export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  return tables[current][key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}
