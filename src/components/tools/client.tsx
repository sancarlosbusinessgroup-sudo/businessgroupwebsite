'use client';

import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** A QR code as a PNG data URL (dark on white, quiet zone included). */
export async function qrDataUrl(text: string, size = 600, dark = '#111111'): Promise<string> {
  return QRCode.toDataURL(text, { width: size, margin: 2, errorCorrectionLevel: 'M', color: { dark, light: '#ffffff' } });
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Saves bytes or a data URL as a file download. */
export function download(data: Uint8Array | string, name: string, type = 'application/pdf') {
  const url = typeof data === 'string' ? data : URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof data !== 'string') setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Loads an image (profile photo or logo, any format the browser shows) and returns it as PNG bytes, square-cropped
 * when `square` is set. Null when it can't be loaded (for example a missing file).
 */
export async function imageAsPng(url: string | null | undefined, max = 600, square = false): Promise<Uint8Array | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const side = square ? Math.min(bmp.width, bmp.height) : 0;
    const sw = square ? side : bmp.width;
    const sh = square ? side : bmp.height;
    const scale = Math.min(1, max / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sw * scale);
    canvas.height = Math.round(sh * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bmp, square ? (bmp.width - side) / 2 : 0, square ? (bmp.height - side) / 2 : 0, sw, sh, 0, 0, canvas.width, canvas.height);
    return dataUrlToBytes(canvas.toDataURL('image/png'));
  } catch {
    return null;
  }
}

/** A QR code image for a link, with a download button. */
export function QrCode({ url, fileName, size = 168 }: { url: string; fileName: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    qrDataUrl(url, 900).then((d) => live && setSrc(d));
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <div className="flex flex-col items-start gap-2">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={size} height={size} alt={`QR code for ${url}`} className="border-line rounded-lg border bg-white" />
      ) : (
        <span className="bg-line-soft block rounded-lg" style={{ width: size, height: size }} aria-hidden="true" />
      )}
      <button type="button" className="btn btn-outline btn-sm" disabled={!src} onClick={() => src && download(src, fileName, 'image/png')}>
        Download QR code
      </button>
    </div>
  );
}

/** A button that copies text and says so. */
export function CopyButton({ text, label = 'Copy', className = 'btn btn-outline btn-sm' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setDone(true);
            setTimeout(() => setDone(false), 2500);
          } catch {
            setDone(false);
          }
        }}
      >
        {done ? '✓ Copied' : label}
      </button>
      <span className="sr-only" aria-live="polite">
        {done ? 'Copied to clipboard' : ''}
      </span>
    </>
  );
}

/** Status line under a form: success or error, read out by screen readers. */
export function StatusLine({ result }: { result: { ok: boolean; message?: string } | null }) {
  return (
    <p role="status" aria-live="polite" className={`m-0 min-h-6 text-[15px] font-semibold ${result?.ok ? 'text-green-ink' : 'text-red'}`}>
      {result?.message ?? ''}
    </p>
  );
}
