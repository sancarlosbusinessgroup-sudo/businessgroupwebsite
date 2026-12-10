import {
  appendBezierCurve,
  clip,
  closePath,
  endPath,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from 'pdf-lib';

/**
 * Business card designs (owner, 2026-12-11: "create other design variations for the business card… look into online
 * samples… at least 10"). Drawn as vectors with the PDF standard fonts, so they print sharp at any size. Ideas taken
 * from 2026 card trend roundups (VistaPrint, MOO, printed.com, Overnight Prints): oversized type, minimal two-tone,
 * diagonal splits, monograms, dark luxury, motif patterns, blueprint line work, retro stripes, round photos.
 */

export const cardDesigns = [
  { value: 'bold-name', label: 'Big name' },
  { value: 'split', label: 'Two-tone split' },
  { value: 'diagonal', label: 'Diagonal' },
  { value: 'minimal', label: 'Ultra minimal' },
  { value: 'monogram', label: 'Monogram' },
  { value: 'dark', label: 'Dark luxe' },
  { value: 'frame', label: 'Classic frame' },
  { value: 'dots', label: 'Dot pattern' },
  { value: 'blueprint', label: 'Blueprint' },
  { value: 'photo-half', label: 'Photo half' },
  { value: 'round-photo', label: 'Round photo' },
  { value: 'stripes', label: 'Retro stripes' },
  { value: 'corner', label: 'Corner circle' },
] as const;
export type CardDesign = (typeof cardDesigns)[number]['value'];

export function isCardDesign(v: string): v is CardDesign {
  return cardDesigns.some((d) => d.value === v);
}

export type DesignFonts = {
  bold: PDFFont;
  regular: PDFFont;
  serif: PDFFont;
  serifBold: PDFFont;
  serifItalic: PDFFont;
  mono: PDFFont;
};

export type DesignContent = {
  name: string;
  title: string;
  business: string;
  /** Phone, email, website, licence: already PDF-safe and non-empty. */
  lines: string[];
  photo?: PDFImage;
  logo?: PDFImage;
};

const PT = 72;
const SAFE = 0.125 * PT;
export const INK = rgb(0.12, 0.12, 0.12);
const SOFT = rgb(0.36, 0.36, 0.36);
const WHITE = rgb(1, 1, 1);

/** Mixes a colour with white (t > 0) or black (t < 0). */
export function tone(c: RGB, t: number): RGB {
  const to = t > 0 ? 1 : 0;
  const a = Math.min(1, Math.abs(t));
  return rgb(c.red + (to - c.red) * a, c.green + (to - c.green) * a, c.blue + (to - c.blue) * a);
}

/** Text colour that reads on a background: white on dark colours, near-black on light ones. */
export function onColor(c: RGB): RGB {
  return 0.2126 * c.red + 0.7152 * c.green + 0.0722 * c.blue > 0.62 ? INK : WHITE;
}

/** Your colour as text on white: darkened until it reads (WCAG contrast 4.5:1); shapes keep the real colour. */
export function readableOnWhite(c: RGB): RGB {
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (x: RGB) => 0.2126 * lin(x.red) + 0.7152 * lin(x.green) + 0.0722 * lin(x.blue);
  let out = c;
  for (let i = 0; i < 20 && 1.05 / (lum(out) + 0.05) < 4.5; i++) out = tone(out, -0.08);
  return out;
}

/** Up to two initials, from the business or the name. */
export function initialsOf(text: string): string {
  return text
    .split(/\s+/)
    .filter((w) => /^[A-Za-z\xc0-\xff]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

function fit(font: PDFFont, text: string, size: number, maxW: number, min = 6): { text: string; size: number } {
  let s = size;
  while (s > min && font.widthOfTextAtSize(text, s) > maxW) s -= 0.25;
  if (font.widthOfTextAtSize(text, s) <= maxW) return { text, size: s };
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, s) > maxW) t = t.slice(0, -1);
  return { text: `${t.trimEnd()}…`, size: s };
}

/** Letter-spaced text (small capitals look). Shrinks the spacing, then the size, to fit. Returns the drawn width. */
function spaced(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  o: { font: PDFFont; size: number; color: RGB; sp: number; maxW: number; align?: 'left' | 'center' | 'right' },
) {
  let { size, sp } = o;
  let str = text;
  const width = (s: number, p: number) => o.font.widthOfTextAtSize(str, s) + p * Math.max(0, str.length - 1);
  while (sp > 0.2 && width(size, sp) > o.maxW) sp -= 0.2;
  while (size > 5 && width(size, sp) > o.maxW) size -= 0.25;
  while (str.length > 1 && width(size, sp) > o.maxW) str = str.slice(0, -1);
  const w = o.font.widthOfTextAtSize(str, size) + sp * Math.max(0, str.length - 1);
  let cx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  for (const ch of str) {
    page.drawText(ch, { x: cx, y, size, font: o.font, color: o.color });
    cx += o.font.widthOfTextAtSize(ch, size) + sp;
  }
  return w;
}

function text(
  page: PDFPage,
  s: string,
  x: number,
  y: number,
  o: { font: PDFFont; size: number; color: RGB; maxW: number; align?: 'left' | 'center' | 'right'; min?: number },
) {
  const t = fit(o.font, s, o.size, o.maxW, o.min);
  const w = o.font.widthOfTextAtSize(t.text, t.size);
  const dx = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
  page.drawText(t.text, { x: x + dx, y, size: t.size, font: o.font, color: o.color });
  return t.size;
}

function clipRect(page: PDFPage, x: number, y: number, w: number, h: number, draw: () => void) {
  page.pushOperators(pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath());
  draw();
  page.pushOperators(popGraphicsState());
}

function clipCircle(page: PDFPage, cx: number, cy: number, r: number, draw: () => void) {
  const k = 0.5523 * r;
  page.pushOperators(
    pushGraphicsState(),
    moveTo(cx + r, cy),
    appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r),
    appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
    appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r),
    appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
    closePath(),
    clip(),
    endPath(),
  );
  draw();
  page.pushOperators(popGraphicsState());
}

