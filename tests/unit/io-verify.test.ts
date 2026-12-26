import { afterAll, describe, expect, it, vi } from 'vitest';
import { readDocument, writeDocument } from '../../src/io/document';
import { fixtureFile, nodeIo } from '../helpers/io';

vi.mock('@doccloak/core/pdf', async (orig) => {
  const actual = await orig<typeof import('@doccloak/core/pdf')>();
  return { ...actual, writeAnonymizedPdfWithReport: vi.fn(actual.writeAnonymizedPdfWithReport) };
});
const pdf = await import('@doccloak/core/pdf');
const writer = vi.mocked(pdf.writeAnonymizedPdfWithReport);

const io = nodeIo();
afterAll(() => io.terminate());

describe('M1-AC-18 verify runs inside writeDocument', () => {
  it('a DocCloak verify failure -> err.verify and no blob', async () => {
    const doc = await readDocument(fixtureFile('sample.pdf'), io);
    writer.mockRejectedValueOnce(new pdf.PdfVerifyError([{ pass: 'text', where: 'p1', needle: 'x' } as never]));
    let blob: unknown;
    const e = await writeDocument(doc, [], io).then((r) => { blob = r.blob; }, (x: { messageKey: string }) => x);
    expect(e).toMatchObject({ messageKey: 'err.verify' });
    expect(blob).toBeUndefined();
  });
  it('the writer is never told to skip verification', async () => {
    const doc = await readDocument(fixtureFile('sample.pdf'), io);
    writer.mockClear();
    await writeDocument(doc, [], io);
    expect(writer).toHaveBeenCalledTimes(1);
    expect(writer.mock.calls[0]![3]).not.toHaveProperty('skipVerify');
  });
});
