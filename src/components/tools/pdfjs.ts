'use client';

/**
 * pdf.js in the browser for the tools (card preview, PDF toolkit), set up the same way as the meeting slides:
 * the worker file is copied to /vendor by scripts/copy-pdf-worker.mjs, and eval is off.
 */
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> };
};
export type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage>; destroy: () => Promise<void> };

export async function openPdf(bytes: Uint8Array): Promise<PdfDoc> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  return pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise as unknown as Promise<PdfDoc>;
}

/** Draws one page (1-based) into a canvas, `cssWidth` pixels wide on screen. */
export async function drawPage(doc: PdfDoc, n: number, canvas: HTMLCanvasElement, cssWidth: number): Promise<{ width: number; height: number }> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const vp = page.getViewport({ scale: (cssWidth / base.width) * ratio });
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${Math.round(vp.height / ratio)}px`;
  const ctx = canvas.getContext('2d');
  if (ctx) await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { width: base.width, height: base.height };
}

/** Renders a page to a JPEG (for shrinking a PDF), at `dpi` dots per inch. */
export async function pageToJpeg(doc: PdfDoc, n: number, dpi: number, quality: number): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: dpi / 72 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('jpeg');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: base.width, height: base.height };
}
