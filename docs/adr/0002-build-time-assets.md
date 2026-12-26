# ADR 0002: Large runtime assets are fetched at build time, pinned by SHA-256

Status: proposed (M1 spec) · Date: 2026-12-26

## Context
The model (15.5 MB), tokenizer (0.8 MB) and Czech OCR data (3.8 MB) must be served same-origin; the app must never fetch them from Hugging Face or a CDN at runtime. Cloudflare Workers static assets limit each file to 25 MB. AGENTS.md: no big binaries in git.

## Decision
`assets.lock.json` lists URL, byte size and SHA-256 for each external file (model `resolve/v1.1.0/onnx/model_q4e.onnx`, `tokenizer.web.json`, `ces.traineddata` from a pinned tessdata_fast commit (`87416418657359cb625c412a48b6e1d6d41c29bd`, `raw/<commit>/ces.traineddata`, sha256 `934bcaf9…7e1b`)). `scripts/fetch-assets.mjs` runs as `prebuild`. It downloads missing files into git-ignored `public/model/` and `public/tesseract/`, verifies size and hash (fails the build on mismatch) and copies the needed files from node_modules: pdf.js worker, cmaps and standard fonts; tesseract.js worker and `-lstm` cores; DocCloak Liberation fonts. `npm run check:dist` fails if any dist file is over 25 MB or any `ort-wasm*` file is present. At runtime the pii redactor gets `modelUrl: <origin>/model/` and `verify: true`.

## Consequences
+ No sharding needed: the largest file is 15.5 MB. Builds are reproducible offline once the cache is warm.
− The first build needs network access to huggingface.co and github.com.
Rejected: Git LFS (repo stays small, but deploy and CI need LFS); committing binaries (AGENTS.md); runtime fetch with SRI (privacy rule); the `q4` variant (20.7 MB, no measured gain).