/** Fills a box with a picture, cropping what doesn't fit (like a photo frame). */
function cover(page: PDFPage, img: PDFImage, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  clipRect(page, x, y, w, h, () => page.drawImage(img, { x: x + (w - dw) / 2, y: y + (h - dh) / 2, width: dw, height: dh }));
}

/** Fits a picture inside a box, keeping its shape. */
function contain(page: PDFPage, img: PDFImage, x: number, y: number, w: number, h: number) {
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  page.drawImage(img, { x: x + (w - dw) / 2, y: y + (h - dh) / 2, width: dw, height: dh });
}

/** A round photo (or round picture) with an optional ring. */
function roundPicture(page: PDFPage, img: PDFImage, cx: number, cy: number, r: number, ring?: RGB) {
  clipCircle(page, cx, cy, r, () => {
    const s = Math.max((2 * r) / img.width, (2 * r) / img.height);
    page.drawImage(img, { x: cx - (img.width * s) / 2, y: cy - (img.height * s) / 2, width: img.width * s, height: img.height * s });
  });
  if (ring) page.drawCircle({ x: cx, y: cy, size: r, borderColor: ring, borderWidth: 1.6 });
}

/** The logo on a white disc (logos are made for white backgrounds), or initials when there is no logo. */
function mark(page: PDFPage, c: DesignContent, f: DesignFonts, cx: number, cy: number, r: number, bg: RGB) {
  if (c.logo) {
    page.drawCircle({ x: cx, y: cy, size: r, color: WHITE });
    const box = r * 1.3;
    contain(page, c.logo, cx - box / 2, cy - box / 2, box, box);
    return;
  }
  const ini = initialsOf(c.business || c.name) || '·';
  const t = fit(f.bold, ini, r * 0.95, r * 1.7);
  page.drawText(t.text, { x: cx - f.bold.widthOfTextAtSize(t.text, t.size) / 2, y: cy - t.size * 0.35, size: t.size, font: f.bold, color: onColor(bg) });
}

