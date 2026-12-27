import { describe, expect, it } from 'vitest';
import { detectRules } from '../../src/detect/pipeline';
import { detectAlways } from '../../src/detect/rules-common';
import { detectCs } from '../../src/detect/rules-cs';
import { detectEn } from '../../src/detect/rules-en';
import { readItems, readText, score } from '../helpers/fixtures';

const asFindings = (text: string, spans: { start: number; end: number }[]) => spans.map((s) => ({ ...s, text: text.slice(s.start, s.end) }));
const found = (text: string, spans: { start: number; end: number }[]) => spans.map((s) => text.slice(s.start, s.end));
const RULE_TYPES_CS = ['birth_number', 'ico', 'bank_account', 'phone', 'date_of_birth', 'parcel', 'address', 'company_seat', 'health', 'signing_place', 'signing_date', 'cadastral_area', 'email'];

describe('M1-AC-02 Czech rules (no model)', () => {
  for (const [file, exp] of [['sample.txt', 'sample.expected.json'], ['control.txt', 'control.expected.json']] as const) {
    it(`M1-AC-02 finds every rule-type item of ${file}`, () => {
      const text = readText(file);
      const items = readItems(exp).filter((i) => RULE_TYPES_CS.includes(i.type));
      const s = score(text, items, asFindings(text, detectRules(text, 'cs')));
      expect(s.missed).toEqual([]);
      expect(s.fpSpans).toEqual([]);
    });
  }

  it('M1-AC-02 "smlouva ze dne 3. 2. 2025" yields no span', () => {
    expect(detectCs('Faktura a smlouva ze dne 3. 2. 2025 nejsou osobní údaje.')).toEqual([]);
  });

  it('M1-AC-02 parcel spellings parc. č. / p. č. / parcela č.', () => {
    const t = 'parc. č. 1843/2, p. č. 512/3 a parcela č. 77';
    expect(found(t, detectCs(t))).toEqual(['1843/2', '512/3', '77']);
  });

  it('M1-AC-02 invalid checksums are not reported', () => {
    for (const t of ['RČ 780314/5274', 'IČO 27619045', 'účet 4829106703/0800', 'č. ú. 20-7031582607/0100']) expect(detectCs(t), t).toEqual([]);
  });

  it('M1-AC-02 RČ variants: women +50, +20 since 2004, 9 digits before 1954', () => {
    for (const v of ['856102/4186', '0452123452', '6805120070', '530101/001']) expect(found(`RČ ${v}`, detectCs(`RČ ${v}`)), v).toEqual([v]);
  });

  it('M1-AC-02 signing line is anchored to "V <place> dne"', () => {
    const t = 'V Kuřimi dne 18. 9. 2026';
    expect(found(t, detectCs(t))).toEqual(['Kuřimi', '18. 9. 2026']);
  });

  it('m5 OCR comma date in the signing line is covered; "ze dne 3, 2, 2025" still is not', () => {
    const t = 'V Kuřimi dne 18, 9, 2026';
    expect(detectCs(t).map((s) => t.slice(s.start, s.end)).sort()).toEqual(['18, 9, 2026', 'Kuřimi']);
    expect(detectCs('smlouva ze dne 3, 2, 2025')).toEqual([]);
  });
  it('M1-AC-02 signing line: lowercase "v Praze dne" counts, a glued prefix or "ze dne" does not', () => {
    const lc = 'podpis v Praze dne 3. 2. 2025';
    expect(found(lc, detectCs(lc))).toEqual(['Praze', '3. 2. 2025']);
    for (const t of ['Dev Praze dne 3. 2. 2025', 'smlouva ze dne 3. 2. 2025']) expect(detectCs(t), t).toEqual([]);
  });
});

describe('M1-AC-03 English rules (no model)', () => {
  it('M1-AC-03 finds every rule-type item of sample-en.txt', () => {
    const text = readText('sample-en.txt');
    const items = readItems('sample-en.expected.json').filter((i) => ['date_of_birth', 'ni_number', 'ssn', 'health', 'signing_place', 'signing_date'].includes(i.type));
    const s = score(text, items, asFindings(text, detectEn(text)));
    expect(s.missed).toEqual([]);
    // addresses: rules own the postcode / ZIP / street part, the model adds the town
    expect(found(text, detectEn(text))).toEqual(expect.arrayContaining(['M20 6RT', 'MA 02139', '27 Larkspur Avenue', '418 Maple Street']));
  });

  it('M1-AC-03 invalid NI / SSN are not reported', () => {
    for (const t of ['NI DA 12 34 56 C', 'SSN 000-12-3456', 'SSN 666-12-3456']) expect(detectEn(t), t).toEqual([]);
  });
});

