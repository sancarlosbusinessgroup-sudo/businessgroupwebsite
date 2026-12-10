/**
 * Visit counting (Vercel Web Analytics; owner, 2026-12-10).
 *
 * Only the page address is sent, with no cookies. Before it leaves the browser, anything in the address that could
 * identify a person or open a private page is taken out:
 * - everything after the "?" except campaign tags (utm_source, utm_medium, ...), so sign-in codes, invite codes and
 *   "come back to" addresses are never sent;
 * - the personal code in a guest survey link (/guest-survey/<code>).
 */

/** The only query parameters that are kept: the standard campaign tags. */
const KEEP: ReadonlySet<string> = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id']);

/** Address parts that are personal codes, replaced by a fixed word. */
const HIDDEN_PARTS: readonly [RegExp, string][] = [[/^(\/guest-survey\/)[^/]+/, '$1[token]']];

/** The address that is safe to count: no codes, no personal query values. Returns the input if it is not an address. */
export function cleanAnalyticsUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw.split(/[?#]/)[0] ?? raw;
  }
  let path = url.pathname;
  for (const [pattern, replacement] of HIDDEN_PARTS) path = path.replace(pattern, replacement);
  const kept = new URLSearchParams();
  for (const [key, value] of url.searchParams) if (KEEP.has(key)) kept.append(key, value);
  const query = kept.toString();
  return `${url.origin}${path}${query ? `?${query}` : ''}`;
}