/** Name, title and contact lines, left-aligned and centred on `midY`. */
function details(
  page: PDFPage,
  c: DesignContent,
  f: DesignFonts,
  x: number,
  midY: number,
  maxW: number,
  o: { nameFont?: PDFFont; nameSize?: number; ink?: RGB; accent: RGB; soft?: RGB; subFont?: PDFFont; rule?: boolean; lineFont?: PDFFont },
) {
  const nameSize = o.nameSize ?? 13;
  const blockH = nameSize + 3 + (c.title ? 11 : 0) + (c.business ? 10 : 0) + (o.rule ? 9 : 2) + c.lines.length * 10;
  let y = midY + blockH / 2 - nameSize * 0.8;
  text(page, c.name, x, y, { font: o.nameFont ?? f.bold, size: nameSize, color: o.ink ?? INK, maxW });
  y -= nameSize * 0.55 + 9;
  if (c.title) {
    text(page, c.title, x, y, { font: o.subFont ?? f.bold, size: 8, color: o.accent, maxW });
    y -= 11;
  }
  if (c.business) {
    text(page, c.business, x, y, { font: o.subFont ?? f.regular, size: 7.6, color: o.ink ?? INK, maxW });
    y -= 10;
  }
  if (o.rule) {
    page.drawRectangle({ x, y: y + 4, width: 26, height: 1.3, color: o.accent });
    y -= 7;
  }
  for (const l of c.lines) {
    text(page, l, x, y, { font: o.lineFont ?? f.regular, size: 7.3, color: o.soft ?? SOFT, maxW });
    y -= 10;
  }
}

/**
 * Draws one of the designs with the card's trim box at (ox, oy), W × H points, backgrounds running `b` past the trim.
 * Everything is clipped to the card plus bleed, so nothing spills onto the next card on a home-print sheet.
 */
