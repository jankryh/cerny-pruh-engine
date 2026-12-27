import { validAccount, validBirthNumber, validIco } from './checksums';
import { L, runRules, type Rule } from './rules-common';
import type { Span } from './types';

const U = 'A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ';
const MONTHS_CS = 'ledna|února|března|dubna|května|června|července|srpna|září|října|listopadu|prosince';
// OCR often reads "." as ","; the month may be written out ("2. června 2025")
const CZ_DATE = `\\d{1,2}[.,]\\s?(?:\\d{1,2}[.,]|(?:${MONTHS_CS}))\\s?\\d{4}`;
// a number followed by a currency is a price, not a phone or a postcode
const NOT_MONEY = '(?!\\s?(?:Kč|CZK|EUR|€|USD|\\$|,-))';

export const CS_RULES: Rule[] = [
  { label: 'ID_NUMBER', re: /(?<![\d/])\d{6}\/?\d{3,4}(?![\d/])/g, ok: (m) => validBirthNumber(m[0]) },
  { label: 'ID_NUMBER', re: /\bIČO?:?\s*(\d{8})\b/g, group: 1, ok: (m) => validIco(m[1]!) },
  { label: 'FINANCIAL', re: /(?<![\d/-])(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})(?!\d)/g, ok: (m) => validAccount(m[1], m[2]!) },
  { label: 'PHONE', re: new RegExp(`(?<![\\d/])(?:\\+420\\s?)?[2-9]\\d{2}\\s?\\d{3}\\s?\\d{3}(?![\\d/])${NOT_MONEY}`, 'g') },
  { label: 'DATE_OF_BIRTH', re: new RegExp(`\\b(?:nar(?:\\.|ozen[aáý]?)(?:\\s+dne)?|datum narození:?)\\s*(${CZ_DATE})`, 'gi'), group: 1 },
  // parcel number: "parc. č.", "p. č.", "parcela č." (also "parcely/parcelou")
  { label: 'ID_NUMBER', re: /\b(?:parc\.|p\.|parcel[aeuy]|parcelou)\s*č\.\s*(\d+(?:\/\d+)?)/gi, group: 1 },
  // street [number[/number]], PSČ town on one line
  {
    label: 'ADDRESS',
    re: new RegExp(`(?:\\b(?:Na|U|V|Pod|Nad|K)\\s)?[${U}][${L}]*(?: [${L}]+)*? \\d+(?:\\/\\d+[a-z]?)?,\\s*\\d{3}\\s?\\d{2}\\s+[${L}]+(?:[ -][${L}]+)*`, 'g'),
  },
  { label: 'ADDRESS', re: new RegExp(`(?<!\\d)\\d{3} \\d{2}(?!\\d)${NOT_MONEY}`, 'g') }, // bare PSČ with a space (avoids 6-digit numbers and prices)
  // signing line "V <place> dne <date>" – anchored so "smlouva ze dne 3. 2. 2025" stays untouched
  { label: 'ADDRESS', re: new RegExp(`(?<![${L}])[Vv]e?\\s+([${U}][${L}]+(?: [${U}][${L}]+)?),?\\s+dne\\s+${CZ_DATE}`, 'g'), group: 1 },
  { label: 'DATE', re: new RegExp(`(?<![${L}])[Vv]e?\\s+[${U}][${L}]+(?: [${U}][${L}]+)?,?\\s+dne\\s+(${CZ_DATE})`, 'g'), group: 1 },
  // "katastrální území Kuřim" / "k. ú. Kuřim": the same place as in the signing line, only uninflected
  { label: 'ADDRESS', re: new RegExp(`(?<![${L}])(?:[Kk]atastrální(?:ho|m)?\\s+území|[Kk]\\.\\s?ú\\.)[ \\t\\u00a0]+([${U}][${L}]+(?: [${U}][${L}]+)?)`, 'g'), group: 1 },
  // health: trigger phrase + 1-3 words up to punctuation
  {
    label: 'HEALTH',
    re: new RegExp(`\\b(?:léčí\\s+se\\s+s|léčí\\s+s|trpí|diagnostikován[aoy]?\\s+s?|onemocněním|onemocnění|diagnóz[aouy]|nemocí)\\s+([${L}]+(?:\\s+[${L}]+){0,2}?)(?=[,.;]|\\s+a\\s|$)`, 'gim'),
    group: 1,
  },
];

export const detectCs = (text: string): Span[] => runRules(text, CS_RULES);
