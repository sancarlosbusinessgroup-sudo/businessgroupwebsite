// Meeting slide deck: which slides exist, their default order and labels.
// The standard order follows the official agenda in the Procedures (effective October 19, 2026).

export const SLIDE_KEYS = [
  'welcome',
  'agenda',
  'networking',
  'call_to_order',
  'visitor_path',
  'leadership',
  'guests',
  'infomercials',
  'asks',
  'statistics',
  'leaderboards',
  'champion',
  'five_minute',
  'five_qa',
  'ten_minute',
  'ten_qa',
  'announcements',
  'visitors_thanks',
  'adjourn',
] as const;
export type SlideKey = (typeof SLIDE_KEYS)[number];

/** Standard deck (owner's order, 2026-10-21; "Visitors" added and "Introduction of guests" taken out 2026-10-22;
 *  "BARP Champion" added and the two question slides taken out 2026-10-23;
 *  "Introduction of Visitors" back, after the infomercials, 2026-10-24).
 *  "Today's agenda", "This week we're looking for…", the question slides and "Thank you, visitors"
 *  stay available: tick them on the Customize slides page to add them to a meeting. */
export const DEFAULT_SLIDES: SlideKey[] = [
  'welcome',
  'networking',
  'call_to_order',
  'visitor_path',
  'leadership',
  'infomercials',
  'guests',
  'statistics',
  'leaderboards',
  'champion',
  'five_minute',
  'ten_minute',
  'announcements',
  'adjourn',
];

type SlideInfo = { label: string; time?: string };
const info: Record<SlideKey, SlideInfo> = {
  welcome: { label: 'Logo' },
  agenda: { label: 'Today’s agenda' },
  networking: { label: 'Welcome (open networking)', time: '8:15' },
  call_to_order: { label: 'Let’s begin (meeting called to order)', time: '8:30' },
  visitor_path: { label: 'Visitors (how to join)' },
  leadership: { label: 'Meet the Management Team', time: '8:31' },
  guests: { label: 'Introduction of Visitors' },
  infomercials: { label: '30-second infomercial and 30-second reporting', time: '8:33' },
  asks: { label: 'This week we’re looking for…', time: '8:33' },
  statistics: { label: 'Statistics', time: '9:00' },
  leaderboards: { label: 'Leaderboards', time: '9:00' },
  champion: { label: 'BARP Champion' },
  five_minute: { label: '5-minute educational presentation', time: '9:05' },
  five_qa: { label: 'Questions for the 5-minute presentation', time: '9:10' },
  ten_minute: { label: '10-minute presentation', time: '9:11' },
  ten_qa: { label: 'Questions for the 10-minute presentation', time: '9:21' },
  announcements: { label: 'Announcements', time: '9:26' },
  visitors_thanks: { label: 'Thank you, visitors', time: '9:29' },
  adjourn: { label: 'Adjourn', time: '9:45' },
};
export const slideLabel = (k: SlideKey) => info[k].label;
export const slideTime = (k: SlideKey) => info[k].time ?? null;
export const isSlideKey = (v: unknown): v is SlideKey => typeof v === 'string' && (SLIDE_KEYS as readonly string[]).includes(v);

/** Slide names used before the October 2026 agenda, so saved settings keep working. */
const LEGACY: Record<string, SlideKey> = {
  phones: 'call_to_order',
  introductions: 'leadership',
  newcomers: 'guests',
  roundtable: 'infomercials',
  visitors: 'visitors_thanks',
  summary: 'statistics',
  events: 'announcements',
  closing: 'adjourn',
};
export const toSlideKey = (v: unknown): SlideKey | null => (isSlideKey(v) ? v : typeof v === 'string' && LEGACY[v] ? LEGACY[v] : null);

