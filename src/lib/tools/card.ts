import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { drawCardDesign, drawDesignBack, isCardDesign, designBacks, type CardDesign, type DesignBack, type DesignFonts } from './card-designs';

export { cardDesigns, designBacks } from './card-designs';

/**
 * Business card designer (owner, 2026-12-10). US standard card, 3.5 × 2 inches. Builds:
 * - a print-ready PDF: front and back pages with a 1/8 inch bleed and crop marks, for any print shop;
 * - a Letter sheet of 10 cards (2 × 5) for home printing on perforated card stock.
 * Fonts are the PDF standard Helvetica, Times and Courier families so the file opens the same everywhere.
 */

export const PT = 72; // points per inch
export const CARD_W = 3.5 * PT;
export const CARD_H = 2 * PT;
export const BLEED = 0.125 * PT;
export const SAFE = 0.125 * PT; // keep text this far inside the trim

export const cardLayouts = [
  { value: 'logo-left', label: 'Logo on the left' },
  { value: 'photo-left', label: 'Photo on the left' },
  { value: 'centered', label: 'Centered' },
  { value: 'band', label: 'Colour band' },
  { value: 'text', label: 'Text only' },
  { value: 'vertical', label: 'Vertical' },
] as const;
export type CardLayout = (typeof cardLayouts)[number]['value'] | CardDesign;

export const cardBacks = [
  { value: 'qr', label: 'QR code and a line of text' },
  { value: 'logo', label: 'Logo on your colour' },
  { value: 'refer', label: '“How to refer me” and QR code' },
  { value: 'blank', label: 'Plain colour' },
] as const;
export type CardBack = (typeof cardBacks)[number]['value'] | DesignBack;

export type CardInput = {
  layout: CardLayout;
  back: CardBack;
  color: string; // #rrggbb
  name: string;
  title?: string;
  business?: string;
  phone?: string;
  email?: string;
  website?: string;
  licence?: string;
  tagline?: string;
  backText?: string;
  badge?: boolean;
  /** PNG bytes (the browser converts photos and logos to PNG first). */
  photo?: Uint8Array | null;
  logo?: Uint8Array | null;
  qr?: Uint8Array | null;
};

export function hexToRgb(hex: string) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) ?? ['', '00', '80', '80'];
  return rgb(parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255);
}

/** Text a little lighter than the brand colour's darkest legible version, for contrast on white. */
const INK = rgb(0.12, 0.12, 0.12);
const SOFT = rgb(0.33, 0.33, 0.33);
const WHITE = rgb(1, 1, 1);

/** Shrinks text to fit a width (down to a minimum size), then cuts it with an ellipsis if it still doesn't fit. */
export function fitText(font: PDFFont, text: string, size: number, maxWidth: number, minSize = 6): { text: string; size: number } {
  let s = size;
  while (s > minSize && font.widthOfTextAtSize(text, s) > maxWidth) s -= 0.25;
  if (font.widthOfTextAtSize(text, s) <= maxWidth) return { text, size: s };
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, s) > maxWidth) t = t.slice(0, -1);
  return { text: `${t.trimEnd()}…`, size: s };
}

/** Splits text into lines that fit a width. */
export function wrap(font: PDFFont, text: string, size: number, maxWidth: number, maxLines = 4): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = w;
    }
    if (lines.length === maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

/** Characters Helvetica (WinAnsi) can't draw are replaced, so odd characters never break the PDF. */
export function pdfSafe(s: string | undefined): string {
  return (s ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/•/g, '·')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '')
    .trim();
}

type Fonts = DesignFonts;
type Imgs = { photo?: PDFImage; logo?: PDFImage; qr?: PDFImage };

function drawImageFit(page: PDFPage, img: PDFImage, x: number, y: number, w: number, h: number) {
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  page.drawImage(img, { x: x + (w - dw) / 2, y: y + (h - dh) / 2, width: dw, height: dh });
}

