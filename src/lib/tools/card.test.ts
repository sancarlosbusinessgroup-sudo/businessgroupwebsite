import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  BLEED,
  CARD_H,
  CARD_W,
  buildPrintPdf,
  buildSheetPdf,
  cardBacks,
  cardDesigns,
  cardLayouts,
  designBacks,
  fitText,
  hexToRgb,
  pdfSafe,
  wrap,
  type CardInput,
} from './card';
import { INK, initialsOf, onColor, readableOnWhite } from './card-designs';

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

describe('business card designs (owner, 2026-12-11)', () => {
  // A 2×2 PNG, standing in for a photo and a logo.
  const png = Uint8Array.from(
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNgYGD4z8DAwMDAwMDAAAANAAH/1JeMAAAAAElFTkSuQmCC', 'base64'),
  );

  it('has at least 10 new front designs and 2 new backs, all with their own names', () => {
    expect(cardDesigns.length).toBeGreaterThanOrEqual(10);
    const all = [...cardLayouts, ...cardDesigns].map((d) => d.value);
    expect(new Set(all).size).toBe(all.length);
    expect(designBacks.map((b) => b.value)).toEqual(['initials', 'dots']);
  });

  it('every design and back makes a print-ready PDF and a home sheet, with and without photo and logo', async () => {
    for (const d of cardDesigns) {
      for (const back of [...cardBacks, ...designBacks].map((b) => b.value)) {
        const doc = await PDFDocument.load(await buildPrintPdf({ ...card, layout: d.value, back, photo: png, logo: png }));
        expect(doc.getPageCount(), `${d.value}/${back}`).toBe(2);
        expect(Math.round(doc.getPage(0).getTrimBox().width)).toBe(CARD_W);
      }
      expect(
        (await buildPrintPdf({ ...card, layout: d.value, photo: null, logo: null, title: '', business: '', phone: '', email: '', website: '' })).length,
      ).toBeGreaterThan(500);
      expect((await PDFDocument.load(await buildSheetPdf({ ...card, layout: d.value, back: 'dots' }))).getPageCount()).toBe(2);
    }
  });

  it('long names and details shrink or shorten instead of running off the card', async () => {
    const long = {
      ...card,
      name: 'Maximiliana Alexandrovna Bartholomew-Featherstonehaugh',
      title: 'Senior Vice President of Residential and Commercial Lending',
      business: 'The Very Long Name Mortgage and Escrow Company of San Mateo County',
    };
    for (const d of cardDesigns) expect((await buildPrintPdf({ ...long, layout: d.value })).length, d.value).toBeGreaterThan(500);
  });

  it('text in your colour is darkened until it reads on white; text on colour is white or black', () => {
    const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const contrast = (c: { red: number; green: number; blue: number }) => 1.05 / (0.2126 * lin(c.red) + 0.7152 * lin(c.green) + 0.0722 * lin(c.blue) + 0.05);
    for (const hex of ['#f2c94c', '#ffffff', '#00ff00', '#008080', '#1a1a1a'])
      expect(contrast(readableOnWhite(hexToRgb(hex))), hex).toBeGreaterThanOrEqual(4.5);
    // Already dark colours are left alone.
    expect(readableOnWhite(hexToRgb('#1a1a1a'))).toEqual(hexToRgb('#1a1a1a'));
    expect(onColor(hexToRgb('#f2c94c'))).toEqual(INK);
    expect(onColor(hexToRgb('#004d4d')).red).toBe(1);
  });

  it('initials come from the first two words that start with a letter', () => {
    expect(initialsOf('Morgan Member Photography')).toBe('MM');
    expect(initialsOf('dana lee')).toBe('DL');
    expect(initialsOf('123 Plumbing & Sons')).toBe('PS');
    expect(initialsOf('')).toBe('');
  });
});
