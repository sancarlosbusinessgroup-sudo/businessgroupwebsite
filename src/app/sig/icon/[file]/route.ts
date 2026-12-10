import sharp from 'sharp';
import { iconSvg, parseIconFile } from '@/lib/tools/signature-icons';

/**
 * Email signature icons (owner, 2026-12-10): /sig/icon/circle-phone-008080.png. Email apps don't show SVG, so the
 * icon is drawn as a PNG in the member's colour. The same address always gives the same picture, so it is cached.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const parsed = parseIconFile((await params).file);
  if (!parsed) return new Response('Not found', { status: 404 });
  const png = await sharp(Buffer.from(iconSvg(parsed.style, parsed.kind, parsed.hex)))
    .png()
    .toBuffer();
  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
