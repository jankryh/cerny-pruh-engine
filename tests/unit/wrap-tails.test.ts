import { afterAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { readDocument, writeDocument } from '../../src/io/document';
import { redactText } from '../../src/io/text';
import type { Lang } from '../../src/detect/types';
import { detectFull } from '../helpers/fixtures';
import { nodeIo, pdfLayerText } from '../helpers/io';

// ADR 0004: detection never drops content after a line break, so a wrapped tail is redacted (reviews B r1-r3).
const REPROS: [string, string, Lang][] = [
  ['telefon +420 604 218\n93', '93', 'cs'],
  ['Jaroslav Kubíček, trvale bytem Lipová\n12', '12', 'cs'],
  ['e-mail jana.mala@example.\ncz', 'cz', 'cs'],
  ['bytem Lipová\n12.', '12.', 'cs'],
  ['bytem Lipová\n12)', '12)', 'cs'],
  ['RČ 760512/123\n4.', '4.', 'cs'],
  ['číslo účtu 19-2000145399/\n800.', '800', 'cs'],
  ['telefon: +420 604 218\n\n93', '93', 'cs'],
  ['rodné číslo 120512/000\n4.', '4.', 'cs'],
  ['rodné číslo 120512/000\n4. Dále jen kupující', '4.', 'cs'],
  ['rodné číslo 120512/000\n\n4.', '4.', 'cs'],
  ['číslo karty 4000 0000 0000 006\n9.', '9.', 'cs'],
  ['card number 4000 0000 0000 006\n9.', '9.', 'en'],
];

describe('wrapped tails are redacted', () => {
  it.each(REPROS)('%j', async (text, tail, lang) => {
    expect(redactText(text, await detectFull(text, lang))).not.toContain(tail);
  });

  it('non-marker text after a valid IBAN stays visible', async () => {
    const a = 'IBAN CZ65 0800 0000 1920 0014 5399\nab';
    expect(redactText(a, await detectFull(a, 'cs'))).toContain('ab');
    const b = 'IBAN CZ65 0800 0000 1920 0014 5399\n1. Předmět';
    expect(redactText(b, await detectFull(b, 'cs'))).toContain('Předmět');
  });
});

const DOC = [
  'Kupující: Jaroslav Kubíček, rodné číslo 120512/000',
  '4. Dále jen kupující.',
  'Platba kartou 4000 0000 0000 006',
  '9. Cena je splatná ihned.',
  'IBAN CZ65 0800 0000 1920 0014 5399',
  '1. Předmět smlouvy',
  '1.1 Prodávající prodává.',
];

describe('end-to-end: wrapped tails after writeDocument + re-extraction', () => {
  const io = nodeIo();
  afterAll(() => io.terminate());

  const check = (t: string): void => {
    for (const v of ['120512/000', '4000 0000 0000 006', '0800 0000 1920']) expect(t).not.toContain(v);
    expect(t).not.toMatch(/^(4\.|9\.|1\.)\s/m);
    expect(t).toContain('1.1 Prodávající');
    expect(t).toContain('Předmět');
  };

  it('PDF (pdftotext)', async () => {
    const { PDFDocument, rgb } = await import('@cantoo/pdf-lib');
    const fontkit = (await import('@cantoo/fontkit')).default;
    const { readFileSync } = await import('node:fs');
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const font = await pdf.embedFont(readFileSync(new URL('../../node_modules/@doccloak/core/fonts/liberation/LiberationSerif-Regular.ttf', import.meta.url)), { subset: true });
    const page = pdf.addPage([595, 842]);
    DOC.forEach((l, i) => page.drawText(l, { x: 60, y: 790 - i * 15, size: 10.5, font, color: rgb(0, 0, 0) }));
    const doc = await readDocument(new File([(await pdf.save({ useObjectStreams: false })) as BlobPart], 'wrap.pdf'), io);
    const out = await writeDocument(doc, await detectFull(doc.text, doc.lang), io);
    check(await pdfLayerText(out.blob));
  }, 180_000);

  it('DOCX (document.xml text)', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${DOC.map((l) => `<w:p><w:r><w:t xml:space="preserve">${l}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
    const doc = await readDocument(new File([(await zip.generateAsync({ type: 'uint8array' })) as BlobPart], 'wrap.docx'), io);
    const out = await writeDocument(doc, await detectFull(doc.text, doc.lang), io);
    // paragraph breaks are lost by the tag strip: join with a newline per </w:p>
    const z = await JSZip.loadAsync(await out.blob.arrayBuffer());
    const xml = (await z.file('word/document.xml')!.async('string')).replace(/<\/w:p>/g, '\n');
    check(xml.replace(/<[^>]+>/g, ''));
  }, 180_000);
});
