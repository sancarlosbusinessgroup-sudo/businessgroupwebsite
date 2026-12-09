/**
 * Links to one video guide chapter (owner, 2026-12-09: "Links to single chapters").
 *
 * A chapter's link is its page with `?chapter=<slug>`, e.g. /admin/video-guides?chapter=guests. A query string (not a
 * #hash) so it survives the log-in page: someone who isn't logged in yet comes back to the same chapter afterwards.
 * The slug is the chapter's file name without its number, so links keep working when chapters are renumbered.
 */

export const FULL_TOUR_SLUG = 'full-tour';

/** `10-guests` → `guests`. */
export function chapterSlug(file: string): string {
  return file.replace(/^\d+-/, '');
}

/** The chapter asked for in the address, if it is one of `slugs`; anything else is ignored. */
export function linkedChapter(param: string | string[] | undefined, slugs: readonly string[]): string | null {
  const value = Array.isArray(param) ? param[0] : param;
  return value && slugs.includes(value) ? value : null;
}

/** The page's own path with the chapter, e.g. `/video-guides?chapter=meetings`. */
export function chapterPath(pagePath: string, slug: string): string {
  return `${pagePath}?chapter=${encodeURIComponent(slug)}`;
}
