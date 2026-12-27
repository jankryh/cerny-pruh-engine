# SPEC: Černý pruh engine, M1

> Bilingual / dvojjazyčně. The Czech section is the short version; the English section is normative for implementation and tests. Measurements: [docs/spike.md](docs/spike.md). Decisions: [docs/adr/](docs/adr/).

## 🇨🇿 Česky (shrnutí)

**Cíl.** Nástroj, který přímo v prohlížeči začerní osobní údaje v českých (a nově i anglických) dokumentech: vložený text, PDF (s textem i sken přes OCR), Word .docx, i víc souborů najednou. Uživatel nálezy zkontroluje: v seznamu a náhledu může každý vypnout nebo přidat přehlédnutý výběrem textu. Pak stáhne začerněný soubor (u více souborů zip). Výstup jsou plné černé pruhy / bloky `█`, žádné zástupné značky. Data nikdy neopustí prohlížeč: po načtení stránky jdou jen dotazy na statické soubory téhož původu a appka funguje i offline. Jde o clean-room náhradu enginu za pruh.kryhut.dev.

**Mimo rozsah (non-goals).** „Vrátit údaje“ / obnova originálů, export mapy zástupných značek, server, účty, analytika, .doc/.xlsx, obrázky (PNG/JPG) jako samostatný vstup, ruční kreslení obdélníků v PDF.

**Scénáře.** (1) Vložím text smlouvy, zkontroluji nálezy a zkopíruji začerněný text. (2) Nahraju PDF nebo DOCX, v náhledu označím přehlédnuté jméno, vypnu falešný nález a stáhnu soubor. (3) Nahraju naskenovanou smlouvu (PDF jen z obrázků): proběhne OCR a výstup je PDF se začerněnými místy v obrázku. (4) Nahraju 5 souborů a stáhnu jeden zip. (5) Přepnu UI do angličtiny a zpracuji anglickou smlouvu.

**Jak to funguje.** Detekce běží ve Web Workeru: model `@newmean-ai/pii` large (hostovaný u nás pod `/model`) ∪ vlastní pravidla (česká, anglická, vždy zapnutá s kontrolním součtem) → sloučení přes sjednocení → propagace nalezených hodnot na všechny jejich výskyty. Čtení a zápis dokumentů zajišťuje `@doccloak/core` (`/pdf`, `/dom`); text se z PDF opravdu odstraní, ne jen překryje. OCR používá tesseract.js s českými daty hostovanými u nás. Rozpad: A = detekce + pravidla + vzorky, B = I/O dokumentů + dávka + zip, C = UI + kontrola nálezů + offline/CSP + nasazení na staging.

**Spike v číslech.** Model sám 20/25 (CZ) a 16/20 (EN); s pravidly a propagací 25/25 a 20/20 při 100 % / 99 % přesnosti. PDF, DOCX i sken: 0 úniků po znovuvytažení textu. Největší soubor je model s 15,5 MB, tedy pod limitem 25 MB.

## 🇬🇧 English

### 1. Goal
A static web app that blacks out personal data in Czech and English documents entirely in the browser: pasted text, PDF (text layer and scanned via OCR), Word .docx, and batches of several files. The user reviews every finding (list + preview), toggles any of them off, adds missed ones by selecting text, and downloads the redacted file(s); a batch downloads as a zip. Output uses solid black bars / `█` blocks and no placeholders. This is a clean-room replacement for the engine behind pruh.kryhut.dev.

### 2. Non-goals (M1)
Restoring originals ("Vrátit údaje"), placeholder-map export, any server, accounts, analytics, telemetry; legacy `.doc`, `.xlsx`, standalone image input (PNG/JPG), hand-drawn redaction rectangles in PDFs, English OCR data (English *scans*), persisting documents between sessions.

