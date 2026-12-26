// Pure validators: take the matched text (separators allowed), return true when the number is plausible.
const digits = (s: string): string => s.replace(/\D/g, '');
const weighted = (n: string, w: number[]): number => [...n.padStart(w.length, '0')].reduce((a, c, i) => a + +c * (w[i] ?? 0), 0);
const daysIn = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * Czech rodné číslo. 9 digits = born before 1954 (no check digit). 10 digits = mod 11
 * (legacy: first nine digits mod 11 == 10 and check digit 0). Month +50 = woman, +20 (man) / +70 (woman) only since 2004.
 */
export function validBirthNumber(raw: string): boolean {
  if (!/^\d{6}\/?\d{3,4}$/.test(raw)) return false;
  const d = digits(raw);
  const yy = +d.slice(0, 2);
  const dd = +d.slice(4, 6);
  let mm = +d.slice(2, 4);
  let year: number;
  if (d.length === 9) {
    if (yy >= 54) return false;
    year = 1900 + yy;
  } else {
    if (BigInt(d) % 11n !== 0n && !(BigInt(d.slice(0, 9)) % 11n === 10n && d[9] === '0')) return false;
    year = yy >= 54 ? 1900 + yy : 2000 + yy;
  }
  if (mm >= 51) mm -= 50; // woman
  if (mm >= 21) {
    // +20 (man) / +70 (woman) month overflow: issued from 2004 on, 10 digits only
    if (d.length === 9 || year < 2004) return false;
    mm -= 20;
  }
  return mm >= 1 && mm <= 12 && dd >= 1 && dd <= daysIn(year, mm);
}

/** IČO: 8 digits, weights 8..2 on the first 7, check digit (11 - sum mod 11) mod 10. */
export function validIco(raw: string): boolean {
  const d = digits(raw);
  if (d.length !== 8) return false;
  const s = [...d.slice(0, 7)].reduce((a, c, i) => a + +c * (8 - i), 0);
  return (11 - (s % 11)) % 10 === +d[7]!;
}

/** Czech bank account `[prefix-]number`: both parts are mod 11 with the ČNB weights. */
export function validAccount(prefix: string | undefined, number: string): boolean {
  if (!/^\d{2,10}$/.test(number) || !+number) return false;
  if (prefix && (!/^\d{1,6}$/.test(prefix) || weighted(prefix, [10, 5, 8, 4, 2, 1]) % 11 !== 0)) return false;
  return weighted(number, [6, 3, 7, 9, 10, 5, 8, 4, 2, 1]) % 11 === 0;
}

export function validIban(raw: string): boolean {
  const s = raw.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const r = s.slice(4) + s.slice(0, 4);
  return BigInt([...r].map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c)).join('')) % 97n === 1n;
}

export function validLuhn(raw: string): boolean {
  const d = digits(raw);
  if (d.length < 13 || d.length > 19) return false;
  const sum = [...d].reverse().reduce((a, c, i) => {
    let v = +c;
    if (i % 2) { v *= 2; if (v > 9) v -= 9; }
    return a + v;
  }, 0);
  return sum % 10 === 0;
}

/** US SSN: area not 000 / 666 / 9xx, group not 00, serial not 0000. */
export function validSsn(raw: string): boolean {
  const m = /^(\d{3})-(\d{2})-(\d{4})$/.exec(raw);
  if (!m) return false;
  const [, a, g, s] = m as unknown as [string, string, string, string];
  return a !== '000' && a !== '666' && a[0] !== '9' && g !== '00' && s !== '0000';
}

/** UK National Insurance number: prefix letter rules, 6 digits, suffix A-D. */
export function validNi(raw: string): boolean {
  const s = raw.replace(/\s/g, '').toUpperCase();
  return /^[A-Z]{2}\d{6}[A-D]$/.test(s) && !/^[DFIQUV]/.test(s) && !/^.[DFIQUVO]/.test(s) && !/^(BG|GB|NK|KN|TN|NT|ZZ)/.test(s);
}
