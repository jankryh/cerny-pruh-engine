# ADR 0004: Span boundaries at line breaks / Hranice nálezu na konci řádku

Status: accepted (replan of part B after 3 review rounds). Supersedes the marker clip from 8f2393c, 4e1a789 and f70fe17.

## Česky (shrnutí)

Nález končí jen na prázdném řádku (`\n\n`) a ořízne se o bílé znaky, jako v části A (4dab2d1). Obsah za koncem řádku detekce nikdy nemaže: žádný „šum“, žádná značka seznamu, žádná kontrola „hodnota už je úplná“. Tři pokusy o takové ořezávání pokaždé nechaly viditelný konec hodnoty (`93`, `12.`, `4.`, `9.`). Chybu AC-37 (`err.verify` u `…6702\n1.`) opravujeme tam, kde vzniká, v `src/io/replacements.ts`: náhrada přes konec řádku zůstane jedna (nerozdělí se po řádcích) a sousední náhrady oddělené jen bílými znaky se spojí. Začerněné číslo odstavce `1.` za IBAN je přijatelné: přebytečné začernění ano, únik nikdy.

## Context

The model sometimes runs a span over a line end: `CZ87 0800 0000 0048 2910 6702\n1.` (EN scan; OCR text has no blank lines) or `…6702\n\n1.` (EN text PDF; the blank-line clip then leaves a separate `1.` span). With the part A merge (4dab2d1), AC-37 fails closed with `err.verify: own-extractor@text`.

Three detection-side clips tried to drop the `1.`. Each one leaked a real tail somewhere else:

| commit | rule | leak found by review |
|---|---|---|
| f01f5d6 / 8f2393c | drop a last line with no 3-char run | `+420 604 218\n93`, `Lipová\n12`, `example.\ncz` |
| 4e1a789 | drop a last line matching `\d{1,3}[.)]` | `Lipová\n12.`, `760512/123\n4.`, `/\n800.`, `\n\n93` |
| f70fe17 | as above, but only after a checksum-valid head | `120512/000\n4.` (9-digit RČ head of a 10-digit RČ), `4000 0000 0000 006\n9.` (Luhn-valid 15-digit head) |

The cause is structural. From text alone, "list marker" and "last digits of a wrapped value" can't be told apart. Every validator has valid prefixes (9-digit RČ before 1954, Luhn heads, an account without a check, names and addresses that have no validator). Reviewer option (a) ("head valid and head+tail not valid") still needs a validator per type, and it misses types without one. Option (b) only narrows the same hole.

### Root cause of the AC-37 `err.verify` (measured, probe in the handoff)

DocCloak's PDF verifier searches the re-extracted output for **every replacement's source text** as a needle (`write.js`: `needles.add(analysed.slice(r.start, r.end))`), using folded, whitespace-free matching at token boundaries (`oracle.js findOccurrences`). Our `toReplacements` splits each range at `\n` into one replacement per line. So:
- scan: the one span `…6702\n1.` becomes the replacements `…6702` and `1.`;
- text PDF: the blank-line clip gives two spans, `…6702` and `1.`.

Either way, `1.` is a needle on its own. It matches `1.1 The Seller…`, which is still visible, so verify refuses. The redaction was correct. The needle was too short. DOCX is not affected (its writer has no needle pass and splits at paragraph breaks itself, see `applyTextReplacements`).

## Decision

1. **Detection never drops content after a line break.** `clipAtBlankLines` goes back to its 4dab2d1 body: split at blank lines (`\n[ \t\r]*\n`), trim whitespace, nothing else. `MARKER`, `complete()`, the trailing-line loop and the remainder filter are deleted. The `checksums` import goes from `merge.ts`.
2. **`toReplacements` builds needles the verifier can use** (`src/io/replacements.ts`):
   - a. merge two sorted ranges when they overlap **or the raw text between them is whitespace only** (`raw.slice(last.end, r.start).trim() === ''`, newlines included);
   - b. emit **one replacement per merged range**, even across `\n`: `{ start, end, replacement: blocks(raw.slice(start, end).replace(/\s+/g, ' ')) }`. Do not split per line. DocCloak's PDF writer places the bars per line itself, and its DOCX writer splits at paragraph breaks.
3. **Fail-closed stays the backstop.** A short isolated finding that matches visible text elsewhere still ends in `err.verify` (no output). That is acceptable and not a leak.

Consequence: a list marker the model swallows (`1.` after an IBAN) is blacked out. In the output it reads `IBAN ████…█` / ` Subject`. This is over-redaction of one list number, and it is acceptable under the owner rule "over-redaction yes, a leak never". The `1.` stays visible as an FP in the recall log of `sample-en.pdf` / `sample-en.docx`. No AC asserts `fp = []` on document fixtures. AC-01/03 assert it on `.txt` and are unaffected.

## Measurements (probe on f70fe17 with merge.ts = 4dab2d1 and rule 2, real model, offline)

- All round 1–3 repros (`redactText`): every tail is redacted (`93`, `12`, `12.`, `cz`, `4.`, `800.`, `4`, `9`). `IBAN …5399\nab` keeps `ab` visible.
- Fixtures through `writeDocument`: sample.pdf 25/25, sample-en.pdf 20/20, sample.docx 25/25, sample-en.docx 20/20, sample-scan.pdf 25/25, sample-en-scan.pdf 20/20. Leaks 0 (pdftotext + pdf.js + re-OCR). No `err.verify`. Text after the marker (`Subject`, `1.1 The Seller`) stays.
- Without rule 2 (base merge only): sample-en.pdf and sample-en-scan.pdf → `err.verify` (needle `1.`). With only 2b, sample-en.pdf still fails; with only 2a, the scan still fails. **Both parts are needed.**
- End to end, review-r3 probe document (PDF via pdftotext, DOCX): `rodné číslo █████████████` / ` Dále jen…`, `Platba kartou █████████████████████` / ` Cena…`, `IBAN ████…` / ` Předmět smlouvy`, `1.1 Prodávající prodává.` intact.
- Full suite: 90/94; the 4 failures are exactly the tests that pin the old clip or the per-line split (listed in the fix_spec).

## Rejected

- (a) "clip if the head is valid and head+tail is not": needs a validator per type; names, addresses and phones have none; a fourth heuristic in the same place.
- (b) "drop the RČ-9 and Luhn branches from complete()": for a fixed-length IBAN this is probably sound, but it treats a symptom. The per-line needle problem stays for every correctly redacted wrapped tail. `Lipová\n12.` gives the needle `12.`, so a visible clause number `12.` elsewhere fails the export with `err.verify`. That follows from the verifier code; it was not measured. It also keeps 3 code paths (MARKER, complete, remainder filter) that 3 review rounds could not get right. Rule 2 removes that class: the needle becomes `Lipová12.` after folding.
- Dropping the trailing marker in the I/O layer instead of detection: the same ambiguity, moved.
- `skipVerify` or passing the marker as a placeholder: weakens the fail-closed guarantee.