### 3. Architecture
```
main thread (vanilla TS)                       detect.worker.ts
 ui/*  ──file──► io/{text,pdf,docx}.ts ──text──►  pipeline.detect(text, lang)
  ▲                │   │ readPdf / readDocx         = clip(model) ∪ rules(lang) ∪ rules(always)
  │ review         │   └ ocr.ts (tesseract.js own worker, 'ces')   → union → propagate
  │ toggles/manual │                              ◄── Finding[] ──
  └──── io/replacements.ts ──► writeAnonymizedPdfWithReport / writeAnonymizedDocxWithReport / redactText
                       io/batch.ts ──► zip (jszip)
```
- **Worker boundary (ADR 0003).** Only detection runs in our worker (the model is CPU-heavy). DocCloak's DOCX code needs `DOMParser`, so document I/O stays on the main thread; pdf.js and tesseract.js bring their own workers.
- **Detection pipeline (ADR 0001).** (1) Model spans with `labels` = all and `wholeWords: true`, clipped at blank lines (`\n\n`) and trimmed, nothing else: no content after a line break is ever dropped (ADR 0004; a swallowed list marker is over-redacted, never clipped). (2) Rule spans: `cs` or `en` by language, plus `always` (e-mail including OCR-garbled `@`, IBAN mod 97, card Luhn, international `+` phone). (3) **Union**: overlapping or touching spans merge into one finding, keeping the labels of all sources. (4) **Propagation**: every enabled value of ≥ 4 characters (found or manual) is also redacted at its other exact occurrences. Overlap needs no resolution beyond union, because redaction only needs coverage.
- **Language.** `lang.ts` picks `cs` if the text has Czech diacritics or Czech stop words above a threshold, otherwise `en`. The user can override it in review, which re-runs detection.
- **Documents.** PDF: `readPdf(file, { assets, recognizeText })` → detect → `writeAnonymizedPdfWithReport(extraction, replacements, [], { assets })`. DOCX: `readDocx` → `writeAnonymizedDocxWithReport`. Replacement text = `█` repeated once per grapheme of the original. On scans, DocCloak paints over the image and keeps an invisible text layer with `█`. Fail closed: `PdfVerifyError`, `UnsupportedDocumentError` (incl. `unredactable-parts`) or a non-empty `extraction.unredactable` puts the file in status *error* with a Czech/English message, and no output is produced for it. We never pass `allowUnredactable`.
- **OCR.** DocCloak has no Czech in its language map, so `ocr.ts` passes its own `recognizeText(canvas, region, dpi)`: tesseract.js `createWorker('ces', 1, { workerPath, corePath, langPath, workerBlobURL: false })`, all same-origin, one worker per page in flight (`ocrConcurrency` = min(4, cores − 1)).
- **Assets (ADR 0002).** `scripts/fetch-assets.mjs` (prebuild) fetches the model, tokenizer, `ces.traineddata` and `eng.traineddata` by SHA-256 from `assets.lock.json` and copies the pdf.js / tesseract / Liberation files from node_modules into `public/`. Nothing large is committed. `scripts/check-dist.mjs` rejects any file > 25 MB and any `ort-wasm*`.
- **Offline / privacy.** A service worker (`src/sw.ts`, hand-written, no Workbox) precaches the app shell and the model on install and caches other same-origin assets on first use. `public/_headers` sets the CSP and the security headers. `localStorage` holds only the UI language; documents and findings live in memory only.
  CSP: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' blob: data:; style-src 'self'; font-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
- **Hosting.** Cloudflare Workers static assets (`wrangler.jsonc`, `assets.directory = dist`, no Worker script). Production is `pruh.kryhut.dev`, staging hostname `pruh-engine.kryhut.dev`, both with `X-Robots-Tag: noindex` and `<meta name="robots" content="noindex">`. `npm run deploy` = build + check-dist + `wrangler deploy`, run manually. Production runs on pruh.kryhut.dev (switched after owner approval, 2026-12-26).
- **UI.** Czech always by default (owner decision); English only via the cs/en switch, which persists. The design reuses only the tokens and fonts from the existing pruh.kryhut.dev design tokens (`vzhled.css` `:root`, Inter / IBM Plex Mono woff2).

