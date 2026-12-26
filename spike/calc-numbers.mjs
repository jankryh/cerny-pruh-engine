// Throwaway: derive valid-checksum fictional numbers for the sample contract.
const rc = (p) => { for (let c = 0; c < 10; c++) if (BigInt(p + c) % 11n === 0n) return `${p.slice(0, 6)}/${p.slice(6)}${c}`; };
const ico = (p) => { const s = [...p].reduce((a, d, i) => a + d * (8 - i), 0); return p + ((11 - (s % 11)) % 10); };
const ok = (n, w) => [...n.padStart(w.length, "0")].reduce((a, d, i) => a + d * w[i], 0) % 11 === 0;
const W = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1], P = [10, 5, 8, 4, 2, 1];
console.log("rc", rc("780314527"), rc("856102418"));
console.log("ico", ico("2761904"));
for (const b of ["70315826", "48291067"]) for (let c = 0; c < 100; c++) { const n = b + String(c).padStart(2, "0"); if (ok(n, W)) { console.log("acc", n); break; } }
for (let p = 10; p < 100; p++) if (ok(String(p), P)) { console.log("prefix", p); break; }
