import type { PdfAssetPaths } from '@doccloak/core/pdf';

export interface OcrAssetPaths { workerPath: string; corePath: string; langPath: string }
export interface AssetPaths { pdf: PdfAssetPaths; ocr: OcrAssetPaths; modelUrl: string }

/** Throws unless every URL is on `origin`. Privacy rule: no runtime request may leave the origin (tesseract.js and pii default to CDNs). */
export function assertSameOrigin(urls: string[], origin: string): void {
  for (const u of urls) {
    if (new URL(u, origin).origin !== new URL(origin).origin) throw new Error(`asset URL is not same-origin: ${u}`);
  }
}

/** All runtime asset locations, absolute and same-origin (tesseract.js treats a relative langPath as a cache key, not a URL). */
export function assetPaths(origin: string, base = '/'): AssetPaths {
  const b = new URL(base, origin).href;
  const paths: AssetPaths = {
    pdf: { pdfjsWorkerUrl: `${b}pdfjs/pdf.worker.mjs`, cMapUrl: `${b}pdfjs/cmaps/`, standardFontDataUrl: `${b}pdfjs/standard_fonts/`, fontsUrl: `${b}fonts/liberation/` },
    ocr: { workerPath: `${b}tesseract/worker.min.js`, corePath: `${b}tesseract/`, langPath: `${b}tesseract/` },
    modelUrl: `${b}model/`,
  };
  assertSameOrigin([...Object.values(paths.pdf), ...Object.values(paths.ocr), paths.modelUrl], origin);
  return paths;
}
