import { z } from 'zod';

/**
 * Members' public pages (owner, 2026-12-10): the link page / digital card at /l/<slug> and the Google review page at
 * /r/<slug>. Saved to the member's profile and editable. These rules are checked again in the database.
 */

export const pageThemes = [
  { value: 'teal', label: 'Teal', bg: '#006d6d', fg: '#ffffff' },
  { value: 'navy', label: 'Navy', bg: '#1e3a5f', fg: '#ffffff' },
  { value: 'charcoal', label: 'Charcoal', bg: '#2f2f2f', fg: '#ffffff' },
  { value: 'forest', label: 'Forest', bg: '#2d5a3d', fg: '#ffffff' },
  { value: 'plum', label: 'Plum', bg: '#5b2c5f', fg: '#ffffff' },
  { value: 'sunset', label: 'Sunset', bg: '#a4472a', fg: '#ffffff' },
] as const;
export type PageTheme = (typeof pageThemes)[number]['value'];
export const themeOf = (t: string) => pageThemes.find((x) => x.value === t) ?? pageThemes[0];

/** Kinds of link page button. `value` is what the member types (a web address, a phone number or an email). */
export const buttonKinds = [
  { value: 'website', label: 'Website', placeholder: 'https://yourbusiness.com', input: 'url' },
  { value: 'call', label: 'Call', placeholder: '(650) 555-0123', input: 'phone' },
  { value: 'text', label: 'Text', placeholder: '(650) 555-0123', input: 'phone' },
  { value: 'email', label: 'Email', placeholder: 'you@yourbusiness.com', input: 'email' },
  { value: 'book', label: 'Book a time', placeholder: 'https://calendly.com/you', input: 'url' },
  { value: 'review', label: 'Leave a review', placeholder: 'https://g.page/r/…/review', input: 'url' },
  { value: 'pay', label: 'Pay online', placeholder: 'https://paypal.me/you', input: 'url' },
  { value: 'social', label: 'Social profile', placeholder: 'https://instagram.com/you', input: 'url' },
  { value: 'video', label: 'Video', placeholder: 'https://youtube.com/watch?v=…', input: 'url' },
  { value: 'other', label: 'Other link', placeholder: 'https://…', input: 'url' },
] as const;
export type ButtonKind = (typeof buttonKinds)[number]['value'];
const OTHER = buttonKinds[buttonKinds.length - 1]!;
export const kindOf = (k: string) => buttonKinds.find((b) => b.value === k) ?? OTHER;

export type PageButton = { id: string; kind: ButtonKind; label: string; value: string };

const PHONE = /^\+?[0-9().\-\s]{7,25}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function isHttpsUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !!u.hostname && u.hostname.includes('.');
  } catch {
    return false;
  }
}

/** The link a button opens, or null when its value doesn't fit its kind. */
export function buttonHref(b: Pick<PageButton, 'kind' | 'value'>): string | null {
  const v = b.value.trim();
  const input = kindOf(b.kind).input;
  if (input === 'phone') {
    if (!PHONE.test(v)) return null;
    const digits = v.replace(/[^0-9+]/g, '');
    return `${b.kind === 'text' ? 'sms' : 'tel'}:${digits}`;
  }
  if (input === 'email') return EMAIL.test(v) && v.length <= 200 ? `mailto:${v}` : null;
  return isHttpsUrl(v) ? v : null;
}

/** Same pattern as the database check on member_pages.google_review_url. */
export const GOOGLE_REVIEW_URL =
  /^https:\/\/(g\.page\/r\/[A-Za-z0-9_-]+(\/review)?\/?|search\.google\.com\/local\/writereview\?placeid=[A-Za-z0-9_-]+|www\.google\.com\/maps\/place\/[^ ]+|maps\.app\.goo\.gl\/[A-Za-z0-9]+|g\.co\/kgs\/[A-Za-z0-9]+)$/i;

export const isGoogleReviewUrl = (v: string) => v.length <= 500 && GOOGLE_REVIEW_URL.test(v.trim());

const buttonSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    kind: z.enum(buttonKinds.map((b) => b.value) as [ButtonKind, ...ButtonKind[]]),
    label: z.string().trim().min(1, 'Give the button a label').max(40, 'Keep the label to 40 characters'),
    value: z.string().trim().min(1, 'Fill in where the button goes').max(500),
  })
  .refine((b) => buttonHref(b) !== null, { message: 'That doesn’t look right for this kind of button', path: ['value'] });

export const linkPageSchema = z.object({
  businessName: z.string().trim().min(1, 'Enter your business name').max(120),
  headline: z
    .string()
    .trim()
    .max(160, 'Keep the headline to 160 characters')
    .optional()
    .transform((v) => v || null),
  theme: z.enum(pageThemes.map((t) => t.value) as [PageTheme, ...PageTheme[]]),
  showOnProfile: z.boolean(),
  buttons: z.array(buttonSchema).max(20, 'Up to 20 buttons'),
});

export const reviewPageSchema = z.object({
  businessName: z.string().trim().min(1, 'Enter your business name').max(120),
  googleReviewUrl: z
    .string()
    .trim()
    .refine(
      isGoogleReviewUrl,
      'Paste the review link from your Google Business Profile (it starts with https://g.page/r/ or https://search.google.com/local/writereview)',
    ),
  showOnProfile: z.boolean(),
});

/** Default buttons for a new link page, from the member's profile. */
export function starterButtons(p: { website?: string | null; phone?: string | null; email?: string | null }): PageButton[] {
  const out: PageButton[] = [];
  if (p.phone && PHONE.test(p.phone)) out.push({ id: 'call', kind: 'call', label: 'Call me', value: p.phone });
  if (p.email && EMAIL.test(p.email)) out.push({ id: 'email', kind: 'email', label: 'Email me', value: p.email });
  if (p.website) {
    const w = /^https?:\/\//i.test(p.website) ? p.website.replace(/^http:/i, 'https:') : `https://${p.website}`;
    if (isHttpsUrl(w)) out.push({ id: 'website', kind: 'website', label: 'Visit my website', value: w });
  }
  return out;
}

/** A short, unique-looking id for a new button. */
export function newButtonId(existing: readonly { id: string }[]): string {
  for (let i = 1; i < 1000; i++) {
    const id = `b${i}`;
    if (!existing.some((b) => b.id === id)) return id;
  }
  return `b${Date.now()}`;
}

/** Public page paths. */
export const linkPagePath = (slug: string) => `/l/${slug}`;
export const reviewPagePath = (slug: string) => `/r/${slug}`;

/** Parses stored buttons, dropping anything that no longer passes the rules. */
export function readButtons(raw: unknown): PageButton[] {
  if (!Array.isArray(raw)) return [];
  const out: PageButton[] = [];
  for (const r of raw) {
    const parsed = buttonSchema.safeParse(r);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

/** Review page: three neutral questions answered in the client's own words (owner, 2026-12-10). */
export const reviewQuestions = [
  { id: 'q1', label: 'What did you come to us for?' },
  { id: 'q2', label: 'How did it go? What stood out, good or bad?' },
  { id: 'q3', label: 'Anything you would tell someone thinking of using us?' },
] as const;

/** The client's answers joined into one review, each ending with a full stop. */
export function joinAnswers(a: Record<string, string>): string {
  return reviewQuestions
    .map((q) => (a[q.id] ?? '').trim())
    .filter(Boolean)
    .map((t) => (/[.!?]$/.test(t) ? t : `${t}.`))
    .join(' ');
}
