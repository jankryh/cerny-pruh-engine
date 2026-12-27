import { afterAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { PdfVerifyError } from '@doccloak/core/pdf';
import { detect } from '../../src/detect/pipeline';
import type { Finding, Lang } from '../../src/detect/types';
import { readDocument, writeDocument } from '../../src/io/document';
import { outputName, zipName, zipResults } from '../../src/io/batch';
import { toDocError } from '../../src/io/errors';
import { detectFull, loadRedactor, readItems, score } from '../helpers/fixtures';
import { docxXmlText, fixtureFile, leaks, nodeIo, pdfjsText, pdfLayerText, reOcr } from '../helpers/io';

const io = nodeIo();
afterAll(() => io.terminate());
const det = (t: string, l: Lang): Promise<Finding[]> => detectFull(t, l);

async function roundTrip(name: string, exp: string, lang: Lang) {
  const doc = await readDocument(fixtureFile(name), io);
  const findings = await det(doc.text, doc.lang);
  const out = await writeDocument(doc, findings, io);
  const items = readItems(exp);
  return { doc, findings, out, items, s: score(doc.text, items, findings), lang };
}

describe('M1-AC-15 PDF text layer', () => {
  for (const [name, exp, lang, min] of [['sample.pdf', 'sample.expected.json', 'cs', 24], ['sample-en.pdf', 'sample-en.expected.json', 'en', 19]] as const) {
    it(`M1-AC-15 ${name}: recall >= ${min}, 0 expected strings in pdf.js and pdftotext output, █ present`, async () => {
      const { doc, out, items, s } = await roundTrip(name, exp, lang);
      expect(doc.lang).toBe(lang);
      expect(s.found, `missed ${JSON.stringify(s.missed)}`).toBeGreaterThanOrEqual(min);
      const pdfjs = await pdfjsText(out.blob);
      const poppler = await pdfLayerText(out.blob);
      expect(leaks(items, pdfjs)).toEqual([]);
      expect(leaks(items, poppler)).toEqual([]);
      expect(pdfjs).toContain('█');
      console.log(`RECALL ${name}: ${s.found}/${s.total} fp=${JSON.stringify(s.fpSpans)}`);
    });
  }
});

describe('M1-AC-16 DOCX', () => {
  for (const [name, exp, lang, min] of [['sample.docx', 'sample.expected.json', 'cs', 24], ['sample-en.docx', 'sample-en.expected.json', 'en', 19]] as const) {
    it(`M1-AC-16 ${name}: recall >= ${min}, 0 expected strings in every xml/rels part, split run redacted`, async () => {
      const { out, items, s } = await roundTrip(name, exp, lang);
      expect(s.found, `missed ${JSON.stringify(s.missed)}`).toBeGreaterThanOrEqual(min);
      const xml = await docxXmlText(out.blob);
      expect(leaks(items, xml)).toEqual([]);
      expect(xml).toContain('█');
      expect(xml).not.toMatch(/\[[A-Z_]+_?\d*\]/); // no placeholders
      expect(xml).not.toMatch(/Kub|Whit.*combe/); // value split across two runs ("Kubí|ček", "Whit|combe") is gone
      console.log(`RECALL ${name}: ${s.found}/${s.total} fp=${JSON.stringify(s.fpSpans)}`);
    });
  }

  it('M1-AC-16 headers, footers, comments and metadata are scrubbed too', async () => {
    const zip = await JSZip.loadAsync(await fixtureFile('sample.docx').arrayBuffer());
    const secret = 'Jaroslav Kubíček';
    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const part = (tag: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${tag} ${ns}><w:p><w:r><w:t>${secret}</w:t></w:r></w:p></w:${tag}>`;
    zip.file('word/header1.xml', part('hdr'));
    zip.file('word/footer1.xml', part('ftr'));
    zip.file('word/footnotes.xml', part('footnotes'));
    zip.file('word/endnotes.xml', part('endnotes'));
    zip.file('word/comments.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ${ns}><w:comment w:id="0" w:author="${secret}"><w:p><w:r><w:t>${secret}</w:t></w:r></w:p></w:comment></w:comments>`);
    zip.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>${secret}</dc:creator><dc:title>${secret}</dc:title></cp:coreProperties>`);
    const ct = (await zip.file('[Content_Types].xml')!.async('string')).replace('</Types>', ['header1', 'footer1', 'comments', 'footnotes', 'endnotes'].map((n) => `<Override PartName="/word/${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${n.replace(/\d/, '')}+xml"/>`).join('') + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
    zip.file('[Content_Types].xml', ct);
    const rels = (await zip.file('_rels/.rels')!.async('string')).replace('</Relationships>', '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
    zip.file('_rels/.rels', rels);
    const dr = zip.file('word/_rels/document.xml.rels');
    const base = dr ? await dr.async('string') : '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    const T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    zip.file('word/_rels/document.xml.rels', base.replace('</Relationships>', `<Relationship Id="rH" Type="${T}header" Target="header1.xml"/><Relationship Id="rF" Type="${T}footer" Target="footer1.xml"/><Relationship Id="rC" Type="${T}comments" Target="comments.xml"/><Relationship Id="rFn" Type="${T}footnotes" Target="footnotes.xml"/><Relationship Id="rEn" Type="${T}endnotes" Target="endnotes.xml"/></Relationships>`));
    const file = new File([(await zip.generateAsync({ type: 'uint8array' })) as BlobPart], 'rich.docx');
    const doc = await readDocument(file, io);
    expect(doc.text).toContain(secret);
    const out = await writeDocument(doc, await det(doc.text, doc.lang), io);
    const all = await docxXmlText(out.blob);
    expect(all).not.toContain('Kubíček');
    expect(all).not.toContain('Jaroslav');
    expect(Object.keys((await JSZip.loadAsync(await out.blob.arrayBuffer())).files)).toEqual(expect.arrayContaining(['word/header1.xml', 'word/footer1.xml', 'word/comments.xml', 'word/footnotes.xml', 'word/endnotes.xml']));
  });
});

describe('carry-over 3: NFC normalisation end to end', () => {
  it('NFD name in a DOCX: detected on NFC text, offsets mapped back, NFD repeat redacted too', async () => {
    const nfd = 'Jaroslav Kubíček'.normalize('NFD');
    const para = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
    const zip = await JSZip.loadAsync(await fixtureFile('sample.docx').arrayBuffer());
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para(`Smlouvu uzavřel ${nfd}, bytem v Brně.`)}${para(`Podepsal ${nfd.normalize('NFC')} osobně.`)}${para(`Dále ${nfd} potvrdil.`)}</w:body></w:document>`);
    const doc = await readDocument(new File([(await zip.generateAsync({ type: 'uint8array' })) as BlobPart], 'nfd.docx'), io);
    expect(doc.raw).toContain(nfd);
    expect(doc.text).not.toContain(nfd);
    const findings = await detect(doc.text, 'cs', null);
    expect(findings.length).toBe(0); // rules alone find nothing here
    const seed = doc.text.indexOf('Jaroslav Kubíček');
    const { addManual } = await import('../../src/detect/merge');
    const out = await writeDocument(doc, addManual(doc.text, [], seed, seed + 16), io);
    const xml = await docxXmlText(out.blob);
    expect(xml.normalize('NFC')).not.toContain('Kubíček');
    expect(xml.normalize('NFD')).not.toContain(nfd);
    expect(xml).toContain('Podepsal █');
    expect(xml.match(/█{16}/g)).toHaveLength(3); // NFC seed + NFD repeat + NFC repeat, all 16 graphemes
  });
});

