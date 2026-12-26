# Spike M1: detection quality, DocCloak round trips, asset sizes

**CZ shrnutí.** Měřeno 26. 12. 2026 na server2 (Fedora 45, x86_64, Node v26.12.1) na vlastních fiktivních vzorcích. Model `@newmean-ai/pii` large sám najde 20/25 položek české smlouvy a 16/20 anglické. S vlastními pravidly (a propagací nalezených hodnot) je to **25/25 a 20/20, s přesností 100 % / 99,0 % znaků**. Kontrolní text napsaný až po pravidlech dává 12/13 a jeden falešný nález: pravidla nejsou přeučená jen na vzorek, ale mají mezery. DocCloak u PDF s textovou vrstvou i u DOCX hodnoty opravdu odstraní (po znovuvytažení textu 0 úniků). Sken (PDF jen z obrázku) přes vlastní OCR s českými daty tesseractu: 23/25 hodnot přečteno doslovně, 2 e-maily OCR zkomolilo, ale i tak jsou začerněné. Opětovné OCR výstupu i jeho textová vrstva: 0 úniků. Každý runtime asset je pod 25 MB (největší je model se 15,5 MB). Do repa se nic velkého necommituje; stahuje se při buildu s pevnými SHA-256.

**EN summary.** Measured 2026-12-26 on server2 (Fedora 45, x86_64, Node v26.12.1) on our own fictional samples. The `@newmean-ai/pii` large model alone finds 20/25 items in the Czech contract and 16/20 in the English one. With our rules (plus propagation of found values) it reaches **25/25 and 20/20, at 100 % / 99.0 % character precision**. A control text written after the rules gives 12/13 with one false positive, so the rules are not just fitted to the sample, but they do have gaps. DocCloak removes values from text-layer PDFs and DOCX (0 leaks on re-extraction). The scan (image-only PDF) goes through a host OCR with Czech tesseract data: 23/25 values were read verbatim. OCR mangled 2 e-mails, which were still blacked out. Re-OCR of the output and its text layer: 0 leaks. Every runtime asset is under 25 MB (the largest is the 15.5 MB model). Nothing large is committed; assets are fetched at build time with pinned SHA-256.

## 1. Setup (exact versions)

| What | Version / hash |
|---|---|
| Node / npm | v26.12.1 / 11.20.0 |
| `@newmean-ai/pii` | 1.7.3 (exact), model release 1.1.0, size `large`, variant `q4e`, engine `builtin` |
| model file `onnx/model_q4e.onnx` | 15 492 704 B, sha256 `576a030d803517d21423a2dc97d7a83fcb68563eec768ee7fbb0d95da91def40` (matches the pin inside the package) |
| `tokenizer.web.json` | 810 589 B, sha256 `11838f41d00124e43170c8f4e6d025ac5ea301ffee40bc0508b1a412c4fbf11d` |
| `@doccloak/core` | 0.18.3 (exact); brings pdfjs-dist 6.3.289, tesseract.js 7.0.0, @cantoo/pdf-lib 2.11.1, jszip 3.10.1, onnxruntime-web 1.29.0 |
| Czech OCR data | `ces.traineddata` tessdata_fast (main): 3 795 684 B, sha256 `934bcaf97ef3348413263331131c9fa7f55f30db333c711929c124fb635f7e1b`; `@tesseract.js-data/ces@1.0.0` `4.0.0_best_int`: 4 342 164 B (2 225 029 B gz) |
| spike-only devDeps | jsdom 27.4.0 (DOMParser for DOCX in Node), esbuild 0.28.2 (bundle probe), @napi-rs/canvas 1.2.1 (comes with pdfjs-dist) |

The model was fetched once from `huggingface.co/newmean-ai/pii-large/resolve/v1.1.0/` into `spike/model/` (git-ignored) and loaded through `modelUrl` with a file-system `fetch`. **No network during the measurements.**

## 2. Commands

