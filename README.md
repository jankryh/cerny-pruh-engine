# Černý pruh engine

![Úvodní stránka / Home](docs/design/readme-home.png)

![Kontrola nálezů / Review screen](docs/design/readme-review.png)

## 🇨🇿 Česky
**Aplikace běží na [pruh.kryhut.dev](https://pruh.kryhut.dev).** Statická webová aplikace, která přímo v prohlížeči začerní osobní údaje v českých a anglických dokumentech (text, PDF včetně skenů, DOCX, dávky do zipu). Nic se nenahrává na server, po prvním načtení funguje i offline. Specifikace: [SPEC.md](SPEC.md), rozhodnutí: [docs/adr/](docs/adr/), ruční kontroly a nasazení: [docs/M1-manual-checks.md](docs/M1-manual-checks.md).

```sh
npm ci
npm run build && npm run preview   # http://localhost:4173
npm test && npm run e2e && npm run lint
npm run deploy                     # pruh.kryhut.dev (+ pruh-engine.kryhut.dev), vyžaduje CLOUDFLARE_API_TOKEN
```


### Omezení
- Číslo seznamu těsně za hodnotou (např. „1.“) může být začerněno také (přečernění). Zkontrolujte náhled.
- Velmi krátký ruční výběr, který se v PDF vyskytuje i jinde, nedá žádný výstup (fail closed) a vyzve vás, abyste výběr prodloužili nebo ho přepnuli.
- Otočené nebo nízkodpi skeny mohou přehlédnout řádky. Hlídejte upozornění o skenu a výsledek si prohlédněte.
- Číslo s neplatným kontrolním součtem může model přesto začernit.
- Jména se dohledávají i v jiných pádech (Novák → Novákovi, Kubíček → Kubíčkem), ale jen u slov aspoň o 4 písmenech kmene. Krátká jména (Eva, Malá) a nepravidelné tvary zkontrolujte v náhledu.
- U PDF ukazuje náhled stránky s černými pruhy (přepínač Stránky / Text); co se nepřečetlo (podpis, razítko), zakryjete ručně tažením obdélníku („Skrýt oblast“). Na skenu jsou pruhy plně černé přímo v obrázku.
- Skeny a PDF potřebují OCR a pdf.js, které se stáhnou až při prvním použití (asi 33 MB). Offline je skenování dostupné, až když jste aspoň jednou otevřeli sken online.

### Licence
MIT, viz [LICENSE](LICENSE). Použité knihovny a fonty: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## 🇬🇧 English
**Live at [pruh.kryhut.dev](https://pruh.kryhut.dev).** A static web app that blacks out personal data in Czech and English documents entirely in the browser (text, PDF incl. scans, DOCX, batches as a zip). Nothing is uploaded; after the first load it works offline. Spec: [SPEC.md](SPEC.md), decisions: [docs/adr/](docs/adr/), manual checks and deploy: [docs/M1-manual-checks.md](docs/M1-manual-checks.md).

```sh
npm ci
npm run build && npm run preview   # http://localhost:4173
npm test && npm run e2e && npm run lint
npm run deploy                     # pruh.kryhut.dev (+ pruh-engine.kryhut.dev), needs CLOUDFLARE_API_TOKEN
```

### Limits
- A list number right after a value (e.g. "1.") can be blacked out too (over-redaction). Check the preview.
- A very short manual selection that also appears elsewhere in a PDF gives no output (fail closed) and asks you to extend or toggle it.
- Rotated or low-dpi scans can miss lines. Watch the scan warning and inspect the result.
- A number with an invalid checksum may still be redacted by the model.
- Names are also found in other Czech grammatical cases (Novák → Novákovi, Kubíček → Kubíčkem), but only for words with a stem of at least 4 letters. Check short names (Eva, Malá) and irregular forms in the preview.
- For PDFs the preview shows the pages with the black bars (Pages / Text switch); anything not read (a signature, a stamp) you cover by dragging a rectangle (“Hide area”). On a scan the bars are solid black in the picture itself.
- Scans and PDFs need OCR and pdf.js, downloaded on first use (about 33 MB). Scanning works offline only after you have opened one scan online.

### License
MIT, see [LICENSE](LICENSE). Bundled libraries and fonts: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
