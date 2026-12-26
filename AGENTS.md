# AGENTS.md

Source of truth for AI agents and humans working in this repo.

## Project
Browser-only redaction of personal data in Czech documents (text, PDF incl. scans, DOCX, batches). / Začernění osobních údajů v českých dokumentech přímo v prohlížeči.

## Stack
Vite + TypeScript (vanilla DOM, Web Worker), vitest, Playwright (Chromium). Detection: @newmean-ai/pii (self-hosted model) + own Czech rules. Documents: @doccloak/core (/pdf, /dom). Exact versions pinned. Hosting: Cloudflare Workers static assets, manual deploy.

## Commands
- Install: `npm ci`
- Build:   `npm run build`
- Test:    `npm test` (unit) and `npm run e2e` (Playwright)
- Lint:    `npm run lint`
- Fixtures: `npm run fixtures`
- Dist guard: `npm run check:dist`
- Deploy (manual, staging): `npm run deploy` (Hermes runs it on server2)

## Conventions
- Branches: `feat/<card-id>-<slug>`; never push to `main`; merge via PR by the owner only.
- Commits: Conventional Commits, English.
- Code, comments, commit messages in English; README and SPEC bilingual (cs + en).
- Every acceptance criterion in SPEC.md must have a test.
- No secrets in the repo.

## Layout
- `src/detect/` checksums, rules-cs, rules-en, rules-common, merge, lang, pipeline (pure, unit-tested)
- `src/worker/` detection Web Worker + message protocol
- `src/io/` DocCloak PDF/DOCX wrappers, OCR hook (tesseract `ces`/`eng`), replacements, batch/zip
- `src/ui/` vanilla DOM UI, `strings.cs.ts` / `strings.en.ts`
- `src/sw.ts`, `public/_headers`, `public/manifest.webmanifest`
- `scripts/` fetch-assets (SHA-pinned, prebuild), check-dist, gen-fixtures; `assets.lock.json`
- `tests/fixtures/` own fictional samples + `*.expected.json`; `tests/e2e/` Playwright
- `public/model/`, `public/tesseract/` are build-time downloads, git-ignored
## Clean-room rule
Never read, copy or port code, texts or sample files from `~/Projects/anonymizace/mirror` or `~/Projects/anonymizace/www` (third-party, no licence). Only design tokens from `~/Projects/anonymizace/vzhled/` may be reused. Sample documents are our own fictional ones in `tests/fixtures/`.

## Privacy
No runtime network requests except same-origin static assets; no analytics, no server, no restore/placeholder-map feature. Models and OCR data are self-hosted, never fetched from Hugging Face or CDNs at runtime.

## Git workflow on server2
Push `feat/<card-id>-<slug>` branches to `origin` (deploy key, no `gh` here) and return `pr_request` metadata (branch, title, body). Hermes opens the PR from the Mac. Public-repo hygiene: no `user:pw@host` or token-like literals, even in tests.