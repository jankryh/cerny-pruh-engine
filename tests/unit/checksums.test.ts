import { describe, expect, it } from 'vitest';
import { validAccount, validBirthNumber, validIban, validIco, validLuhn, validNi, validSsn } from '../../src/detect/checksums';

/** 10-digit RČ from nine digits: the first check digit that makes the number divisible by 11. */
const rc = (nine: string): string => {
  for (let c = 0; c < 10; c++) if (BigInt(nine + c) % 11n === 0n) return nine + c;
  return nine + '0'; // remainder 10: the legacy exception uses check digit 0
};

describe('M1-AC-01 checksums', () => {
  it('M1-AC-01 accepts the sample values', () => {
    for (const v of ['780314/5273', '856102/4186', '7803145273']) expect(validBirthNumber(v), v).toBe(true);
    expect(validIco('27619044')).toBe(true);
    expect(validAccount('19', '7031582607')).toBe(true);
    expect(validAccount(undefined, '4829106702')).toBe(true);
    for (const v of ['GB29 NWBK 6016 1331 9268 19', 'CZ87 0800 0000 0048 2910 6702']) expect(validIban(v), v).toBe(true);
    expect(validLuhn('4917 6123 4567 8904')).toBe(true);
    expect(validSsn('219-09-9999')).toBe(true);
    expect(validNi('AB 12 34 56 C')).toBe(true);
  });

  it('M1-AC-01 RČ legacy exception, January women, +20 months, day-of-month, IČO mod 10', () => {
    expect(validBirthNumber('6805120071')).toBe(false); // first 9 digits mod 11 == 10 but check digit is not 0
    expect(validBirthNumber('8551011238')).toBe(true); // woman born in January (month 51)
    expect(validBirthNumber('0431151237')).toBe(true); // man 2004, month 31 = November
    expect(validBirthNumber('0433151235')).toBe(false); // month 33
    expect(validBirthNumber('8502311004')).toBe(false); // 31 February
    expect(validBirthNumber('8502291006')).toBe(false); // 29 February, non-leap
    expect(validBirthNumber('8402291007')).toBe(true); // 29 February, leap
    expect(validIco('27619061')).toBe(true); // sum % 11 == 0, check digit 1
    expect(validIco('27619010')).toBe(true); // sum % 11 == 1, check digit 0
    expect(validIco('27619060')).toBe(false);
    expect(validIco('27619011')).toBe(false);
  });

  it('M1-AC-01 RČ variants: women +50, +20/+70 since 2004, 9 digits before 1954, mod-10 legacy exception', () => {
    expect(validBirthNumber('856102/4186')).toBe(true); // woman: month 61 = 11 + 50
    expect(validBirthNumber(rc('045212345'))).toBe(true); // woman 2004: month 52
    expect(validBirthNumber(rc('042212345'))).toBe(true); // man +20, month 22, legacy check digit 0
    expect(validBirthNumber(rc('047212345'))).toBe(true); // woman +70: month 72
    expect(validBirthNumber('530101/001')).toBe(true); // 9 digits, born 1953
    expect(validBirthNumber('6805120070')).toBe(true); // legacy: first 9 digits mod 11 == 10, check digit 0
  });

  it('M1-AC-01 rejects invalid values (≥ 3 per validator)', () => {
    for (const v of ['780314/5274', '780314/5270', '781314/5273', '780314/527']) expect(validBirthNumber(v), v).toBe(false); // check digit, month 13
    expect(validBirthNumber('540101/000')).toBe(false); // 9 digits from 1954 on
    expect(validBirthNumber('550101/001')).toBe(false);
    expect(validBirthNumber(rc('782314527'))).toBe(false); // +20 month in 1978
    expect(validBirthNumber(rc('045012345'))).toBe(false); // month 50
    for (const v of ['27619045', '12345678', '2761904']) expect(validIco(v), v).toBe(false);
    for (const [p, n] of [['19', '7031582608'], [undefined, '4829106703'], ['20', '7031582607'], [undefined, '0000000000']] as const) expect(validAccount(p, n), `${p}-${n}`).toBe(false);
    for (const v of ['GB29 NWBK 6016 1331 9268 18', 'CZ00 0800 0000 0048 2910 6702', 'XX12', '12345']) expect(validIban(v), v).toBe(false);
    for (const v of ['4917 6123 4567 8905', '1234 5678 9012 3456', '12345']) expect(validLuhn(v), v).toBe(false);
    for (const v of ['000-12-3456', '666-12-3456', '900-12-3456', '219-00-9999', '219-09-0000']) expect(validSsn(v), v).toBe(false);
    for (const v of ['DA 12 34 56 C', 'AO 12 34 56 C', 'BG 12 34 56 C', 'AB 12 34 56 E']) expect(validNi(v), v).toBe(false);
  });
});