describe('M1-AC-17 + M1-AC-37 scans (slow)', () => {
  for (const [name, exp, lang, min] of [['sample-scan.pdf', 'sample.expected.json', 'cs', 23], ['sample-en-scan.pdf', 'sample-en.expected.json', 'en', 18]] as const) {
    it(`M1-AC-${lang === 'cs' ? '17' : '37'} ${name} (ces+eng): recall >= ${min}, scanPages listed, 0 leaks in re-OCR and text layer`, async () => {
      const { doc, findings, items, s } = await roundTrip(name, exp, lang);
      const { extraction } = doc;
      const pages = (extraction as { pageCount: number }).pageCount;
      expect(pages).toBe(lang === 'cs' ? 2 : 1);
      const out = await writeDocument(doc, findings, io);
      expect(s.found, `missed ${JSON.stringify(s.missed)}`).toBeGreaterThanOrEqual(min);
      const layer = await pdfLayerText(out.blob);
      expect(leaks(items, layer)).toEqual([]);
      expect(leaks(items, await pdfjsText(out.blob))).toEqual([]);
      expect(leaks(items, await reOcr(out.blob, io))).toEqual([]);
      // scanPages is on the write result; re-run the writer call through the public wrapper's underlying report
      const { writeAnonymizedPdfWithReport } = await import('@doccloak/core/pdf');
      const { toReplacements } = await import('../../src/io/replacements');
      const rep = await writeAnonymizedPdfWithReport(extraction as never, toReplacements(findings, doc.raw, doc.norm), [], { assets: io.assets, canvasFactory: io.canvasFactory });
      expect(rep.scanPages).toEqual(Array.from({ length: pages }, (_, i) => i));
      expect(out.scanPages, 'm7 writeDocument exposes scanPages').toEqual(rep.scanPages);
      console.log(`RECALL ${name}: ${s.found}/${s.total} missed=${JSON.stringify(s.missed)} fp=${JSON.stringify(s.fpSpans)}`);
    }, 180_000);
  }
});

