import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { NAME_IMAGE_TEXT } from '@/lib/tools/signature';

/**
 * A handwritten name for email signatures (owner, 2026-12-10): /sig/name.png?t=Morgan%20Member&f=flowing&c=1f1f1f.
 * Email apps only have a few fonts, so a handwritten name is sent as a small picture. Drawn at twice the size it is
 * shown, on white so it stays readable in dark mode. Only names (letters, spaces, . ' -) up to 60 characters.
 * Fonts: Great Vibes and Sacramento (SIL Open Font License, assets/fonts/signature).
 */
const fonts = {
  flowing: { family: 'Great Vibes', file: 'great-vibes.ttf', size: 40 },
  signature: { family: 'Sacramento', file: 'sacramento.ttf', size: 40 },
} as const;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const text = (url.searchParams.get('t') ?? '').trim().replace(/\s+/g, ' ');
  const f = url.searchParams.get('f');
  const c = url.searchParams.get('c') ?? '1f1f1f';
  if (!NAME_IMAGE_TEXT.test(text) || (f !== 'flowing' && f !== 'signature') || !/^[0-9a-f]{6}$/i.test(c)) {
    return new Response('Not found', { status: 404 });
  }
  const font = fonts[f];
  const fontfile = join(process.cwd(), 'assets', 'fonts', 'signature', font.file);
  await readFile(fontfile); // fails loudly (500) if the font file wasn't deployed
  // The text is limited to letters, spaces and . ' - by NAME_IMAGE_TEXT, so it can't break the markup.
  const drawn = await sharp({
    text: { text: `<span foreground="#${c}">${text.replace(/'/g, '&apos;')}</span>`, font: `${font.family} ${font.size}`, fontfile, rgba: true, dpi: 144 },
  })
    .png()
    .toBuffer();
  const png = await sharp(drawn)
    .extend({ top: 6, bottom: 6, left: 4, right: 8, background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .flatten({ background: '#ffffff' })
    .png()
    .toBuffer();
  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