export function drawCardDesign(
  page: PDFPage,
  design: CardDesign,
  color: RGB,
  c: DesignContent,
  f: DesignFonts,
  ox: number,
  oy: number,
  W: number,
  H: number,
  b: number,
) {
  clipRect(page, ox - b, oy - b, W + 2 * b, H + 2 * b, () => {
    page.drawRectangle({ x: ox - b, y: oy - b, width: W + 2 * b, height: H + 2 * b, color: WHITE });
    const L = ox + SAFE + 4; // left text edge
    const R = ox + W - SAFE - 4; // right text edge
    const top = oy + H;
    const svg = (path: string, col: RGB) => page.drawSvgPath(path, { x: ox, y: top, color: col, borderWidth: 0 });
    const sub = [c.title, c.business].filter(Boolean).join(' · ');
    const acc = readableOnWhite(color); // your colour, for text on white

    switch (design) {
      // Oversized name as the design; details small at the bottom (2026 "bold typography").
      case 'bold-name': {
        const words = c.name.split(/\s+/).filter(Boolean);
        const first = words.length > 1 ? words.slice(0, -1).join(' ') : c.name;
        const last = words.length > 1 ? words[words.length - 1]! : '';
        const maxW = R - L - (c.logo ? 0.45 * PT : 0);
        let size = 24;
        while (size > 12 && Math.max(f.bold.widthOfTextAtSize(first, size), f.bold.widthOfTextAtSize(last, size)) > maxW) size -= 0.5;
        let y = top - SAFE - size * 0.85;
        text(page, first, L, y, { font: f.bold, size, color: INK, maxW });
        if (last) {
          y -= size * 0.95;
          text(page, last, L, y, { font: f.bold, size, color: acc, maxW });
        }
        if (c.logo) contain(page, c.logo, R - 0.4 * PT, top - SAFE - 0.4 * PT, 0.4 * PT, 0.4 * PT);
        if (c.title) spaced(page, c.title.toUpperCase(), L, y - 13, { font: f.regular, size: 6.8, color: SOFT, sp: 0.8, maxW: R - L });
        if (c.business) text(page, c.business, L, y - (c.title ? 23 : 13), { font: f.bold, size: 7, color: INK, maxW: R - L });
        const rows = c.lines.slice(0, 4);
        const half = Math.ceil(rows.length / 2);
        const colW = (R - L - 8) / 2;
        rows.forEach((l, i) => {
          const col = i < half ? 0 : 1;
          const row = i < half ? i : i - half;
          text(page, l, L + col * (colW + 8), oy + SAFE + 3 + (half - 1 - row) * 9.5, { font: f.regular, size: 6.8, color: SOFT, maxW: colW });
        });
        page.drawRectangle({ x: L, y: oy + SAFE + 3 + half * 9.5 + 2, width: 24, height: 1.6, color });
        break;
      }
      // A colour panel on the left with the logo or initials; details on white.
      case 'split': {
        const pw = 0.37 * W;
        page.drawRectangle({ x: ox - b, y: oy - b, width: pw + b, height: H + 2 * b, color });
        mark(page, c, f, ox + pw / 2, oy + H / 2 + (c.business ? 9 : 0), 0.3 * PT, color);
        if (c.business) {
          const words = c.business.toUpperCase().split(/\s+/);
          const lines: string[] = [];
          for (const w of words) {
            const last = lines[lines.length - 1];
            if (last && f.bold.widthOfTextAtSize(`${last} ${w}`, 6.4) <= pw - 14) lines[lines.length - 1] = `${last} ${w}`;
            else lines.push(w);
          }
          lines
            .slice(0, 2)
            .forEach((l, i) =>
              text(page, l, ox + pw / 2, oy + H / 2 - 0.3 * PT - 4 - i * 8.5, {
                font: f.bold,
                size: 6.4,
                color: onColor(color),
                maxW: pw - 14,
                align: 'center',
              }),
            );
        }
        details(page, { ...c, business: c.business && !c.logo ? '' : c.business }, f, ox + pw + 12, oy + H / 2, R - (ox + pw + 12), {
          accent: acc,
          rule: true,
        });
        break;
      }
      // A diagonal colour field on the right with a lighter edge.
      case 'diagonal': {
        svg(`M ${0.6 * W} ${-b} L ${0.68 * W} ${-b} L ${0.48 * W} ${H + b} L ${0.4 * W} ${H + b} Z`, tone(color, 0.55));
        svg(`M ${0.68 * W} ${-b} L ${W + b} ${-b} L ${W + b} ${H + b} L ${0.48 * W} ${H + b} Z`, color);
        mark(page, c, f, ox + 0.8 * W, oy + H / 2, 0.29 * PT, color);
        details(page, c, f, L, oy + H / 2, 0.42 * W - SAFE - 4, { accent: acc, nameSize: 12 });
        break;
      }
      // Lots of white space: name, a dot in your colour, a spaced title; contacts small in the corner.
      case 'minimal': {
        const y = oy + H / 2 + 8;
        const n = fit(f.bold, c.name, 15, R - L - 10);
        page.drawText(n.text, { x: L, y, size: n.size, font: f.bold, color: INK });
        page.drawCircle({ x: L + f.bold.widthOfTextAtSize(n.text, n.size) + 4.5, y: y + 1.6, size: 2.2, color });
        if (sub) spaced(page, sub.toUpperCase(), L, y - 14, { font: f.regular, size: 6.3, color: SOFT, sp: 1.4, maxW: R - L });
        c.lines.slice(0, 4).forEach((l, i, arr) => {
          text(page, l, R, oy + SAFE + 3 + (arr.length - 1 - i) * 8.8, { font: f.regular, size: 6.4, color: SOFT, maxW: R - L, align: 'right' });
        });
        if (c.logo) contain(page, c.logo, L, top - SAFE - 0.3 * PT, 0.3 * PT, 0.3 * PT);
        break;
      }
      // Big initials in a ring; serif name and italic title.
      case 'monogram': {
        const cx = ox + SAFE + 4 + 0.42 * PT;
        const cy = oy + H / 2;
        const r = 0.42 * PT;
        page.drawCircle({ x: cx, y: cy, size: r, borderColor: color, borderWidth: 1.4 });
        page.drawCircle({ x: cx, y: cy, size: r - 3, borderColor: tone(color, 0.5), borderWidth: 0.5 });
        const ini = initialsOf(c.name) || '·';
        const t = fit(f.serifBold, ini, 24, r * 1.5);
        page.drawText(t.text, {
          x: cx - f.serifBold.widthOfTextAtSize(t.text, t.size) / 2,
          y: cy - t.size * 0.34,
          size: t.size,
          font: f.serifBold,
          color: acc,
        });
        const x = cx + r + 12;
        page.drawRectangle({ x: x - 6, y: oy + 0.32 * PT, width: 0.6, height: H - 0.64 * PT, color: tone(color, 0.3) });
        details(page, c, f, x + 4, cy, R - x - 4, { nameFont: f.serifBold, nameSize: 13.5, subFont: f.serifItalic, accent: acc });
        break;
      }
      // Near-black card, white serif name, a line in a lighter version of your colour.
      case 'dark': {
        const bg = rgb(0.09, 0.09, 0.1);
        const accent = tone(color, 0.45);
        page.drawRectangle({ x: ox - b, y: oy - b, width: W + 2 * b, height: H + 2 * b, color: bg });
        if (c.logo) {
          page.drawRectangle({ x: R - 0.42 * PT, y: top - SAFE - 0.42 * PT, width: 0.42 * PT, height: 0.42 * PT, color: WHITE });
          contain(page, c.logo, R - 0.42 * PT + 3, top - SAFE - 0.42 * PT + 3, 0.42 * PT - 6, 0.42 * PT - 6);
        }
        let y = oy + H / 2 + 22;
        spaced(page, c.name.toUpperCase(), L, y, { font: f.serif, size: 14, color: WHITE, sp: 1.6, maxW: R - L - (c.logo ? 0.5 * PT : 0) });
        y -= 13;
        if (sub) spaced(page, sub.toUpperCase(), L, y, { font: f.regular, size: 6.2, color: accent, sp: 1.3, maxW: R - L });
        y -= 9;
        page.drawRectangle({ x: L, y, width: 34, height: 1, color: accent });
        y -= 13;
        for (const l of c.lines) {
          text(page, l, L, y, { font: f.regular, size: 7, color: rgb(0.8, 0.8, 0.8), maxW: R - L });
          y -= 9.6;
        }
        break;
      }
      // A thin double frame, everything centred, serif type.
      case 'frame': {
        const m = 0.1 * PT + 3;
        page.drawRectangle({ x: ox + m, y: oy + m, width: W - 2 * m, height: H - 2 * m, borderColor: color, borderWidth: 1 });
        page.drawRectangle({ x: ox + m + 2.5, y: oy + m + 2.5, width: W - 2 * m - 5, height: H - 2 * m - 5, borderColor: tone(color, 0.45), borderWidth: 0.4 });
        const cx = ox + W / 2;
        const inner = W - 2 * m - 20;
        const pairCount = Math.ceil(c.lines.length / 2);
        const contentH = (c.business ? 19 : 8) + 12 + (c.title ? 10 : 0) + 12 + pairCount * 9.5;
        let y = oy + H / 2 + contentH / 2 - 4;
        if (c.business) {
          spaced(page, c.business.toUpperCase(), cx, y, { font: f.regular, size: 6, color: acc, sp: 1.6, maxW: inner, align: 'center' });
          y -= 19;
        } else y -= 8;
        text(page, c.name, cx, y, { font: f.serifBold, size: 15, color: INK, maxW: inner, align: 'center' });
        y -= 12;
        if (c.title) {
          text(page, c.title, cx, y, { font: f.serifItalic, size: 8.5, color: SOFT, maxW: inner, align: 'center' });
          y -= 10;
        }
        const dy = top - (y + 2.5); // a small diamond, centred on the card
        svg(`M ${W / 2} ${dy - 3} l 3 3 l -3 3 l -3 -3 Z`, color);
        y -= 12;
        const pairs: string[] = [];
        for (let i = 0; i < c.lines.length; i += 2) pairs.push(c.lines.slice(i, i + 2).join('  ·  '));
        for (const p of pairs) {
          text(page, p, cx, y, { font: f.regular, size: 6.8, color: SOFT, maxW: inner, align: 'center' });
          y -= 9.5;
        }
        break;
      }
      // A colour band with a repeating dot motif and the logo; details on white.
      case 'dots': {
        const bw = 0.33 * W;
        const bx = ox + W - bw;
        page.drawRectangle({ x: bx, y: oy - b, width: bw + b, height: H + 2 * b, color });
        const dot = tone(color, 0.22);
        for (let yy = oy - b + 4; yy < oy + H + b; yy += 8) {
          for (let xx = bx + 4 + (Math.round((yy - oy) / 8) % 2 ? 4 : 0); xx < ox + W + b; xx += 8) page.drawCircle({ x: xx, y: yy, size: 1, color: dot });
        }
        mark(page, c, f, bx + bw / 2, oy + H / 2, 0.3 * PT, color);
        if (!c.logo) page.drawCircle({ x: bx + bw / 2, y: oy + H / 2, size: 0.3 * PT, borderColor: onColor(color), borderWidth: 1 });
        details(page, c, f, L, oy + H / 2, bx - 10 - L, { accent: acc, rule: true });
        break;
      }
      // Your colour with a fine grid, like a plan drawing; typewriter details.
      case 'blueprint': {
        const bg = tone(color, -0.15);
        const fg = onColor(bg);
        const grid = fg === WHITE ? tone(bg, 0.16) : tone(bg, -0.12);
        page.drawRectangle({ x: ox - b, y: oy - b, width: W + 2 * b, height: H + 2 * b, color: bg });
        for (let xx = ox - b; xx <= ox + W + b; xx += 9)
          page.drawLine({ start: { x: xx, y: oy - b }, end: { x: xx, y: oy + H + b }, thickness: 0.25, color: grid });
        for (let yy = oy - b; yy <= oy + H + b; yy += 9)
          page.drawLine({ start: { x: ox - b, y: yy }, end: { x: ox + W + b, y: yy }, thickness: 0.25, color: grid });
        const cm = (x: number, y: number) => {
          page.drawLine({ start: { x: x - 5, y }, end: { x: x + 5, y }, thickness: 0.6, color: fg });
          page.drawLine({ start: { x, y: y - 5 }, end: { x, y: y + 5 }, thickness: 0.6, color: fg });
        };
        cm(R - 2, top - SAFE - 2);
        cm(L - 2, oy + SAFE + 2);
        if (c.logo) {
          page.drawRectangle({ x: R - 0.45 * PT - 8, y: top - SAFE - 0.45 * PT - 6, width: 0.45 * PT, height: 0.45 * PT, color: WHITE });
          contain(page, c.logo, R - 0.45 * PT - 5, top - SAFE - 0.45 * PT - 3, 0.45 * PT - 6, 0.45 * PT - 6);
        }
        let y = top - SAFE - 20;
        text(page, c.name, L, y, { font: f.bold, size: 15, color: fg, maxW: R - L - (c.logo ? 0.55 * PT : 0) });
        y -= 13;
        for (const s2 of [c.title, c.business].filter(Boolean)) {
          text(page, s2.toUpperCase(), L, y, { font: f.mono, size: 6.8, color: fg, maxW: R - L - (c.logo ? 0.55 * PT : 0) });
          y -= 9;
        }
        let yb = oy + SAFE + 10 + (c.lines.length - 1) * 9.5;
        for (const l of c.lines) {
          text(page, l, L + 8, yb, { font: f.mono, size: 7, color: fg, maxW: R - L - 8 });
          yb -= 9.5;
        }
        break;
      }
      // A photo filling the left part of the card.
      case 'photo-half': {
        const pw = 0.4 * W;
        const img = c.photo ?? c.logo;
        if (img === c.photo && img) cover(page, img, ox - b, oy - b, pw + b, H + 2 * b);
        else {
          page.drawRectangle({ x: ox - b, y: oy - b, width: pw + b, height: H + 2 * b, color: tone(color, 0.85) });
          if (img) contain(page, img, ox + 10, oy + 14, pw - 20, H - 28);
          else mark(page, c, f, ox + pw / 2, oy + H / 2, 0.32 * PT, tone(color, 0.85));
        }
        page.drawRectangle({ x: ox + pw, y: oy - b, width: 3, height: H + 2 * b, color });
        details(page, c, f, ox + pw + 14, oy + H / 2, R - (ox + pw + 14), { accent: acc, rule: true });
        break;
      }
      // A round photo with a ring in your colour; a colour strip along the bottom.
      case 'round-photo': {
        const r = 0.44 * PT;
        const cx = L + r;
        const cy = oy + H / 2 + 3;
        const img = c.photo ?? c.logo;
        if (img) {
          page.drawCircle({ x: cx, y: cy, size: r + 3, color: WHITE, borderColor: color, borderWidth: 1.6 });
          if (img === c.photo) roundPicture(page, img, cx, cy, r);
          else contain(page, img, cx - r * 0.7, cy - r * 0.7, r * 1.4, r * 1.4);
        } else {
          page.drawCircle({ x: cx, y: cy, size: r, color });
          mark(page, c, f, cx, cy, r, color);
        }
        page.drawRectangle({ x: ox - b, y: oy - b, width: W + 2 * b, height: 6 + b, color });
        details(page, c, f, cx + r + 14, cy, R - (cx + r + 14), { accent: acc });
        break;
      }
      // Three stripes along the bottom in your colour and two lighter tints.
      case 'stripes': {
        page.drawRectangle({ x: ox - b, y: oy - b, width: W + 2 * b, height: 7 + b, color });
        page.drawRectangle({ x: ox - b, y: oy + 7, width: W + 2 * b, height: 4.5, color: tone(color, 0.4) });
        page.drawRectangle({ x: ox - b, y: oy + 11.5, width: W + 2 * b, height: 3, color: tone(color, 0.68) });
        if (c.logo) contain(page, c.logo, R - 0.45 * PT, top - SAFE - 0.45 * PT, 0.45 * PT, 0.45 * PT);
        let y = top - SAFE - 18;
        text(page, c.name, L, y, { font: f.bold, size: 15, color: INK, maxW: R - L - (c.logo ? 0.55 * PT : 0) });
        y -= 12;
        if (c.title) text(page, c.title, L, y, { font: f.bold, size: 8, color: acc, maxW: R - L - (c.logo ? 0.55 * PT : 0) });
        if (c.business) text(page, c.business, L, y - (c.title ? 10 : 0), { font: f.regular, size: 7.6, color: INK, maxW: R - L - (c.logo ? 0.55 * PT : 0) });
        let yb = oy + 22 + (c.lines.length - 1) * 9.6;
        for (const l of c.lines) {
          text(page, l, L, yb, { font: f.regular, size: 7.2, color: SOFT, maxW: R - L });
          yb -= 9.6;
        }
        break;
      }
      // A large circle in your colour rising from the bottom-right corner, with a lighter ring.
      case 'corner': {
        const cx = ox + W - 6;
        const cy = oy + 6;
        page.drawCircle({ x: cx, y: cy, size: 1.12 * PT, color: tone(color, 0.75) });
        page.drawCircle({ x: cx, y: cy, size: 0.96 * PT, color });
        mark(page, c, f, cx - 0.42 * PT, cy + 0.38 * PT, 0.25 * PT, color);
        let y = top - SAFE - 18;
        text(page, c.name, L, y, { font: f.bold, size: 14, color: INK, maxW: 0.62 * W });
        y -= 12;
        if (c.title) text(page, c.title, L, y, { font: f.bold, size: 7.8, color: acc, maxW: 0.62 * W });
        if (c.business) text(page, c.business, L, y - (c.title ? 10 : 0), { font: f.regular, size: 7.6, color: INK, maxW: 0.62 * W });
        let yb = oy + SAFE + 4 + (c.lines.length - 1) * 9.6;
        for (const l of c.lines) {
          text(page, l, L, yb, { font: f.regular, size: 7.2, color: SOFT, maxW: 0.55 * W });
          yb -= 9.6;
        }
        break;
      }
    }
  });
}

