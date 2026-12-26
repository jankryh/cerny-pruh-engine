// Deterministic fixture generator: tests/fixtures/{sample,sample-en}.txt -> PDF (text layer), DOCX, and a scanned PDF (CZ and EN).
// Usage: npm run fixtures   (needs `pdftoppm` from poppler-utils for the scan variant)
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fontkit from '@cantoo/fontkit';
import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import JSZip from 'jszip';

const FIX = new URL('../tests/fixtures/', import.meta.url).pathname;
const FONT = new URL('../node_modules/@doccloak/core/fonts/liberation/LiberationSerif-Regular.ttf', import.meta.url).pathname;
const FIXED_DATE = new Date('2026-12-26T00:00:00Z');

const wrap = (line, n = 85) => {
  const out = [];
  let cur = '';
  for (const w of line.split(' ')) {
    if ((cur + ' ' + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  out.push(cur);
  return out;
};

async function makePdf(text) {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setCreationDate(FIXED_DATE);
  pdf.setModificationDate(FIXED_DATE);
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await readFile(FONT), { subset: true });
  let page;
  let y = 0;
  for (const l of text.split('\n').flatMap((l) => (l ? wrap(l) : ['']))) {
    if (!page || y < 60) { page = pdf.addPage([595, 842]); y = 790; }
    page.drawText(l, { x: 60, y, size: 10.5, font, color: rgb(0, 0, 0) });
    y -= 15;
  }
  return pdf.save({ useObjectStreams: false });
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// one paragraph per line; the first "Kubí|ček" / "Whit|combe" is split over two runs on purpose (exercises run merging)
const para = (l) => {
  const m = l.match(/^(.*?(?:Kubí|Whit))(c.*)$/);
  const runs = m ? [m[1], m[2]] : [l];
  return `<w:p>${runs.map((r) => `<w:r><w:t xml:space="preserve">${esc(r)}</w:t></w:r>`).join('')}</w:p>`;
};

async function makeDocx(text) {
  const zip = new JSZip();
  const opt = { date: FIXED_DATE, createFolders: false };
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>', opt);
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>', opt);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${text.split('\n').map(para).join('')}</w:body></w:document>`, opt);
  return zip.generateAsync({ type: 'nodebuffer', createFolders: false, compression: 'DEFLATE', compressionOptions: { level: 9 } });
}

// scan: rasterise at 150 dpi grayscale, embed the PNGs in an image-only PDF (no text layer)
async function makeScan(pdfBytes) {
  const dir = await mkdtemp(join(tmpdir(), 'scan-'));
  await writeFile(join(dir, 's.pdf'), pdfBytes);
  execFileSync('pdftoppm', ['-r', '150', '-gray', '-png', join(dir, 's.pdf'), join(dir, 'p')]);
  const scan = await PDFDocument.create({ updateMetadata: false });
  scan.setCreationDate(FIXED_DATE);
  scan.setModificationDate(FIXED_DATE);
  for (const f of (await readdir(dir)).filter((f) => /^p-\d+\.png$/.test(f)).sort()) {
    const img = await scan.embedPng(await readFile(join(dir, f)));
    scan.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  }
  return scan.save({ useObjectStreams: false });
}

for (const name of ['sample', 'sample-en']) {
  const text = (await readFile(`${FIX}${name}.txt`, 'utf8')).normalize('NFC');
  const pdf = await makePdf(text);
  await writeFile(`${FIX}${name}.pdf`, pdf);
  await writeFile(`${FIX}${name}.docx`, await makeDocx(text));
  await writeFile(`${FIX}${name}-scan.pdf`, await makeScan(pdf));
  console.log(`generated ${name}`);
}
