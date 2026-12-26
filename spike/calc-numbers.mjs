// Throwaway: derive valid-checksum fictional numbers for the sample contracts.
const rc = (p) => { for (let c = 0; c < 10; c++) if (BigInt(p + c) % 11n === 0n) return `${p.slice(0, 6)}/${p.slice(6)}${c}`; };
const ico = (p) => { const s = [...p].reduce((a, d, i) => a + d * (8 - i), 0); return p + ((11 - (s % 11)) % 10); };
const ok = (n, w) => [...n.padStart(w.length, "0")].reduce((a, d, i) => a + d * w[i], 0) % 11 === 0;
const W = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1], P = [10, 5, 8, 4, 2, 1];
console.log("rc", rc("780314527"), rc("856102418"));
console.log("ico", ico("2761904"));
for (const b of ["70315826", "48291067"]) for (let c = 0; c < 100; c++) { const n = b + String(c).padStart(2, "0"); if (ok(n, W)) { console.log("acc", n); break; } }
for (let p = 10; p < 100; p++) if (ok(String(p), P)) { console.log("prefix", p); break; }
// IBAN: check digits = 98 - (BBAN + country + "00") mod 97, letters A=10..Z=35
const ibanNum = (s) => BigInt([...s].map((c) => (/[A-Z]/.test(c) ? c.charCodeAt(0) - 55 : c)).join(""));
const iban = (cc, bban) => { const cd = 98n - (ibanNum(bban + cc + "00") % 97n); return cc + String(cd).padStart(2, "0") + bban; };
console.log("iban GB", iban("GB", "NWBK60161331926819").replace(/(.{4})/g, "$1 ").trim());
console.log("iban CZ", iban("CZ", "0800" + "000000" + "4829106702").replace(/(.{4})/g, "$1 ").trim());
// Luhn: last digit for a 16-digit test-range number
const luhn = (p) => { for (let c = 0; c < 10; c++) { const s = [...(p + c)].reverse().reduce((a, d, i) => { let v = +d; if (i % 2) { v *= 2; if (v > 9) v -= 9; } return a + v; }, 0); if (s % 10 === 0) return p + c; } };
console.log("card", luhn("491761234567890").replace(/(.{4})/g, "$1 ").trim());