### 4. Module layout (each file ≤ ~600 lines)
| File | Does | Not |
|---|---|---|
| `src/detect/checksums.ts` | pure validators: rodné číslo (mod 11, 9-digit pre-1954, +20/+50/+70 months, legacy mod-10 exception), IČO, CZ account (prefix + number weights), IBAN, Luhn, SSN area rules, UK NI prefixes | regexes, text scanning |
| `src/detect/rules-cs.ts` | Czech rules: RČ, IČO/IČ, account, PSČ, CZ phone, `nar.`, `parc. č.` / `p. č.` / `parcela č.`, address line, `V <místo> dne <datum>` signing line, health triggers | model, merging |
| `src/detect/rules-en.ts` | English rules: DOB phrasing, NI, SSN, UK postcode, US state+ZIP, street line, health triggers, `Signed in/at … on …` | Czech, merging |
| `src/detect/rules-common.ts` | always-on: e-mail (+ OCR variant), IBAN, card, `+` phone | language-specific rules |
| `src/detect/merge.ts` | clip, union, propagation, manual additions | regexes, model |
| `src/detect/lang.ts` | cs/en heuristic | UI |
| `src/detect/pipeline.ts` | `detect(text, lang, redactor)` composes the above | worker messaging |
| `src/worker/protocol.ts`, `src/worker/detect.worker.ts` | message types; loads the redactor (`modelUrl: /model/`, `verify: true`), serves `detect` | documents, DOM |
| `src/io/text.ts` | `redactText(text, findings)` (█ per grapheme) | files |
| `src/io/pdf.ts`, `src/io/ocr.ts`, `src/io/docx.ts` | DocCloak wrappers, asset paths, host OCR, error mapping | UI, detection |
| `src/io/replacements.ts` | findings + toggles → `{start,end,replacement}[]` | I/O |
| `src/io/batch.ts` | sequential queue, per-file status, zip, output names | rendering |
| `src/ui/{main,i18n,upload,review,download}.ts`, `src/ui/strings.{cs,en}.ts`, `src/ui/styles.css` | DOM, Czech/English strings, review screen | detection logic |
| `src/sw.ts`, `public/{manifest.webmanifest,_headers}` | offline, CSP | app logic |
| `scripts/{fetch-assets,check-dist,gen-fixtures}.mjs`, `assets.lock.json` | build-time assets, dist guard, fixture generation | runtime code |

