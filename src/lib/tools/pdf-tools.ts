import { PDFDocument, degrees } from 'pdf-lib';

/**
 * PDF toolkit (owner, 2026-12-10). Everything runs in the member's browser: files are never uploaded.
 * Shrinking (re-drawing pages as images) uses pdf.js in the component; the rest is here and unit-tested.
 */

export const PDF_MAX_BYTES = 50 * 1024 * 1024;

/** "1-3, 5, 8-" → zero-based page indexes for a document with `count` pages. Null when the text isn't valid. */
export function parseRanges(text: string, count: number): number[] | null {
  const out: number[] = [];
  const parts = text
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  for (const part of parts) {
    const m = /^(\d+)?\s*(-)?\s*(\d+)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) return null;
    const a = m[1] ? Number(m[1]) : 1;
    const b = m[2] ? (m[3] ? Number(m[3]) : count) : a;
    if (a < 1 || b < a || b > count) return null;
    for (let i = a; i <= b; i++) out.push(i - 1);
  }
  return out;
}

export async function pageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}

/** Joins whole documents in the order given. */
export async function mergePdfs(files: readonly Uint8Array[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const bytes of files) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = await out.copyPages(src, src.getPageIndices());
    for (const p of pages) out.addPage(p);
  }
  return out.save();
}

/** A new document with only the chosen pages, in that order. */
export async function extractPages(bytes: Uint8Array, indexes: readonly number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, [...indexes]);
  for (const p of pages) out.addPage(p);
  return out.save();
}

/** One document per page. */
export async function splitEveryPage(bytes: Uint8Array): Promise<Uint8Array[]> {
  const n = await pageCount(bytes);
  const out: Uint8Array[] = [];
  for (let i = 0; i < n; i++) out.push(await extractPages(bytes, [i]));
  return out;
}

/** Turns the chosen pages (all when empty) by 90, 180 or 270 degrees. */
export async function rotatePages(bytes: Uint8Array, by: 90 | 180 | 270, indexes: readonly number[] = []): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pick = indexes.length ? new Set(indexes) : null;
  doc.getPages().forEach((p, i) => {
    if (!pick || pick.has(i)) p.setRotation(degrees((p.getRotation().angle + by) % 360));
  });
  return doc.save();
}

export type ImageInput = { bytes: Uint8Array; type: 'png' | 'jpg' };

/** Photos or scans → one PDF, one image per Letter page, fitted with a half-inch margin. */
export async function imagesToPdf(images: readonly ImageInput[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const W = 612;
  const H = 792;
  const M = 36;
  for (const img of images) {
    const e = img.type === 'png' ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
    const landscape = e.width > e.height;
    const pw = landscape ? H : W;
    const ph = landscape ? W : H;
    const page = doc.addPage([pw, ph]);
    const s = Math.min((pw - 2 * M) / e.width, (ph - 2 * M) / e.height, 1.5);
    const w = e.width * s;
    const h = e.height * s;
    page.drawImage(e, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  return doc.save();
}

/**
 * Places a signature image (PNG) on one page. `x`, `y` are fractions of the page from its top-left corner (where the
 * member tapped), `width` is a fraction of the page width.
 */
export async function stampSignature(bytes: Uint8Array, png: Uint8Array, pageIndex: number, x: number, y: number, width: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const page = doc.getPage(pageIndex);
  const sig = await doc.embedPng(png);
  const { width: pw, height: ph } = page.getSize();
  const w = Math.max(0.05, Math.min(width, 0.9)) * pw;
  const h = (sig.height / sig.width) * w;
  const left = Math.max(0, Math.min(x * pw - w / 2, pw - w));
  const bottom = Math.max(0, Math.min(ph - y * ph - h / 2, ph - h));
  page.drawImage(sig, { x: left, y: bottom, width: w, height: h });
  return doc.save();
}

export const pdfName = (base: string, suffix: string) =>
  `${
    base
      .replace(/\.pdf$/i, '')
      .replace(/[^A-Za-z0-9 ._-]/g, '')
      .trim() || 'document'
  }-${suffix}.pdf`;