/** Saved per-meeting order, cleaned up; falls back to the standard agenda. */
export function resolveSlides(saved: readonly string[] | null | undefined): SlideKey[] {
  const out: SlideKey[] = [];
  for (const raw of saved ?? []) {
    const k = toSlideKey(raw);
    if (k && !out.includes(k)) out.push(k);
  }
  return out.length ? out : [...DEFAULT_SLIDES];
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export type SlideNotes = Partial<Record<SlideKey, string>>;

/** Saved extra text per slide, keeping only known slides and non-empty text. */
export function resolveNotes(saved: unknown): SlideNotes {
  const out: SlideNotes = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  for (const [raw, v] of Object.entries(saved as Record<string, unknown>)) {
    const k = toSlideKey(raw);
    if (k && typeof v === 'string' && v.trim() && !out[k]) out[k] = v.trim();
  }
  return out;
}

// --- Added slides: uploaded images / PDFs and YouTube videos --------------------------------------

export const MEDIA_MAX_BYTES = 20 * 1024 * 1024;
export const PDF_MAX_PAGES = 40;
export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'] as const;

// PowerPoint files play inside the slide through Microsoft's free online viewer, which reads the file through a
// short-lived private link. Its limit for PowerPoint files is 10 MB.
export const PPT_TYPE = 'application/vnd.ms-powerpoint';
export const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const POWERPOINT_TYPES = [PPT_TYPE, PPTX_TYPE] as const;
export const POWERPOINT_MAX_BYTES = 10 * 1024 * 1024;
/** What the file picker accepts: images, PDF and PowerPoint (by type and by extension, as some computers send no type for .ppt). */
export const UPLOAD_ACCEPT = [...MEDIA_TYPES, ...POWERPOINT_TYPES, '.ppt', '.pptx'].join(',');

/** 'ppt' / 'pptx' for a PowerPoint file (by its type, or its name when the computer gave no type), else null. */
export function powerPointExt(file: { name: string; type: string }): 'ppt' | 'pptx' | null {
  if (file.type === PPTX_TYPE) return 'pptx';
  if (file.type === PPT_TYPE) return 'ppt';
  const m = /\.(pptx?)$/i.exec(file.name);
  return m && (!file.type || file.type === 'application/octet-stream' || file.type === 'application/zip') ? (m[1]!.toLowerCase() as 'ppt' | 'pptx') : null;
}

/** Microsoft's online viewer for a file at a (signed) link: `embed` plays inside the slide, `view` is the full page. */
export function officeViewerUrl(fileUrl: string, mode: 'embed' | 'view' = 'embed'): string {
  return `https://view.officeapps.live.com/op/${mode}.aspx?src=${encodeURIComponent(fileUrl)}`;
}

/** YouTube video id (and start time) from the usual link shapes, or null. */
export function parseYouTube(input: string): { id: string; start: number } | null {
  let url: URL;
  try {
    url = new URL(input.trim().match(/^https?:\/\//i) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0] ?? null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      id = m?.[1] ?? null;
    }
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const t = url.searchParams.get('t') ?? url.searchParams.get('start');
  let start = 0;
  if (t) {
    const hms = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (hms) start = Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0);
  }
  return { id, start: Number.isFinite(start) && start > 0 ? Math.min(start, 86_400) : 0 };
}

// --- Canva presentations (owner, 2026-12-04) -------------------------------------------------------
// Any Canva design link (edit, view, present or embed) becomes Canva's embed link, which shows the whole presentation
// inside the slide with Canva's own page arrows. The design must be shared as "Anyone with the link can view".

const CANVA_ID = /^[A-Za-z0-9_-]{6,40}$/;

/** Canva's embed link for a Canva design link, or null when it isn't one. Short canva.link links are resolved on the server first. */
export function canvaEmbedUrl(input: string): string | null {
  let url: URL;
  try {
    const v = input.trim();
    url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'canva.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'design' || !parts[1] || !CANVA_ID.test(parts[1])) return null;
  // /design/<id>/<share token>/<edit|view|watch|…> or /design/<id>/<edit|view|watch>
  const token = parts[2] && !['edit', 'view', 'watch', 'present'].includes(parts[2]) && CANVA_ID.test(parts[2]) ? parts[2] : null;
  return `https://www.canva.com/design/${parts[1]}${token ? `/${token}` : ''}/view?embed`;
}

/** True for a link stored as a Canva presentation (shown full size in the slide straight away). */
export function isCanvaUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.hostname === 'www.canva.com' && u.pathname.startsWith('/design/') && u.searchParams.has('embed');
  } catch {
    return false;
  }
}

/** Slides whose added materials open in a new tab from the slide itself instead of showing as slides of their own (owner, 2026-12-07). */
export const PRESENTER_SLIDES = ['five_minute', 'ten_minute'] as const;

export function isPresenterSlide(key: string): boolean {
  return (PRESENTER_SLIDES as readonly string[]).includes(key);
}

/**
 * Where a presentation material opens in a new tab: a link as it was given (a Canva design without the embed
 * switch), a file or YouTube video through the members-only material page, which makes a fresh link each time.
 */
export function materialHref(meetingSlug: string, m: { id: string; kind: string; url: string | null }): string | null {
  if (m.kind === 'link') return m.url ? m.url.replace(/\?embed$/, '') : null;
  return `/present/${encodeURIComponent(meetingSlug)}/material/${encodeURIComponent(m.id)}`;
}

/** Short name of a material's type, as shown under its name. */
export function materialKindLabel(m: { kind: string; url: string | null; pageCount?: number }): string {
  if (m.kind === 'link') return isCanvaUrl(m.url) ? 'Canva presentation' : 'Website';
  if (m.kind === 'pdf') return m.pageCount && m.pageCount > 1 ? `PDF · ${m.pageCount} pages` : 'PDF';
  if (m.kind === 'powerpoint') return 'PowerPoint';
  if (m.kind === 'youtube') return 'YouTube video';
  return 'Image';
}

/** Canva's short share links (canva.link/…), which the server follows to the design link. */
export function isCanvaShortLink(input: string): boolean {
  try {
    const v = input.trim();
    return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname.toLowerCase() === 'canva.link';
  } catch {
    return false;
  }
}

/** A website link that can be shown inside a slide: https only, no spaces, at most 2000 characters. */
export function parseWebsite(input: string): string | null {
  const v = input.trim();
  if (!v || v.length > 2000 || /\s/.test(v)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return null;
  return url.toString();
}

// --- Timers that can be switched off per meeting -------------------------------------------------

/**
 * Where timers appear: the timed slides. The presenters' added materials no longer have slides of their own (they open in a
 * new tab from the presentation slide, owner 2026-12-07), so their timer switches are gone; a saved one is ignored.
 */
export const TIMER_KEYS = ['infomercials', 'five_minute', 'five_qa', 'ten_minute', 'ten_qa'] as const;
export type TimerKey = (typeof TIMER_KEYS)[number];
export type TimerSettings = Record<TimerKey, boolean>;

export const timerLabels: Record<TimerKey, string> = {
  infomercials: '30-second infomercial and 30-second reporting',
  five_minute: '5-minute presentation slide',
  five_qa: 'Questions for the 5-minute presentation',
  ten_minute: '10-minute presentation slide',
  ten_qa: 'Questions for the 10-minute presentation',
};

/** Saved timer switches. Timers are off unless switched on (owner, 2026-10-22). */
export function resolveTimers(saved: unknown): TimerSettings {
  const obj = saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  return Object.fromEntries(TIMER_KEYS.map((k) => [k, obj[k] === true])) as TimerSettings;
}

/** File sizes for people: "512 KB", "3.4 MB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** The free Supabase plan's file storage (1 GB), for the Admin → Presentation materials summary. */
export const STORAGE_PLAN_BYTES = 1024 * 1024 * 1024;