### 5. Interfaces
```ts
type Lang = 'cs' | 'en';
type Source = 'model' | 'rule' | 'propagated' | 'manual';
interface Finding { id: string; start: number; end: number; text: string; labels: string[]; sources: Source[]; enabled: boolean }
// worker messages (protocol.ts)
type ToWorker = { type: 'init' } | { type: 'detect'; id: number; text: string; lang: Lang };
type FromWorker = { type: 'progress'; loaded: number; total: number } | { type: 'ready'; info: { modelVersion: string; verified: boolean } }
  | { type: 'result'; id: number; findings: Finding[] } | { type: 'error'; id?: number; message: string };
// io
interface Doc { name: string; kind: 'text' | 'pdf' | 'docx'; text: string; lang: Lang; extraction?: unknown }
readDocument(file: File, onProgress?): Promise<Doc>            // throws DocError {code, messageKey}
writeDocument(doc: Doc, findings: Finding[]): Promise<{ blob: Blob; warnings: string[] }>
addManual(text: string, findings: Finding[], start: number, end: number): Finding[]   // + propagation
zipResults(files: { name: string; blob: Blob }[]): Promise<Blob>
```
Output names: `<base>_zacerneno.<ext>` (cs UI) / `<base>_redacted.<ext>` (en UI); batch: `zacerneno.zip` / `redacted.zip`; duplicate names get `-2`, `-3`. Input limits: per-file gate 25 MB (owner limit; DocCloak's 50 MB / 500 pages stay as the inner cap), max 20 files per batch, `.pdf`/`.docx` only (by magic bytes, not just the extension).

### 6. Review screen
Left: findings grouped by type (Jméno, Adresa, Rodné číslo, …), each with a checkbox (on by default), its text and a count of occurrences. Right: the document text with every enabled finding marked (black with the text visible on hover/focus; disabled ones get an outline). Selecting text in the preview enables **Začernit výběr / Redact selection**, which adds a manual finding plus its propagated occurrences. Clicking a finding in either pane scrolls to and focuses its counterpart. A language switch (cs/en) re-runs detection and keeps manual findings. For PDF/DOCX the preview shows the extracted text (not a page render, Q4). Every control is keyboard-operable (Tab, Space toggles, Enter jumps).

### 7. Risks
| Risk | Mitigation |
|---|---|
| Rules overfit the sample (control text: 12/13, 1 FP) | A12 uses a held-out control fixture; review screen as the safety net |
| Real scans read worse than the synthetic one | the target applies to our fixture; DocCloak's `ocrMissingLines` warnings are shown in review |
| The PDF writer blocks the UI (~2 s per 2-page scan in Node) | busy state; second worker later if measured > 5 s (ADR 0003) |
| ~33 MB first visit | lazy OCR/PDF assets, SW cache (Q5) |
| `PdfVerifyError` on legitimate files | fail closed with a clear message; it is a guard against leaks, not a bug |
| Upstream packages change | exact pins; the model's SHA-256 is checked both by the package and by the lock file |

### 8. Acceptance criteria
Tags: **[unit]** vitest (Node, may load the real model from `public/model/`), **[e2e]** Playwright Chromium against `vite preview`, **[manual]** a step documented in `docs/M1-manual-checks.md`. "Expected strings" = the `value`s in the fixture's `*.expected.json`.

**Part A: detection, rules, fixtures**
- **M1-AC-01** [unit] `checksums.ts` accepts the RČ, IČO, CZ account, IBAN (CZ + GB), card and SSN values from both expected files and rejects a table of at least 3 invalid values per validator (incl. RČ with month+50 / +20, 9-digit RČ ≥ 1954 rejected, the RČ mod-10 legacy exception accepted).
- **M1-AC-02** [unit] Czech rules find every `rodné číslo`, IČO, account, PSČ, CZ phone, `nar.` date, parcel (`parc. č.`, `p. č.`, `parcela č.`), address and health item of `sample.txt` and `spike/control.txt` with no model; `smlouva ze dne 3. 2. 2025` yields no span.
- **M1-AC-03** [unit] English rules find every DOB, NI, SSN, postcode/ZIP part, health item and the signing place/date of `sample-en.txt` with no model.
- **M1-AC-04** [unit] Always-on rules (e-mail incl. `name(©example.com`, IBAN, card, `+` phone) fire for both `lang='cs'` and `lang='en'`; running cs+en+always on each sample adds 0 false-positive spans vs. its expected file.
- **M1-AC-05** [unit] `merge.ts`: overlapping/touching spans become one finding with merged labels/sources; model spans are clipped at `\n\n`; propagation covers every exact occurrence of values ≥ 4 chars; a disabled finding is not propagated.
- **M1-AC-06** [unit] `lang.ts` returns `cs` for `sample.txt`/`control.txt` and `en` for `sample-en.txt`.
- **M1-AC-07** [unit] `detect()` (model + rules + propagation) on `sample.txt` covers **26/26** (the original 25 + the cadastral area) expected items (headline ≥ 24) and every predicted span overlaps an expected occurrence (span precision 100 %).
- **M1-AC-08** [unit] `detect()` on `sample-en.txt` covers ≥ **19/20** expected items (≥ 95 %; spike: 20/20).
- **M1-AC-09** [unit] `detect()` on `spike/control.txt` (moved to `tests/fixtures/control.txt`) covers 14/14 (13 + the cadastral area) with 0 false-positive spans.
- **M1-AC-10** [unit] `npm run fixtures` deterministically regenerates `tests/fixtures/{sample.pdf, sample.docx, sample-scan.pdf, sample-en.pdf, sample-en.docx}` (committed, each < 1 MB). The text extracted from each PDF/DOCX contains every expected value verbatim; `sample-scan.pdf` has no text layer (pdf.js text empty).
- **M1-AC-11** [unit] Every Czech ID in `sample.expected.json` passes its checksum, and the English sample uses only the documented fictional ranges (Ofcom 07700 900xxx, 555-01xx, example IBAN `GB29 NWBK…`, SSN 219-09-9999), asserted in a fixture test.
- **M1-AC-12** [unit] `fetch-assets` writes the model/tokenizer/`ces.traineddata` with the size and SHA-256 from `assets.lock.json`; a tampered or truncated file makes the script exit non-zero; a second run with a warm cache makes 0 network requests (stubbed fetch counter).
- **M1-AC-13** [unit] The detection worker answers `init` with `ready` (`verified: true`) and `detect` with the same findings as calling `pipeline.detect` directly (worker run under vitest's worker support or a MessageChannel harness).

**Part B: document I/O, OCR, batch, zip**
- **M1-AC-14** [unit] Text: `redactText` replaces each enabled finding with `█` × grapheme count; the output contains none of the expected strings of `sample.txt` / `sample-en.txt`; disabled findings stay verbatim.
- **M1-AC-15** [unit] PDF text layer: `sample.pdf` and `sample-en.pdf` → read → detect → write; re-extracting the output with pdf.js (and `pdftotext` where available) yields **0** expected strings, the extracted output contains `█`, and recall on the extracted text is ≥ 24/25 (CZ) and ≥ 19/20 (EN).
- **M1-AC-16** [unit] DOCX: same for `sample.docx` / `sample-en.docx`, re-extracting the text of every `*.xml`/`*.rels` part of the output zip; 0 expected strings; a value split across two runs is redacted.
- **M1-AC-17** [unit] Scan: `sample-scan.pdf` with the `ces` host OCR → ≥ 23/25 (≥ 90 %) expected items covered; the output re-OCRed independently and its text layer both contain **0** expected strings; `scanPages` lists both pages. (Tagged slow, ≤ 60 s.)
- **M1-AC-18** [unit] Fail closed: an encrypted PDF, a PDF > 50 MB (synthetic), a DOCX with an embedded object, and a forced `PdfVerifyError` each end in status `error` with a localized message key, and no blob is produced.
- **M1-AC-19** [unit] Input gate: `.doc`, `.xlsx`, `.png`, a `.pdf`-named ZIP and a 21st file are rejected with distinct message keys before any parsing.
- **M1-AC-20** [unit] `replacements.ts`: toggled-off findings produce no replacement; manual findings are included; overlapping inputs produce non-overlapping sorted replacements. Ranges separated only by whitespace (newlines included) merge, and a merged range stays one replacement across `\n` (ADR 0004: no 1–2-char verify needle like `1.`).
- **M1-AC-21** [unit] Batch (read → detect → write per file, then `outputName` + `zipResults`, as the app does): 3 inputs (`sample.pdf`, `sample.docx`, `sample-en.pdf`) produce a zip with exactly 3 entries with the documented names (`sample_zacerneno.pdf`, `sample_zacerneno.docx`, `sample-en_zacerneno.pdf`); a failing 4th file is reported and left out of the zip; duplicate names get `-2`.

**Part C: UI, review, offline/CSP, deploy**
- **M1-AC-22** [e2e] Paste `sample.txt` → the findings list shows ≥ 24 items → **Kopírovat** puts redacted text on the clipboard and **Stáhnout** downloads a `.txt`; neither contains any expected string.
- **M1-AC-23** [e2e] Upload `sample.pdf` → review → download; the downloaded PDF re-extracted (pdf.js in the test) contains 0 expected strings. Same for `sample.docx` and `sample-scan.pdf` (scan: ≥ 90 % items in the list).
- **M1-AC-24** [e2e] Toggle off the finding "Kuřimi" → the downloaded output contains "Kuřimi"; toggle it back on → it does not.
- **M1-AC-25** [e2e] Select the word "zahrada" in the preview → **Začernit výběr** → the list gains a manual finding and the output contains no "zahrada".
- **M1-AC-26** [e2e] Batch upload of 3 files → each can be reviewed → **Stáhnout vše** downloads a zip with 3 entries, each with 0 expected strings.
- **M1-AC-27** [e2e] Privacy: across AC-22..26 every request the page, its workers and the SW make goes to the test origin (Playwright `page.on('request')` + `context.on('request')`); 0 requests to any other origin.
- **M1-AC-28** [e2e] CSP: the served headers equal the CSP in §3; 0 `securitypolicyviolation` events and 0 CSP console errors during AC-22..26.
- **M1-AC-29** [e2e] Offline: after one full load, `context.setOffline(true)` + reload → paste text and redact a PDF and a scan successfully.
- **M1-AC-30** [e2e] i18n: Czech ALWAYS by default (owner decision, also for an en-GB browser); English only via the switch; the switch persists across reloads; **[unit]** `strings.cs.ts` and `strings.en.ts` have identical key sets.
- **M1-AC-31** [e2e] An English document is auto-detected as `en` (UK/US rules run, the badge shows EN); switching the language to `cs` re-runs detection and keeps manual findings.
- **M1-AC-32** [e2e] Keyboard only: reach the list, toggle a finding with Space, jump to the preview with Enter, trigger the download; focus is visible on each step.
- **M1-AC-33** [e2e] Storage hygiene: after AC-22..26, `localStorage` holds only the language key, IndexedDB has no databases, and Cache Storage holds only same-origin static asset URLs (no `blob:`, no document data).
- **M1-AC-34** [e2e] Busy states: during model loading a progress indicator with a percentage is shown, and during OCR "Strana x / y"; errors from AC-18 show the localized message.
- **M1-AC-35** [unit] `npm run check:dist` passes on the build: no file > 25 MB, no `ort-wasm*`, `model_q4e.onnx` and `ces.traineddata` present with lock-file hashes.
- **M1-AC-36** [manual] `npm run deploy` publishes to `pruh-engine.kryhut.dev`; `curl -sI` shows the CSP and `X-Robots-Tag: noindex`; on the live site the AC-22 flow works with DevTools showing only same-origin requests.
- **M1-AC-37** [unit] (owner decision Q3, part B) English scans: `eng.traineddata` is self-hosted (pinned in `assets.lock.json`, checked by AC-12/AC-35). OCR runs with `ces+eng`, unless the user picked one language, then that one only. Fixture `sample-en-scan.pdf` (generated like the CZ scan): ≥ 18/20 (90 %) expected items covered, 0 expected strings in the re-OCRed output and its text layer. AC-17 (CZ scan ≥ 23/25) must still pass with `ces+eng`. (Tagged slow.)

### 9. Implementation split (stacked branches)
- **A** (`feat/<card>-core`): AC-01…13. Project scaffold (Vite+TS, vitest, eslint, Playwright config), `src/detect/*`, `src/worker/*`, `scripts/fetch-assets.mjs` + `assets.lock.json`, `scripts/gen-fixtures.mjs` + committed fixtures (CZ text/PDF/DOCX/scan, EN text/PDF/DOCX, control), the `spike/` folder removed, rules ported from `spike/rules.mjs` with fixes (p. č., anchored signing date, blank-line clip).
- **B** (`feat/<card>-io`, on A): AC-14…21 and AC-37. `src/io/*`, vitest Node setup (jsdom DOMParser, @napi-rs/canvas factory, `file:` fetch).
- **C** (`feat/<card>-ui`, on B): AC-22…36. `src/ui/*`, `src/sw.ts`, `public/_headers`, manifest, `wrangler.jsonc`, `scripts/check-dist.mjs`, `docs/M1-manual-checks.md`, staging deploy (Q8).

### 10. Open questions — ANSWERED 2026-12-26 (Q3 yes, Q8 maintainer deploys, all others default)
- **Q1** Scope size: English rules + sample cost ~60 lines in the spike and measured 20/20, so M1 stays as is. *Fallback if part A overruns:* move NI/SSN/UK postcode/US ZIP to M2 and keep IBAN + card + `+` phone + English UI in M1.
- **Q2** Redacted text in PDFs: `█` per character, so the bar width ≈ the original width (inherent to layout-preserving redaction). *Default:* accept; no fixed-width option in M1.
- **Q3** English scans: `eng.traineddata` adds 4.1 MB. **ANSWERED (owner): yes, in M1** → M1-AC-37.
- **Q4** PDF preview: extracted text, not page renders. *Default:* text in M1; `openPdfPreview` page view in M2. **DELIVERED (owner request, 2026-12-27)** → M2-AC-01…03.
- **Q5** First-visit size ≈ 33 MB. *Default:* precache shell + model; lazy-cache OCR and pdf.js assets on first use.
- **Q6** Output file names `<base>_zacerneno.<ext>` / `<base>_redacted.<ext>`. *Default:* as stated.
- **Q7** "Powered by newmean.ai" credit (requested, not required by the licence). *Default:* yes, on the About/licences panel together with the Apache-2.0 notices of `@newmean-ai/pii`, `@doccloak/core`, tesseract.js, pdf.js and the Liberation fonts (OFL).
- **Q8** Staging deploy needs Cloudflare credentials. **ANSWERED (owner): the maintainer deploys** with `CLOUDFLARE_API_TOKEN`; `npm run deploy` is prepared and AC-36 is checked after the deploy.
- **Q9** PDF metadata: DocCloak drops annotations, forms, bookmarks, attachments and XMP, and sets the dates to 2000-01-01. *Default:* accept and mention it in the UI help text.

### 11. Rejected alternatives
DocCloak NER providers (83–343 MB, owner veto); pii `regex: true` (more over-masking, no Czech); onnxruntime engine (2.4 MB extra, the builtin engine is faster); Git LFS / committed binaries / runtime CDN fetch (ADR 0002); one worker doing everything with a DOM shim (ADR 0003); a UI framework (owner decision); Workbox (a hand-written SW of ~80 lines is enough); "model wins" overlap voting (ADR 0001); clipping a trailing "noise"/list-marker line from model spans, with or without a checksum test (ADR 0004: three variants each leaked a wrapped tail).

### 12. M2 additions (page view and solid bars for scans)
- **M2-AC-01** [unit, slow] `sample-scan.pdf`: in the output page image every found expected value's box is ≥ 95 % black pixels (solid marker bars on the value's ink, no paper-colour cover, no label); a rectangle drawn by hand is ≥ 99 % black and white without it; the text layer and a re-OCR of the output hold 0 expected strings.
- **M2-AC-02** [e2e] For a PDF the review shows the rendered pages with the bars the output will paint (Stránky is the default; a Stránky / Text switch reaches the text preview). A click on a bar uncovers the value and unticks its row.
- **M2-AC-03** [e2e] "Skrýt oblast" starts draw mode (Esc cancels, touch drag works); a dragged rectangle is listed as "Ručně skrytá oblast · strana N" with a remove button and is black in the downloaded PDF.
