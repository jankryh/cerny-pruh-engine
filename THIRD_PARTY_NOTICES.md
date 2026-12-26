# Third-party notices / Oznámení o třetích stranách

This app bundles the following open-source components (shipped in `dist/`). Each keeps its own licence.
Aplikace obsahuje níže uvedené open-source komponenty; každá zůstává pod svou licencí.

| Component | Use | Licence | Link |
|---|---|---|---|
| @newmean-ai/pii + its model (Powered by newmean.ai) | PII detection model | Apache-2.0 | https://www.npmjs.com/package/@newmean-ai/pii |
| @doccloak/core | PDF / DOCX redaction | Apache-2.0 | https://www.npmjs.com/package/@doccloak/core |
| pdf.js (pdfjs-dist) | PDF text extraction | Apache-2.0 | https://github.com/mozilla/pdf.js |
| tesseract.js + `ces` / `eng` traineddata | OCR of scans | Apache-2.0 | https://github.com/naptha/tesseract.js , https://github.com/tesseract-ocr/tessdata |
| onnxruntime-web | ONNX inference runtime (`dist/assets/onnxruntime-*.js`, `wasm-*.js`) | MIT | https://github.com/microsoft/onnxruntime |
| jszip | DOCX (zip) handling | MIT OR GPL-3.0-or-later (used under MIT) | https://github.com/Stuk/jszip |
| @cantoo/pdf-lib, @cantoo/fontkit (bundled via @doccloak/core) | PDF writing, fonts | MIT | https://github.com/cantoo-scribe/pdf-lib , https://github.com/cantoo-scribe/fontkit |
| pako | zlib in JavaScript | MIT AND Zlib | https://github.com/nodeca/pako |
| cfb (via @doccloak/core; present in the bundle) | legacy Office container reading | Apache-2.0 | https://github.com/SheetJS/js-cfb |
| brotli, dfa, lie, immediate, setimmediate, readable-stream (transitive, via fontkit / jszip) | decompression, helpers | MIT | https://www.npmjs.com/ |
| Foxit fonts (`dist/pdfjs/standard_fonts`; licence = `LICENSE_FOXIT` shipped with pdfjs-dist) | PDF standard fonts | Foxit licence, see `LICENSE_FOXIT` | https://github.com/mozilla/pdf.js/blob/master/external/standard_fonts/LICENSE_FOXIT |
| Liberation fonts (used by the PDF output) | fonts | SIL OFL 1.1 | https://github.com/liberationfonts/liberation-fonts |
| Inter | UI font | SIL OFL 1.1 | https://github.com/rsms/inter |
| IBM Plex Mono | UI font | SIL OFL 1.1 | https://github.com/IBM/plex |

Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0 , SIL Open Font License 1.1: https://openfontlicense.org
