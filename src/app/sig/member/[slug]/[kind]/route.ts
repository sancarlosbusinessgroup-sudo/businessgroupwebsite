import sharp, { type OverlayOptions } from 'sharp';
import { mediaUrl } from '@/lib/env';
import { publicClient } from '@/lib/supabase/public';

/**
 * A member's photo or logo for their email signature (owner, 2026-12-10): /sig/member/<slug>/photo.png and
 * /sig/member/<slug>/logo.png. Profile pictures are stored as WebP, which classic Outlook can't show, and Outlook
 * ignores rounded corners; this sends a PNG, with the photo already cut into a circle (?shape=circle, optional
 * ?ring=<hex> for a coloured ring) or a rounded square (?shape=square).
 * Only for members a visitor can already see in the public directory, read with the visitor's (anon) access.
 */
const SIZE = 240;

export async function GET(req: Request, { params }: { params: Promise<{ slug: string; kind: string }> }) {
  const { slug, kind } = await params;
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || (kind !== 'photo.png' && kind !== 'logo.png')) return new Response('Not found', { status: 404 });
  const url = new URL(req.url);
  const { data } = await publicClient()
    .from('profiles')
    .select('avatar_path, logo_path')
    .eq('slug', slug)
    // Past members are never 'approved' (profiles_past_member_inactive), and visitors can't read is_past_member.
    .eq('status', 'approved')
    .eq('show_in_directory', true)
    .maybeSingle();
  const path = kind === 'photo.png' ? data?.avatar_path : data?.logo_path;
  const src = mediaUrl('profile-media', path);
  if (!src || src.startsWith('/')) return new Response('Not found', { status: 404 });
  const res = await fetch(src);
  if (!res.ok) return new Response('Not found', { status: 404 });
  const input = Buffer.from(await res.arrayBuffer());

  let png: Buffer;
  if (kind === 'logo.png') {
    png = await sharp(input).resize(400, 400, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  } else {
    const shape = url.searchParams.get('shape') === 'square' ? 'square' : 'circle';
    const ring = url.searchParams.get('ring');
    const ringHex = ring && /^[0-9a-f]{6}$/i.test(ring) ? ring : null;
    const mask =
      shape === 'circle'
        ? `<svg width="${SIZE}" height="${SIZE}"><circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2}" fill="#fff"/></svg>`
        : `<svg width="${SIZE}" height="${SIZE}"><rect width="${SIZE}" height="${SIZE}" rx="14" fill="#fff"/></svg>`;
    const layers: OverlayOptions[] = [{ input: Buffer.from(mask), blend: 'dest-in' }];
    if (ringHex && shape === 'circle') {
      layers.push({
        input: Buffer.from(
          `<svg width="${SIZE}" height="${SIZE}"><circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2 - 5}" fill="none" stroke="#${ringHex}" stroke-width="10"/></svg>`,
        ),
      });
    }
    png = await sharp(input).resize(SIZE, SIZE, { fit: 'cover' }).ensureAlpha().composite(layers).png().toBuffer();
  }
  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=86400' },
  });
}
