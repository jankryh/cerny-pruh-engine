# Design pass: Swiss Precision

Screenshots made by `scripts/design-shots.mjs` (Playwright, Chromium, full page): `home|review|batch-1280.png` and `-390.png`.

Tokens, component CSS and the Inter / IBM Plex Mono fonts come from the maintainer's own design tokens (`src/ui/styles.css` is `vzhled.css` without the "Vrátit údaje" block, plus a small app layer at the end).

## Known differences to the previous pruh.kryhut.dev site

- **Review preview is the extracted text, not page images.** The original shows rendered pages with a Stránky/Text toggle and drag-to-cover on the page; ours is a serif text "page" only (SPEC Q4). So no toggle and no page rectangles.
- **No "Kam dokument pošlete" purpose select, no uncertain (red-outlined) bars, no signature/stamp warning box, no "Na co se při kontrole dívat" links.** These are features the engine does not have (function stays as is).
- **Home has no "Režim bez internetu" link** (the app works offline by itself, there is no separate mode) and the benefit texts are our own.
- **Návod is a short in-page view** (hash `#navod`), not the full guide with table of contents and licence table.
- **Model status** is a slim mono strip under the header (the original has none); it shows a progress bar while the model loads.
- **Language switch** is a CS/EN segmented control inside the nav (the original has no language switch).
- **Panel category rows** show "distinct values / occurrences×" (e.g. `5 / 8×`) and a chevron that unfolds the values with their own checkboxes. The original shows occurrence counts only.
- **"Kopírovat"** (text only) sits in the panel footer under the download button and is gated by the same checkbox.
- Sample card uses our own fictional data, so bar widths differ from the original.
- Panel is pinned below the header and fills the viewport (scrollable list, always-visible footer). A list longer than the panel scrolls inside it; a shadow above the footer is the scroll cue and the end of the list has 48 px bottom padding.
- At 390 px the panel stays below the preview; a sticky `.dolu` bar ("Nálezy a stažení") jumps to it.
- `playwright.config.ts` no longer reuses a running server outside CI: kill any old `:4173` preview before `npm run e2e`.

`readme-home.png` and `readme-review.png` (1440 px wide, top of the page) are the screenshots shown in the root README.
