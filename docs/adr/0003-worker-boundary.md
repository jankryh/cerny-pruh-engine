# ADR 0003: Detection in a Web Worker, document I/O on the main thread

Status: proposed (M1 spec) · Date: 2026-12-26

## Context
The owner fixed "Web Worker for detection". DocCloak's DOCX reader and writer need `DOMParser`/`XMLSerializer`, which Web Workers do not have. The heavy parts of PDF and OCR already run in their own workers (the pdf.js worker and the tesseract.js worker). In the spike the DocCloak writer took 0.14 s per 2-page text PDF and 1.8 s per 2-page scan (Node).

## Decision
`src/worker/detect.worker.ts` owns the pii redactor and the rules. Its API is `detect(text, lang) → Finding[]` over `postMessage` (typed in `src/worker/protocol.ts`). The main thread runs `readPdf`/`readDocx`, OCR (via tesseract.js's own worker), the writers and zip, and sends only plain text to the detection worker.

## Consequences
+ DOCX works with no DOM shim; the code stays simple.
− The DocCloak PDF writer blocks the UI for about 2 s on a 2-page scan. The UI shows a busy state. If a real-browser measurement shows more than 5 s of jank on typical files, a later milestone moves PDF I/O into a second worker (pdf.js and OffscreenCanvas work in workers).
Rejected: everything in one worker plus a DOM shim (adds a jsdom-like dependency to the bundle); DocCloak's `serveEngine` worker protocol (it is built around DocCloak's own NER engine, which we do not use).