```bash
cd spike && npm ci                       # package.json pins exact versions
B=https://huggingface.co/newmean-ai/pii-large/resolve/v1.1.0
mkdir -p model/onnx && curl -sSfL -o model/tokenizer.web.json $B/tokenizer.web.json \
  && curl -sSfL -o model/onnx/model_q4e.onnx $B/onnx/model_q4e.onnx && sha256sum model/*.json model/onnx/*
mkdir -p tessdata/fast && curl -sSfL -o tessdata/fast/ces.traineddata \
  https://github.com/tesseract-ocr/tessdata_fast/raw/main/ces.traineddata
node gen-fixtures.mjs && SAMPLE=sample-en node gen-fixtures.mjs   # out/*.pdf, *.docx, sample-scan.pdf
DEBUG=1 node eval.mjs                                              > results.txt          # CZ sample
DEBUG=1 node eval.mjs ../tests/fixtures/sample-en.txt ../tests/fixtures/sample-en.expected.json > results-en.txt
DEBUG=1 node eval.mjs control.txt control.expected.json            > control-results.txt  # held-out CZ text
node pdf-roundtrip.mjs;  SAMPLE=sample-en node pdf-roundtrip.mjs   > pdf-results.txt
node docx-roundtrip.mjs; SAMPLE=sample-en node docx-roundtrip.mjs  > docx-results.txt
node scan-roundtrip.mjs fast; node scan-roundtrip.mjs bestint      > scan-results.txt
```

Raw outputs are committed next to the scripts (`spike/*results*.txt`).

**Metric.** An item counts as *found* only if **every** occurrence of its value is fully covered by the merged spans (spaces ignored). Span precision means a predicted span overlaps some expected occurrence. Character precision is the share of redacted non-space characters that belong to an expected occurrence.

## 3. Detection quality, per type

### 3.1 Czech sample (`tests/fixtures/sample.txt`, 25 items)

| type | model | rules (cs) | model + rules |
|---|---|---|---|
| name (3) | 3/3 | 0/3 | 3/3 |
| date_of_birth (2) | 2/2 | 2/2 | 2/2 |
| birth_number / rodné číslo (2) | 2/2 | 2/2 | 2/2 |
| address (2) | 2/2 | 2/2 | 2/2 |
| phone (3) | 3/3 | 3/3 | 3/3 |
| email (2) | 2/2 | 2/2 | 2/2 |
| bank_account (2) | 2/2 | 2/2 | 2/2 |
| ico (1) | 1/1 | 1/1 | 1/1 |
| company_seat (1) | 1/1 | 1/1 | 1/1 |
| parcel (2) | **0/2** | 2/2 | 2/2 |
| health (1) | **0/1** | 1/1 | 1/1 |
| relative (2) | 2/2 | 0/2 | 2/2 |
| signing_place (1) | **0/1** | 1/1 | 1/1 |
| signing_date (1) | **0/1** | 1/1 | 1/1 |
| **recall** | **20/25** | 20/25 | **25/25** |
| precision spans / chars | 25/25 / 100 % | 22/22 / 100 % | 30/30 / 100 % |

### 3.2 English sample (`tests/fixtures/sample-en.txt`, 20 items)

| type | model | rules (en + always) | model + rules | + propagation |
|---|---|---|---|---|
| name (2) | **1/2** (no 2nd "Emily Rose Carter" in signature: model tagged only "Rose Carter") | 0/2 | 1/2 | 2/2 |
| date_of_birth (2) | 2/2 | 2/2 | 2/2 | 2/2 |
| address (2) | 2/2 | 0/2 (postcode/ZIP part only) | 2/2 | 2/2 |
| ni_number (1) | 1/1 | 1/1 | 1/1 | 1/1 |
| phone (2) | 2/2 | 2/2 | 2/2 | 2/2 |
| email (2) | 2/2 | 2/2 | 2/2 | 2/2 |
| iban (2, GB + CZ) | 2/2 | 2/2 | 2/2 | 2/2 |
| ssn (1) | 1/1 | 1/1 | 1/1 | 1/1 |
| card (1) | 1/1 | 1/1 | 1/1 | 1/1 |
| health (1) | **0/1** | 1/1 | 1/1 | 1/1 |
| relative (2) | 2/2 | 0/2 | 2/2 | 2/2 |
| signing_place (1) | **0/1** | 1/1 | 1/1 | 1/1 |
| signing_date (1) | **0/1** | 1/1 | 1/1 | 1/1 |
| **recall** | **16/20** | 14/20 | 19/20 | **20/20** |
| precision spans / chars | 19/19 / 98.9 % | 18/18 / 100 % | 22/22 / 99.0 % | 22/22 / 99.0 % |

