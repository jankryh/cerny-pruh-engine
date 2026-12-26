// Spike bundle probe: what the detection/document worker pulls in (browser build).
export { createRedactor } from "@newmean-ai/pii";
export { readPdf, writeAnonymizedPdfWithReport } from "@doccloak/core/pdf";
export { readDocx, writeAnonymizedDocxWithReport, recognizeCanvasLines } from "@doccloak/core/dom";
