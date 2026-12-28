# AGENTS.md

Source of truth for AI agents and humans working in this repo.

## Project
Browser-only redaction of personal data in Czech documents (text, PDF incl. scans, DOCX, batches). / Začernění osobních údajů v českých dokumentech přímo v prohlížeči.

## Stack
Vite + TypeScript (vanilla DOM, Web Worker), vitest, Playwright (Chromium). Detection: @newmean-ai/pii (self-hosted model) + own Czech rules. Documents: @doccloak/core (/pdf, /dom). Exact versions pinned. Hosting: Cloudflare Workers static assets, manual deploy.

## Commands
- Install: `npm ci` (tests also need `pdftotext` from poppler-utils)
- Build:   `npm run build`
- Test:    `npm test` (unit) and `npm run e2e` (Playwright)
- Lint:    `npm run lint`
- Fixtures: `npm run fixtures`
- Dist guard: `npm run check:dist`
- Deploy (manual, staging): `npm run deploy` (the maintainer deploys)
- **Gate (required before every handoff, same as CI):** `bash scripts/gate.sh` (lint, unit, build, e2e).
  With a scope list: `GATE_SCOPE=<file of globs> bash scripts/gate.sh` fails on files outside it.
- Lessons from past reviews: `docs/LESSONS.md` (read before planning or coding).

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
Do not copy code, texts or samples from other anonymisation tools; only original work and the listed open-source dependencies. Design tokens and fonts come from the maintainer's own pruh.kryhut.dev design. Sample documents are our own fictional ones in `tests/fixtures/`.

## Privacy
No runtime network requests except same-origin static assets; no analytics, no server, no restore/placeholder-map feature. Models and OCR data are self-hosted, never fetched from Hugging Face or CDNs at runtime.

## Git workflow
Push `feat/<id>-<slug>` branches to `origin` and open a PR; the owner merges. Public-repo hygiene: no `user:pw@host` or token-like literals, even in tests (`npm run lint` runs `scripts/check-no-url-credentials.sh`).