The 4 over-redacted characters: the model's CZ IBAN span ran over the line break into the next heading (`…6702\n\n1.`). Fix in part A: clip model spans at `\n\n`.
Running **all** rule sets (cs + en) on each sample produced no extra false positives (rules alone: 22/22 and 18/18 spans correct). That is the evidence that "always-on checksum rules + language rules" is safe.

### 3.3 Held-out Czech control (`spike/control.txt`, 13 items, written after the rules)

| | model | rules | model + rules |
|---|---|---|---|
| recall | 8/13 | 10/13 | **12/13** |
| precision spans | 8/8 | 10/11 | 12/13 |

- Miss: parcel written as `p. č. 512/3`. The rule only knows `parc. č.`; part A must also take `p. č.`, `parcela č.` and `pozemek č.`.
- False positive: `smlouva ze dne 3. 2. 2025`. The `dne <date>` rule is too broad; part A anchors it to the signing line (`V <place> dne <date>` / last 5 lines).
- The model missed the bank account written as `č. ú. 4829106702/0800` (rules caught it).

Conclusion: the model is strong on names, addresses, contact data and IDs (100 % precision on all three texts). It is blind to parcel numbers, health details and signing place/date. The rules close exactly those gaps. **Propagation** (redact every other exact occurrence of a found value) is needed for the 24/24 headline, because signature blocks repeat names.

## 4. DocCloak round trips

| Input | Read | Write | Re-extraction | Leaks |
|---|---|---|---|---|
| CZ text-layer PDF (2 pages) | `readPdf` 178 ms, all 25 values verbatim in `plainText` | `writeAnonymizedPdfWithReport` 140 ms, no warnings, no rasterised pages | `pdftotext` | **0/25** |
| EN text-layer PDF | 164 ms, 20/20 verbatim | ok | `pdftotext` | **0/20** |
| CZ DOCX (a name split across two `w:r` runs on purpose) | `readDocx` 2183 chars, unredactable [] | `writeAnonymizedDocxWithReport` warnings [] | all `*.xml`/`*.rels` parts, tags stripped | **0/25** |
| EN DOCX | ok | ok | same | **0/20** |
| CZ scan: image-only PDF (pdftoppm 200 dpi gray → PNG → PDF) | `readPdf` + host `recognizeText` (tesseract.js `ces` fast) **5.3 s** (best_int 6.7 s) for 2 pages | 1.8 s; both pages exported as `scanPages` (image + invisible text layer) | independent re-OCR (200 dpi, tesseract) **and** `pdftotext` of the invisible layer | **0/25** in both |

Findings that shape the spec:
1. **Replacement = `█` × length** works: DocCloak writes the replacement as real text. The page font lacks U+2588, so it falls back to the embedded Liberation face; all 12 Liberation faces have U+2588 (checked with fontkit). Visually these are solid black bars (checked on a 60 dpi render). On scans DocCloak paints a paper-coloured cover plus the replacement label; with `█` labels that renders as black bars too (visually checked).
2. **DocCloak's own OCR language map has no Czech** (`UI_LANG_TO_TESSERACT`: en, pl, de, fr, es, pt, sv, no). We **must** pass our own `recognizeText` (tesseract.js `createWorker('ces')` with self-hosted `langPath`/`corePath`/`workerPath`) instead of `recognizeCanvasLines(…, 'cs', …)`. This is about 25 lines, prototyped in `spike/scan-roundtrip.mjs`.
3. **OCR scan recall**: 23/25 values read verbatim. The 2 e-mails came out as `jaroslav.kubicek($example.com` / `marketa.holubova(©example.com` (fast) or `(wďexample.com` (best_int). An OCR-tolerant e-mail rule (`[©$@(]` in place of `@`) covered the fast variant. In the `best_int` reading the script reports `covered=true` for both garbled e-mails (the model span absorbed them). Expected strings in the output: **0**, so the "≥ 90 % on scan" target is met (23/25 = 92 % strict; 25/25 blacked out).
4. **Verify step is real.** In the first scan run (before the OCR-tolerant e-mail rule) DocCloak **refused to export** with `PdfVerifyError … needle: 'example.com'`: its layer-zero verification found an unredacted e-mail domain fragment. Fail-closed behaviour; the UI must show this error (B).
5. Node quirks (test harness only, not the browser): DOCX needs a DOMParser with `querySelector` (jsdom; xmldom fails). PDF raster needs a `canvasFactory` with `toPng`/`getImageData`, and `fetch` for `file:` URLs. Part B's vitest setup must provide these; the e2e path runs in real Chromium.
6. CSP-relevant: pdf.js 6 has no eval (`isEvalSupported` gone). The pii `builtin` engine compiles embedded WASM via `WebAssembly.instantiate` and needs `'wasm-unsafe-eval'`. tesseract.js creates its worker from a **blob: URL** by default (`workerBlobURL: true`); we pass `workerBlobURL: false` so `worker-src 'self'` suffices.

