import 'server-only';

import { canvaEmbedUrl, isCanvaShortLink } from './slides';

/**
 * Canva's embed link for any Canva link a presenter pastes (owner, 2026-12-04), or null when it isn't a Canva design.
 * Short canva.link links are followed (one redirect, 5 seconds at most) to find the design.
 */
export async function resolveCanvaLink(raw: string): Promise<string | null> {
  const direct = canvaEmbedUrl(raw);
  if (direct || !isCanvaShortLink(raw)) return direct;
  try {
    const v = raw.trim();
    const res = await fetch(/^https?:\/\//i.test(v) ? v : `https://${v}`, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    const to = res.headers.get('location');
    return to ? canvaEmbedUrl(new URL(to, 'https://canva.link').toString()) : null;
  } catch {
    return null;
  }
}
