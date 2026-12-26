import { describe, expect, it } from 'vitest';
import { detectLang } from '../../src/detect/lang';
import { readText } from '../helpers/fixtures';

describe('M1-AC-06 language detection', () => {
  it('M1-AC-06 cs for sample.txt and control.txt, en for sample-en.txt', () => {
    expect(detectLang(readText('sample.txt'))).toBe('cs');
    expect(detectLang(readText('control.txt'))).toBe('cs');
    expect(detectLang(readText('sample-en.txt'))).toBe('en');
  });
  it('M1-AC-06 Czech without diacritics still cs by stop words; empty text is en', () => {
    expect(detectLang('Smlouva je uzavrena mezi stranami a na zaklade dohody se strany zavazuji')).toBe('cs');
    expect(detectLang('')).toBe('en');
  });
});