## 5. Asset sizes vs the 25 MB per-file limit (Cloudflare Workers static assets)

| Asset (served under dist/) | Raw | Notes |
|---|---|---|
| `model/onnx/model_q4e.onnx` (pii large) | **15.49 MB** | largest file; under 25 MB, **no sharding needed**. `q4` would be 20.69 MB, also under but larger; use `q4e` (package default) |
| `model/tokenizer.web.json` | 0.81 MB | |
| `tesseract/ces.traineddata` | 3.80 MB (fast) / 4.34 MB (best_int) | recommend **fast**: same 23/25, 1.4 s faster on 2 pages |
| `tesseract/eng.traineddata` (for EN scans, optional) | 4.11 MB (fast) | only if English scans are in scope (open question Q3) |
| tesseract-core `*.wasm` (simd-lstm, relaxedsimd-lstm, lstm fallback) | 2.86 MB each (+ ~3.9 MB `.wasm.js` glue each) | copy only the `-lstm` variants (OEM 1) |
| tesseract.js `worker.min.js` | 0.11 MB | |
| pdf.js `pdf.worker.min.mjs` | 1.27 MB | + cmaps 1.7 MB, standard_fonts 0.8 MB (many small files) |
| Liberation fonts (12 × ~0.36 MB) | 4.36 MB total | serve all 12: DocCloak picks the face by font style |
| JS bundle (pii + DocCloak pdf/dom, esbuild minified, split) | 2.11 MB raw / **0.84 MB gzip** | largest chunk 1.30 MB |
| onnxruntime-web `*.wasm` | 13.9–27.8 MB | **not shipped**: we use the pii `builtin` engine and do not import DocCloak's NER engine. Part C has a build check that no `ort-wasm*` file lands in dist/ (one file, `asyncify`, would even exceed 25 MB) |

**How binaries get into dist/ without git.** `scripts/fetch-assets.mjs` (part A) downloads the model + tokenizer from the immutable `resolve/v1.1.0` URL and `ces.traineddata` from a pinned tessdata_fast commit into `public/model/` and `public/tesseract/` (git-ignored). It checks each file against SHA-256 + byte size in `assets.lock.json` and fails the build on mismatch. It runs on `npm run build` (prebuild) and only re-downloads when missing or the hash differs. Files from node_modules (pdf.js worker/cmaps/fonts, tesseract core/worker, Liberation fonts) are copied by the same script. **Never fetched at runtime**: the app passes same-origin `modelUrl` / `langPath`, and the CSP blocks anything else.

First-visit download, total: about 15.5 (model) + 0.8 (tokenizer) + 3.8 (ces) + ~3.9 (one tesseract core `.wasm.js`, picked at runtime) + 1.3 (pdf worker) + up to 2.5 (cmaps/fonts, loaded per need) + up to 4.4 (Liberation, per face) + 0.9 (JS gzip) ≈ **≤ 33 MB**, cached by the service worker after that. Proposal: precache the shell + model; fetch OCR/PDF assets lazily on first PDF/scan (still same-origin) and cache them (open question Q5).

## 6. Not measured / assumptions

- Browser timing and memory were not measured (Node only). The DocCloak README reports ≈ 0.25 GB peak per OCR page in Chrome. Part C's e2e run is the first real browser measurement.
- The scan fixture is a clean synthetic raster (no skew or noise). Real phone scans will read worse; the 90 % target is set for this fixture only.
- `tessdata_best` (float model) crashed in Node (`missing function: _ZN9tesseract13DotProductSSEEPKfS1_i`); `fast` and `best_int` work. The browser build must use `fast` (or `best_int`); part B's e2e covers Chromium.
- The `DATE` / `HEALTH` triggers are small keyword lists. Health detection outside trigger phrases is a known gap (manual add in the review screen covers it).
