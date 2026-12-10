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

/**
 * YouTube switch-over (owner, 2026-12-10: "Lets host the videos on youtube instead"). The owner uploads each video to
 * YouTube as Unlisted; its 11-character video id goes here, keyed by folder and file name. A video with an id plays from
 * YouTube; one without still plays from public/videos/. Once every id is in, the files in public/videos/ can be deleted.
 */
export const guideYouTubeIds: Readonly<Record<string, string>> = {
  // 'members-guide/members-guide-full': 'xxxxxxxxxxx',
  // 'admins-guide/10-guests': 'xxxxxxxxxxx',
};

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** The YouTube video id for a guide video, or null to play the file on the site. */
export function youTubeIdFor(folder: string, file: string, ids: Readonly<Record<string, string>> = guideYouTubeIds): string | null {
  const id = ids[`${folder}/${file}`];
  return id && YT_ID.test(id) ? id : null;
}

/** The privacy-enhanced YouTube player address (no cookies until the visitor plays the video). */
export function youTubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;
}

/** Accepts a YouTube link in any common form (watch, youtu.be, shorts, embed) and returns the video id. */
export function parseYouTubeId(link: string): string | null {
  const s = link.trim();
  if (YT_ID.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    let id: string | null = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] ?? null;
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = u.searchParams.get('v') ?? (u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1] ?? null);
    }
    return id && YT_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
