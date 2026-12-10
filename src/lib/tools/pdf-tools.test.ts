import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { extractPages, imagesToPdf, mergePdfs, pageCount, parseRanges, pdfName, rotatePages, splitEveryPage, stampSignature } from './pdf-tools';

async function pdfWith(n: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < n; i++) doc.addPage([200 + i, 300]);
  return doc.save();
}

// 1×1 PNG (red pixel).
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

describe('PDF toolkit (owner, 2026-12-10)', () => {
  it('reads page ranges', () => {
    expect(parseRanges('1-3, 5, 8-', 9)).toEqual([0, 1, 2, 4, 7, 8]);
    expect(parseRanges(' 2 ', 3)).toEqual([1]);
    for (const bad of ['', '0', '10', '3-1', 'a', '1-10', '-']) expect(parseRanges(bad, 9)).toBeNull();
    // Empty parts between commas are ignored.
    expect(parseRanges('1,,2', 9)).toEqual([0, 1]);
  });

  it('merges, extracts, splits and rotates', async () => {
    const merged = await mergePdfs([await pdfWith(2), await pdfWith(3)]);
    expect(await pageCount(merged)).toBe(5);
    const picked = await extractPages(merged, [4, 0]);
    const doc = await PDFDocument.load(picked);
    expect(doc.getPages().map((p) => p.getWidth())).toEqual([202, 200]);
    expect(await splitEveryPage(await pdfWith(3))).toHaveLength(3);
    const turned = await PDFDocument.load(await rotatePages(await pdfWith(2), 90, [1]));
    expect(turned.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90]);
  });

  it('makes a PDF from photos and stamps a signature on a page', async () => {
    expect(
      await pageCount(
        await imagesToPdf([
          { bytes: PNG, type: 'png' },
          { bytes: PNG, type: 'png' },
        ]),
      ),
    ).toBe(2);
    const signed = await stampSignature(await pdfWith(2), PNG, 1, 0.5, 0.9, 0.3);
    expect(await pageCount(signed)).toBe(2);
  });

  it('names output files plainly', () => {
    expect(pdfName('Contract (final).pdf', 'signed')).toBe('Contract final-signed.pdf');
    expect(pdfName('???', 'merged')).toBe('document-merged.pdf');
  });
});