function contactLines(c: CardInput): string[] {
  return [c.phone, c.email, c.website?.replace(/^https?:\/\//i, '').replace(/\/$/, ''), c.licence].map(pdfSafe).filter(Boolean);
}

/** Draws the front of the card with its trim box at (ox, oy). Bleed backgrounds extend `bleed` past the trim. */
function drawFront(page: PDFPage, c: CardInput, f: Fonts, im: Imgs, ox: number, oy: number, bleed: number) {
  const color = hexToRgb(c.color);
  if (isCardDesign(c.layout)) {
    const content = { name: pdfSafe(c.name), title: pdfSafe(c.title), business: pdfSafe(c.business), lines: contactLines(c), photo: im.photo, logo: im.logo };
    drawCardDesign(page, c.layout, color, content, f, ox, oy, CARD_W, CARD_H, bleed);
    return;
  }
  const name = pdfSafe(c.name);
  const sub = [pdfSafe(c.title), pdfSafe(c.business)].filter(Boolean).join(' · ');
  const lines = contactLines(c);
  const vertical = c.layout === 'vertical';
  const W = vertical ? CARD_H : CARD_W;
  const H = vertical ? CARD_W : CARD_H;

  page.drawRectangle({ x: ox - bleed, y: oy - bleed, width: W + 2 * bleed, height: H + 2 * bleed, color: WHITE });

  if (c.layout === 'band') {
    page.drawRectangle({ x: ox - bleed, y: oy + H - 0.55 * PT, width: W + 2 * bleed, height: 0.55 * PT + bleed, color });
    const n = fitText(f.bold, name, 13, W - 2 * SAFE - (im.logo ? 0.5 * PT : 0));
    page.drawText(n.text, { x: ox + SAFE + 4, y: oy + H - 0.33 * PT, size: n.size, font: f.bold, color: WHITE });
    if (im.logo) drawImageFit(page, im.logo, ox + W - SAFE - 0.42 * PT, oy + H - 0.5 * PT, 0.42 * PT, 0.42 * PT);
    let y = oy + H - 0.78 * PT;
    if (sub) {
      const s = fitText(f.bold, sub, 8.5, W - 2 * SAFE - 8);
      page.drawText(s.text, { x: ox + SAFE + 4, y, size: s.size, font: f.bold, color });
      y -= 13;
    }
    for (const l of lines) {
      const t = fitText(f.regular, l, 7.5, W - 2 * SAFE - 8);
      page.drawText(t.text, { x: ox + SAFE + 4, y, size: t.size, font: f.regular, color: SOFT });
      y -= 10.5;
    }
    return;
  }

  if (c.layout === 'centered' || vertical) {
    let y = oy + H - SAFE - 6;
    const img = im.logo ?? im.photo;
    if (img) {
      const box = vertical ? 0.9 * PT : 0.5 * PT;
      drawImageFit(page, img, ox + (W - box) / 2, y - box, box, box);
      y -= box + 12;
    } else y -= 14;
    const centered = (text: string, font: PDFFont, size: number, col = INK) => {
      const t = fitText(font, text, size, W - 2 * SAFE - 6);
      page.drawText(t.text, { x: ox + (W - font.widthOfTextAtSize(t.text, t.size)) / 2, y, size: t.size, font, color: col });
      y -= t.size + 4;
    };
    centered(name, f.bold, vertical ? 14 : 12);
    if (sub) centered(sub, f.bold, 8, color);
    page.drawRectangle({ x: ox + W / 2 - 14, y: y + 1, width: 28, height: 1.2, color });
    y -= 8;
    for (const l of lines) centered(l, f.regular, 7.5, SOFT);
    return;
  }

  // Left image layouts and text-only.
  const img = c.layout === 'photo-left' ? (im.photo ?? im.logo) : c.layout === 'logo-left' ? (im.logo ?? im.photo) : undefined;
  let x = ox + SAFE + 4;
  if (img) {
    const box = 0.95 * PT;
    drawImageFit(page, img, x, oy + (H - box) / 2, box, box);
    x += box + 10;
    page.drawRectangle({ x: x - 6, y: oy + 0.3 * PT, width: 1.2, height: H - 0.6 * PT, color });
    x += 4;
  } else {
    page.drawRectangle({ x: ox - bleed, y: oy - bleed, width: 0.12 * PT + bleed, height: H + 2 * bleed, color });
    x += 0.12 * PT;
  }
  const maxW = ox + W - SAFE - 2 - x;
  const blockH = 16 + (sub ? 13 : 0) + lines.length * 10.5;
  let y = oy + H / 2 + blockH / 2 - 12;
  const n = fitText(f.bold, name, 13, maxW);
  page.drawText(n.text, { x, y, size: n.size, font: f.bold, color: INK });
  y -= 15;
  if (sub) {
    const s = fitText(f.bold, sub, 8.5, maxW);
    page.drawText(s.text, { x, y, size: s.size, font: f.bold, color });
    y -= 13;
  }
  for (const l of lines) {
    const t = fitText(f.regular, l, 7.5, maxW);
    page.drawText(t.text, { x, y, size: t.size, font: f.regular, color: SOFT });
    y -= 10.5;
  }
}

function drawBack(page: PDFPage, c: CardInput, f: Fonts, im: Imgs, ox: number, oy: number, bleed: number) {
  const color = hexToRgb(c.color);
  const vertical = c.layout === 'vertical';
  const W = vertical ? CARD_H : CARD_W;
  const H = vertical ? CARD_W : CARD_H;
  if (designBacks.some((d) => d.value === c.back)) {
    const content = { name: pdfSafe(c.name), title: pdfSafe(c.title), business: pdfSafe(c.business), lines: contactLines(c), photo: im.photo, logo: im.logo };
    drawDesignBack(page, c.back as DesignBack, color, content, f, ox, oy, W, H, bleed);
    return;
  }
  page.drawRectangle({ x: ox - bleed, y: oy - bleed, width: W + 2 * bleed, height: H + 2 * bleed, color });
  if (c.back === 'blank') return;
  if (c.back === 'logo') {
    if (im.logo) {
      const box = Math.min(W, H) - 0.6 * PT;
      page.drawRectangle({ x: ox + (W - box) / 2 - 6, y: oy + (H - box) / 2 - 6, width: box + 12, height: box + 12, color: WHITE });
      drawImageFit(page, im.logo, ox + (W - box) / 2, oy + (H - box) / 2, box, box);
    } else {
      const t = fitText(f.bold, pdfSafe(c.business || c.name), 14, W - 2 * SAFE);
      page.drawText(t.text, {
        x: ox + (W - f.bold.widthOfTextAtSize(t.text, t.size)) / 2,
        y: oy + H / 2 - t.size / 3,
        size: t.size,
        font: f.bold,
        color: WHITE,
      });
    }
    return;
  }
  // QR on white, at least 0.8 inch so phones scan it, with text beside or below.
  const qrSize = 0.85 * PT;
  const text = pdfSafe(c.back === 'refer' ? c.backText || '' : c.tagline || c.backText || '');
  const badge = c.badge ? 'Member, Bay Area Referral Partners' : '';
  if (vertical) {
    const qx = ox + (W - qrSize) / 2;
    const qy = oy + H - SAFE - 0.3 * PT - qrSize;
    if (im.qr) {
      page.drawRectangle({ x: qx - 5, y: qy - 5, width: qrSize + 10, height: qrSize + 10, color: WHITE });
      page.drawImage(im.qr, { x: qx, y: qy, width: qrSize, height: qrSize });
    }
    let y = qy - 22;
    for (const l of wrap(f.bold, text, 8.5, W - 2 * SAFE - 6, 6)) {
      page.drawText(l, { x: ox + (W - f.bold.widthOfTextAtSize(l, 8.5)) / 2, y, size: 8.5, font: f.bold, color: WHITE });
      y -= 11;
    }
    if (badge) {
      const b = fitText(f.regular, badge, 6.5, W - 2 * SAFE);
      page.drawText(b.text, { x: ox + (W - f.regular.widthOfTextAtSize(b.text, b.size)) / 2, y: oy + SAFE + 6, size: b.size, font: f.regular, color: WHITE });
    }
    return;
  }
  const qx = ox + W - SAFE - 6 - qrSize;
  const qy = oy + (H - qrSize) / 2;
  if (im.qr) {
    page.drawRectangle({ x: qx - 5, y: qy - 5, width: qrSize + 10, height: qrSize + 10, color: WHITE });
    page.drawImage(im.qr, { x: qx, y: qy, width: qrSize, height: qrSize });
  }
  const tw = qx - 14 - (ox + SAFE + 4);
  const head = c.back === 'refer' ? 'How to refer me' : '';
  const body = wrap(f.bold, text, 9, tw, head ? 5 : 6);
  let y = oy + H / 2 + ((body.length + (head ? 1.3 : 0)) * 11.5) / 2 - 9;
  if (head) {
    page.drawText(head, { x: ox + SAFE + 4, y, size: 7.5, font: f.regular, color: WHITE });
    y -= 14;
  }
  for (const l of body) {
    page.drawText(l, { x: ox + SAFE + 4, y, size: 9, font: f.bold, color: WHITE });
    y -= 11.5;
  }
  if (badge) {
    const b = fitText(f.regular, badge, 6.5, tw);
    page.drawText(b.text, { x: ox + SAFE + 4, y: oy + SAFE + 4, size: b.size, font: f.regular, color: WHITE });
  }
}

function cropMarks(page: PDFPage, ox: number, oy: number, w: number, h: number) {
  const len = 0.12 * PT;
  const gap = BLEED + 2;
  const k = rgb(0, 0, 0);
  const t = 0.4;
  for (const [x, y] of [
    [ox, oy],
    [ox + w, oy],
    [ox, oy + h],
    [ox + w, oy + h],
  ] as const) {
    const sx = x === ox ? -1 : 1;
    const sy = y === oy ? -1 : 1;
    page.drawLine({ start: { x: x + sx * gap, y }, end: { x: x + sx * (gap + len), y }, thickness: t, color: k });
    page.drawLine({ start: { x, y: y + sy * gap }, end: { x, y: y + sy * (gap + len) }, thickness: t, color: k });
  }
}

async function setup(c: CardInput) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Business card: ${pdfSafe(c.name)}`);
  doc.setCreator('Bay Area Referral Partners member tools');
  const f: Fonts = {
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    regular: await doc.embedFont(StandardFonts.Helvetica),
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    serifBold: await doc.embedFont(StandardFonts.TimesRomanBold),
    serifItalic: await doc.embedFont(StandardFonts.TimesRomanItalic),
    mono: await doc.embedFont(StandardFonts.Courier),
  };
  const im: Imgs = {};
  if (c.photo?.length) im.photo = await doc.embedPng(c.photo);
  if (c.logo?.length) im.logo = await doc.embedPng(c.logo);
  if (c.qr?.length) im.qr = await doc.embedPng(c.qr);
  return { doc, f, im };
}

/** Print-shop file: page 1 front, page 2 back, each trim + bleed + room for crop marks. */
export async function buildPrintPdf(c: CardInput): Promise<Uint8Array> {
  const { doc, f, im } = await setup(c);
  const vertical = c.layout === 'vertical';
  const W = vertical ? CARD_H : CARD_W;
  const H = vertical ? CARD_W : CARD_H;
  const margin = BLEED + 0.3 * PT;
  for (const side of ['front', 'back'] as const) {
    const page = doc.addPage([W + 2 * margin, H + 2 * margin]);
    page.setTrimBox(margin, margin, W, H);
    page.setBleedBox(margin - BLEED, margin - BLEED, W + 2 * BLEED, H + 2 * BLEED);
    if (side === 'front') drawFront(page, c, f, im, margin, margin, BLEED);
    else drawBack(page, c, f, im, margin, margin, BLEED);
    // White out beyond the bleed so the sheet edge is clean, then add crop marks.
    page.drawRectangle({ x: 0, y: 0, width: W + 2 * margin, height: margin - BLEED, color: WHITE });
    page.drawRectangle({ x: 0, y: H + margin + BLEED, width: W + 2 * margin, height: margin - BLEED, color: WHITE });
    page.drawRectangle({ x: 0, y: 0, width: margin - BLEED, height: H + 2 * margin, color: WHITE });
    page.drawRectangle({ x: W + margin + BLEED, y: 0, width: margin - BLEED, height: H + 2 * margin, color: WHITE });
    cropMarks(page, margin, margin, W, H);
  }
  return doc.save();
}

/**
 * Home printing: US Letter, 2 columns × 5 rows of cards with no gaps (the usual perforated card stock layout:
 * 0.75 inch side margins, 0.5 inch top and bottom). Page 2 is the backs, mirrored left to right so they line up
 * when the sheet is turned over on its long edge.
 */
export async function buildSheetPdf(c: CardInput): Promise<Uint8Array> {
  const { doc, f, im } = await setup(c);
  const front = { ...c, layout: c.layout === 'vertical' ? ('centered' as const) : c.layout };
  const sheetW = 8.5 * PT;
  const sheetH = 11 * PT;
  const left = 0.75 * PT;
  const top = 0.5 * PT;
  for (const side of ['front', 'back'] as const) {
    const page = doc.addPage([sheetW, sheetH]);
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 2; col++) {
        const c2 = side === 'back' ? 1 - col : col;
        const x = left + c2 * CARD_W;
        const y = sheetH - top - (row + 1) * CARD_H;
        if (side === 'front') drawFront(page, front, f, im, x, y, 0);
        else drawBack(page, front, f, im, x, y, 0);
      }
    }
  }
  return doc.save();
}