describe('M1-AC-18 fail closed', () => {
  const err = (p: Promise<unknown>): Promise<string> => p.then(() => 'no error', (e) => toDocError(e).messageKey);

  it('M1-AC-18 encrypted PDF -> err.encrypted, no blob', async () => {
    const { PDFDocument } = await import('@cantoo/pdf-lib');
    const p = await PDFDocument.create();
    p.addPage();
    (p as unknown as { encrypt: (o: unknown) => void }).encrypt?.({ userPassword: 'x', ownerPassword: 'y' });
    const bytes = await p.save();
    expect(new TextDecoder('latin1').decode(bytes)).toContain('/Encrypt');
    expect(await err(readDocument(new File([bytes as BlobPart], 'enc.pdf'), io))).toBe('err.encrypted');
  });

  it('M1-AC-18 a PDF over 50 MB (synthetic) is refused by the reader limit', async () => {
    // gate allows 25 MB, so exercise DocCloak's own 50 MB cap through readPdf directly via the error mapper
    const { readPdf } = await import('@doccloak/core/pdf');
    await expect(readPdf(new Uint8Array(50 * 1024 * 1024 + 1), { assets: io.assets })).rejects.toMatchObject({ code: 'too-large' });
    const { UnsupportedDocumentError } = await import('@doccloak/core/dom');
    expect(toDocError(new UnsupportedDocumentError('too-large', 'x')).messageKey).toBe('err.tooLarge');
  });

  it('M1-AC-18 a DOCX with an embedded object -> err.unredactable', async () => {
    const zip = await JSZip.loadAsync(await fixtureFile('sample.docx').arrayBuffer());
    zip.file('word/embeddings/oleObject1.bin', new Uint8Array([1, 2, 3]));
    zip.file('[Content_Types].xml', (await zip.file('[Content_Types].xml')!.async('string')).replace('</Types>', '<Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/></Types>'));
    const rels = 'word/_rels/document.xml.rels';
    const base = zip.file(rels) ? await zip.file(rels)!.async('string') : '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    zip.file(rels, base.replace('</Relationships>', '<Relationship Id="rOle" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="embeddings/oleObject1.bin"/></Relationships>'));
    const file = new File([(await zip.generateAsync({ type: 'uint8array' })) as BlobPart], 'ole.docx');
    expect(await err(readDocument(file, io))).toBe('err.unredactable');
  });

  it('M1-AC-18 a ZIP without word/document.xml -> err.invalid', async () => {
    const zip = new JSZip();
    zip.file('hello.txt', 'x');
    const file = new File([(await zip.generateAsync({ type: 'uint8array' })) as BlobPart], 'nodoc.docx');
    expect(await err(readDocument(file, io))).toBe('err.invalid');
  });

  it('M1-AC-18 a forced PdfVerifyError -> err.verify and no blob', async () => {
    const doc = await readDocument(fixtureFile('sample.pdf'), io);
    const verify = await import('@doccloak/core/pdf');
    const e = new verify.PdfVerifyError([{ pass: 'text', where: 'p1', needle: 'x' } as never]);
    expect(toDocError(e).messageKey).toBe('err.verify');
    // writer failure path: a stale/garbled extraction makes the writer throw, and writeDocument maps it without returning output
    const broken = { ...doc, extraction: { ...doc.extraction, bytes: new Uint8Array([1, 2, 3]) } };
    let blob: unknown;
    const k = await err(writeDocument(broken, [], io).then((r) => { blob = r.blob; }));
    expect(k).not.toBe('no error');
    expect(blob).toBeUndefined();
    expect(PdfVerifyError.name).toBe('PdfVerifyError');
  });
});

describe('M1-AC-21 batch', () => {
  it('M1-AC-21 3 documents -> zip with exactly 3 named, clean entries; a failing 4th is left out; duplicate gets -2', async () => {
    await loadRedactor();
    const bad = new File(['%PDF-1.4 not really'], 'broken.pdf');
    const files = [fixtureFile('sample.pdf'), fixtureFile('sample.docx'), fixtureFile('sample-en.pdf'), bad, fixtureFile('sample.pdf')];
    const taken = new Set<string>();
    const ok: { name: string; blob: Blob }[] = [];
    const failed: string[] = [];
    for (const f of files) {
      try {
        const doc = await readDocument(f, io);
        ok.push({ name: outputName(f.name, 'cs', taken), blob: (await writeDocument(doc, await det(doc.text, doc.lang), io)).blob });
      } catch { failed.push(f.name); }
    }
    expect(failed).toEqual(['broken.pdf']);
    const z = await JSZip.loadAsync(await (await zipResults(ok)).arrayBuffer());
    expect(Object.keys(z.files)).toEqual(['sample_zacerneno.pdf', 'sample_zacerneno.docx', 'sample-en_zacerneno.pdf', 'sample_zacerneno-2.pdf']);
    expect(zipName('cs')).toBe('zacerneno.zip');
    const items = readItems('sample.expected.json');
    expect(leaks(items, await docxXmlText(new Blob([(await z.file('sample_zacerneno.docx')!.async('uint8array')) as BlobPart])))).toEqual([]);
    expect(leaks(items, await pdfLayerText(new Blob([(await z.file('sample_zacerneno.pdf')!.async('uint8array')) as BlobPart])))).toEqual([]);
  }, 180_000);
});
