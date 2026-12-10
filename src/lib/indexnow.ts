import 'server-only';
import { CANONICAL_ORIGIN, INDEXNOW_KEY } from './seo';

/**
 * Tells Bing, Yandex, Seznam and Naver (and through Bing: Copilot and DuckDuckGo) that public pages changed, so they
 * recrawl within minutes instead of days (search plan, 2026-12-10). Production only; failures are ignored, because a
 * missed ping only means the search engines find the change on their next normal crawl.
 */
export async function pingIndexNow(urls: string[]): Promise<void> {
  if (process.env.VERCEL_ENV !== 'production' || urls.length === 0) return;
  try {
    await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(CANONICAL_ORIGIN).host,
        key: INDEXNOW_KEY,
        keyLocation: `${CANONICAL_ORIGIN}/${INDEXNOW_KEY}.txt`,
        urlList: urls.slice(0, 10_000),
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Ignored on purpose (see above).
  }
}