describe('M1-AC-04 always-on rules', () => {
  const t = 'Mail jan.novak(©example.com, a.b@example.org, IBAN GB29 NWBK 6016 1331 9268 19, card 4917 6123 4567 8904, tel +44 7700 900123.';
  it('M1-AC-04 fire for both cs and en, incl. OCR-garbled e-mail', () => {
    for (const lang of ['cs', 'en'] as const) {
      expect(found(t, detectRules(t, lang)), lang).toEqual(expect.arrayContaining(['jan.novak(©example.com', 'a.b@example.org', 'GB29 NWBK 6016 1331 9268 19', '4917 6123 4567 8904', '+44 7700 900123']));
    }
    expect(detectAlways(t).length).toBeGreaterThanOrEqual(5);
  });

  it('M1-AC-04 cs+en+always adds 0 false-positive spans on each sample', () => {
    for (const [file, exp] of [['sample.txt', 'sample.expected.json'], ['sample-en.txt', 'sample-en.expected.json']] as const) {
      const text = readText(file);
      const spans = [...detectCs(text), ...detectEn(text), ...detectAlways(text)];
      expect(score(text, readItems(exp), asFindings(text, spans)).fpSpans, file).toEqual([]);
    }
  });

  it('M1-AC-04 bad IBAN / card checksum is ignored', () => {
    expect(detectAlways('IBAN GB29 NWBK 6016 1331 9268 18 card 4917 6123 4567 8905')).toEqual([]);
  });
});

describe('pre-switch detection holes', () => {
  it('cadastral area name is found in every form', () => {
    for (const t of ['v katastrálním území Kuřim, zapsáno', 'Katastrální území Kuřim', 'pozemek v k. ú. Nová Ves u Brna.', 'k.ú. Kuřim']) expect(found(t, detectCs(t)).length, t).toBe(1);
    for (const t of ['k. ú.\u00a0Kuřim', 'katastrální území\u00a0Kuřim']) expect(found(t, detectCs(t)), t).toEqual(['Kuřim']);
    expect(found('v katastrálním území Kuřim', detectCs('v katastrálním území Kuřim'))).toEqual(['Kuřim']);
    const nl = 'katastrální území\nProdávající Jan';
    expect(found(nl, detectCs(nl)), 'does not cross a line break').toEqual([]);
    expect(detectCs('Katastrálního úřadu pro Jihomoravský kraj')).toEqual([]);
    const s = readText('sample.txt');
    expect(found(s, detectCs(s))).toContain('Kuřim');
  });
  it('a date that is neither birth nor signing date (move-out deadline) is NOT personal data (SPEC)', () => {
    expect(detectCs('vyklidit dům až do 31. 12. 2026.')).toEqual([]);
  });
});

describe('audit 2026-12-26: signing line variants and prices', () => {
  it('signing line with a comma and/or a written-out month', () => {
    const a = 'V Praze, dne 2. 6. 2025';
    expect(found(a, detectCs(a))).toEqual(['Praze', '2. 6. 2025']);
    const b = 'Ve Lhotce dne 2. června 2025';
    expect(found(b, detectCs(b))).toEqual(['Lhotce', '2. června 2025']);
    const c = 'nar. 14. března 1978';
    expect(found(c, detectCs(c))).toEqual(['14. března 1978']);
  });
  it('a price is neither a phone nor a postcode', () => {
    for (const t of ['Kupní cena 250 000 000 Kč.', 'záloha 100 00 Kč', 'cena 604 218 937 CZK', 'částka 110 00,- splatná']) expect(found(t, detectCs(t)), t).toEqual([]);
    expect(found('tel. 604 218 937, PSČ 110 00', detectCs('tel. 604 218 937, PSČ 110 00'))).toEqual(['604 218 937', '110 00']);
  });
});
