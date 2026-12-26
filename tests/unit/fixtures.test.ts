import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { validAccount, validBirthNumber, validIban, validIco, validLuhn, validNi, validSsn } from '../../src/detect/checksums';
import { readItems } from '../helpers/fixtures';

const F = (n: string): string => new URL(`../fixtures/${n}`, import.meta.url).pathname;
const norm = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ');
const hashes = (): string => ['sample.pdf', 'sample.docx', 'sample-scan.pdf', 'sample-en-scan.pdf', 'sample-en.pdf', 'sample-en.docx'].map((n) => createHash('sha256').update(readFileSync(F(n))).digest('hex')).join();

async function pdfText(file: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(F(file))), useSystemFonts: false, verbosity: 0 }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages; i++) out += ((await (await doc.getPage(i)).getTextContent()).items as { str?: string }[]).map((t) => t.str ?? '').join(' ') + ' ';
  return norm(out);
}

async function docxText(file: string): Promise<string> {
  const zip = await JSZip.loadAsync(readFileSync(F(file)));
  const xml = await zip.file('word/document.xml')!.async('string');
  return norm(xml.replace(/<\/w:p>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<'));
}

describe('M1-AC-10 generated fixtures', () => {
  it('M1-AC-10 npm run fixtures regenerates the committed files byte-for-byte and each is < 1 MB', () => {
    const before = hashes();
    execFileSync('node', ['scripts/gen-fixtures.mjs'], { cwd: new URL('../..', import.meta.url).pathname });
    expect(hashes()).toBe(before);
    for (const n of ['sample.pdf', 'sample.docx', 'sample-scan.pdf', 'sample-en-scan.pdf', 'sample-en.pdf', 'sample-en.docx']) expect(statSync(F(n)).size, n).toBeLessThan(1_000_000);
  });

  for (const [base, exp] of [['sample', 'sample.expected.json'], ['sample-en', 'sample-en.expected.json']] as const) {
    it(`M1-AC-10 ${base}.pdf and ${base}.docx contain every expected value verbatim`, async () => {
      const items = readItems(exp);
      const [p, d] = [await pdfText(`${base}.pdf`), await docxText(`${base}.docx`)];
      expect(items.filter((i) => !p.includes(norm(i.value))).map((i) => i.value), 'pdf').toEqual([]);
      expect(items.filter((i) => !d.includes(norm(i.value))).map((i) => i.value), 'docx').toEqual([]);
    });
  }

  it('M1-AC-37 sample-en-scan.pdf has no text layer (images only)', async () => {
    expect((await pdfText('sample-en-scan.pdf')).trim()).toBe('');
  });

  it('M1-AC-10 sample-scan.pdf has no text layer (2 pages, images only)', async () => {
    expect((await pdfText('sample-scan.pdf')).trim()).toBe('');
    expect(readFileSync(F('sample-scan.pdf')).toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  });
});

describe('M1-AC-11 fictional data', () => {
  it('M1-AC-11 every Czech ID in sample.expected.json and control.expected.json passes its checksum', () => {
    for (const file of ['sample.expected.json', 'control.expected.json']) {
      for (const it of readItems(file)) {
        if (it.type === 'birth_number') expect(validBirthNumber(it.value), it.value).toBe(true);
        if (it.type === 'ico') expect(validIco(it.value), it.value).toBe(true);
        if (it.type === 'bank_account') {
          const m = /^(?:(\d+)-)?(\d+)\/(\d{4})$/.exec(it.value)!;
          expect(validAccount(m[1], m[2]!), it.value).toBe(true);
        }
      }
    }
  });

  it('M1-AC-11 the English sample uses only the documented fictional ranges', () => {
    const v = Object.fromEntries(readItems('sample-en.expected.json').map((i) => [i.type + (i.type === 'iban' && i.value.startsWith('CZ') ? '-cz' : ''), i.value]));
    const phones = readItems('sample-en.expected.json').filter((i) => i.type === 'phone').map((i) => i.value);
    expect(phones[0]).toMatch(/^\+44 7700 900\d{3}$/); // Ofcom drama range
    expect(phones[1]).toMatch(/ 555 01\d\d$/);
    expect(v.iban).toMatch(/^GB29 NWBK/);
    expect(validIban(v.iban!) && validIban(v['iban-cz']!)).toBe(true);
    expect(v.ssn).toBe('219-09-9999');
    expect(validSsn(v.ssn!)).toBe(true);
    expect(validNi(v.ni_number!)).toBe(true);
    expect(validLuhn(v.card!)).toBe(true);
    for (const i of readItems('sample-en.expected.json').filter((i) => i.type === 'email')) expect(i.value, 'reserved example domain').toMatch(/@example\.(com|co\.uk)$/);
  });
});
