import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { BLEED, CARD_H, CARD_W, buildPrintPdf, buildSheetPdf, fitText, pdfSafe, wrap, type CardInput } from './card';

const card: CardInput = {
  layout: 'logo-left',
  back: 'qr',
  color: '#006d6d',
  name: 'Elena Vasquez',
  title: 'Realtor',
  business: 'Bay Homes',
  phone: '(650) 555-0123',
  email: 'elena@example.com',
  website: 'https://bayhomes.example',
  tagline: 'Scan to save my contact',
  badge: true,
};

describe('business card designer (owner, 2026-12-10)', () => {
  it('makes a print-ready PDF: front and back, trim 3.5 × 2 in, with bleed', async () => {
    const doc = await PDFDocument.load(await buildPrintPdf(card));
    expect(doc.getPageCount()).toBe(2);
    for (const p of doc.getPages()) {
      const trim = p.getTrimBox();
      const bleed = p.getBleedBox();
      expect(Math.round(trim.width)).toBe(CARD_W);
      expect(Math.round(trim.height)).toBe(CARD_H);
      expect(Math.round(bleed.width)).toBe(Math.round(CARD_W + 2 * BLEED));
    }
  });

  it('turns a vertical card on its side and makes every layout and back without errors', async () => {
    const v = await PDFDocument.load(await buildPrintPdf({ ...card, layout: 'vertical' }));
    expect(Math.round(v.getPage(0).getTrimBox().width)).toBe(CARD_H);
    for (const layout of ['logo-left', 'photo-left', 'centered', 'band', 'text', 'vertical'] as const)
      for (const back of ['qr', 'logo', 'refer', 'blank'] as const)
        expect((await buildPrintPdf({ ...card, layout, back, backText: 'Homeowners thinking of selling' })).length).toBeGreaterThan(500);
  });

  it('makes a Letter sheet of 10 for home printing, fronts then backs', async () => {
    const doc = await PDFDocument.load(await buildSheetPdf(card));
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
  });

  it('keeps text inside the card and never breaks on unusual characters', async () => {
    const doc = await PDFDocument.create();
    const f = await doc.embedFont(StandardFonts.Helvetica);
    const long = fitText(f, 'A very long business name that will not fit on a card at all', 13, 120);
    expect(f.widthOfTextAtSize(long.text, long.size)).toBeLessThanOrEqual(120);
    expect(long.size).toBeGreaterThanOrEqual(6);
    expect(wrap(f, 'one two three four five six seven', 9, 50).length).toBeGreaterThan(1);
    expect(pdfSafe('Café “quotes” – 😀 ✓')).toBe('Café "quotes" -');
    expect((await buildPrintPdf({ ...card, name: 'Zoë 李 “Q” 😀' })).length).toBeGreaterThan(500);
  });
});