export const designBacks = [
  { value: 'initials', label: 'Big initials on your colour' },
  { value: 'dots', label: 'Dot pattern with your logo' },
] as const;
export type DesignBack = (typeof designBacks)[number]['value'];

/** The two newer backs. */
export function drawDesignBack(
  page: PDFPage,
  back: DesignBack,
  color: RGB,
  c: DesignContent,
  f: DesignFonts,
  ox: number,
  oy: number,
  W: number,
  H: number,
  b: number,
) {
  clipRect(page, ox - b, oy - b, W + 2 * b, H + 2 * b, () => {
    page.drawRectangle({ x: ox - b, y: oy - b, width: W + 2 * b, height: H + 2 * b, color });
    const fg = onColor(color);
    if (back === 'initials') {
      const ini = initialsOf(c.business || c.name) || '·';
      const t = fit(f.serifBold, ini, Math.min(H * 0.62, 64), W * 0.7);
      page.drawText(t.text, {
        x: ox + (W - f.serifBold.widthOfTextAtSize(t.text, t.size)) / 2,
        y: oy + H / 2 - t.size * 0.3,
        size: t.size,
        font: f.serifBold,
        color: fg,
      });
      if (c.business)
        spaced(page, c.business.toUpperCase(), ox + W / 2, oy + SAFE + 8, {
          font: f.regular,
          size: 6.4,
          color: fg,
          sp: 1.6,
          maxW: W - 2 * SAFE,
          align: 'center',
        });
      return;
    }
    const dot = tone(color, fg === WHITE ? 0.2 : -0.12);
    for (let yy = oy - b + 4; yy < oy + H + b; yy += 8) {
      for (let xx = ox - b + 4 + (Math.round((yy - oy) / 8) % 2 ? 4 : 0); xx < ox + W + b; xx += 8) page.drawCircle({ x: xx, y: yy, size: 1, color: dot });
    }
    const r = Math.min(W, H) * 0.3;
    page.drawCircle({ x: ox + W / 2, y: oy + H / 2, size: r + 4, color });
    mark(page, c, f, ox + W / 2, oy + H / 2, r, color);
  });
}
