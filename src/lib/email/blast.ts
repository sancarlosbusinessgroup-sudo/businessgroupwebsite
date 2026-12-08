// Admin → Email Blast (owner, 2026-12-05): a custom email written by an admin, in the same design as every other
// site email. It comes from Bay Area Referral Partners: the From name, the sign-off and the footer name the group, never
// the admin who wrote it. Pure (no I/O) so the page can preview it as you type and the tests can check it.

import { site } from '../content';
import { layout, type Email } from './templates';

export const BLAST_AUDIENCES = ['members', 'management', 'selected'] as const;
export type BlastAudience = (typeof BLAST_AUDIENCES)[number];

export const blastAudienceLabels: Record<BlastAudience, string> = {
  members: 'All members',
  management: 'Management Team (admins)',
  selected: 'Only the members I pick',
};

export const BLAST_LIMITS = { subject: 150, heading: 150, body: 10000, buttonLabel: 50, buttonUrl: 1000 } as const;

export type BlastContent = {
  subject: string;
  /** The big title inside the email; the subject when left empty. */
  heading?: string | null;
  /** The message. A blank line starts a new paragraph, "## " a small heading, "- " a bullet. */
  body: string;
  buttonLabel?: string | null;
  buttonUrl?: string | null;
  /** Start with "Hi {first name}," (each person sees their own name). */
  greeting: boolean;
  /** The admin who sent it. Kept for the Sent emails list only: the email itself comes from the group (owner, 2026-12-05). */
  senderName: string;
};

type BodyBlock = { rich: string } | { h: string } | { bullets: string[] };

/** The message text as email blocks: paragraphs, "## " headings and "- " / "* " / "• " bullet lists. */
export function parseBlastBody(body: string): BodyBlock[] {
  const blocks: BodyBlock[] = [];
  const paragraphs = body
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((x) => x.replace(/^\n+|\s+$/g, ''))
    .filter((x) => x.trim());
  for (const para of paragraphs) {
    let text: string[] = [];
    let bullets: string[] = [];
    const flushText = () => {
      if (text.length) blocks.push({ rich: text.join('\n') });
      text = [];
    };
    const flushBullets = () => {
      if (bullets.length) blocks.push({ bullets });
      bullets = [];
    };
    for (const raw of para.split('\n')) {
      const line = raw.trimEnd();
      const heading = line.match(/^\s*#{1,3}\s+(.+)$/);
      const bullet = line.match(/^\s*(?:[-*•])\s+(.+)$/);
      if (heading) {
        flushText();
        flushBullets();
        blocks.push({ h: (heading[1] ?? '').trim() });
      } else if (bullet) {
        flushText();
        bullets.push((bullet[1] ?? '').trim());
      } else if (bullets.length && /^\s{2,}\S/.test(raw)) {
        // An indented line carries on the bullet above it.
        bullets[bullets.length - 1] += ` ${line.trim()}`;
      } else {
        flushBullets();
        text.push(line.trim());
      }
    }
    flushText();
    flushBullets();
  }
  return blocks;
}

/** A web address for the button: https:// added when missing; null when it isn't a usable address. */
export function normalizeButtonUrl(url: string | null | undefined, siteUrl: string): string | null {
  const u = (url ?? '').trim();
  if (!u) return null;
  if (u.startsWith('/') && !u.startsWith('//')) return `${siteUrl.replace(/\/$/, '')}${u}`;
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(u)) return u;
  const withScheme = /^https?:\/\//i.test(u) ? u : /^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(u) ? `https://${u}` : null;
  if (!withScheme) return null;
  try {
    const parsed = new URL(withScheme);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** The first non-empty line of plain text, for the inbox preview line. */
function preheaderOf(body: string): string {
  const first = body
    .split('\n')
    .map((l) =>
      l
        .replace(/^\s*(#{1,3}|[-*•])\s+/, '')
        .replace(/\*\*/g, '')
        .trim(),
    )
    .find(Boolean);
  return (first ?? '').slice(0, 140);
}

/** The email one person receives. `firstName` is null for an extra address with no member behind it. */
export function blastEmail(o: BlastContent & { siteUrl: string; firstName: string | null; member?: boolean }): Email {
  const button = o.buttonLabel?.trim() ? normalizeButtonUrl(o.buttonUrl, o.siteUrl) : null;
  const heading = o.heading?.trim() || o.subject.trim();
  return {
    subject: o.subject.trim(),
    ...layout({
      siteUrl: o.siteUrl,
      preheader: preheaderOf(o.body),
      heading,
      blocks: [...(o.greeting ? [{ p: `Hi ${o.firstName?.trim() || 'there'},` }] : []), ...parseBlastBody(o.body)],
      cta: button && o.buttonLabel ? { label: o.buttonLabel.trim(), href: button } : undefined,
      // Signed by the group, not the admin who wrote it (owner, 2026-12-05).
      signoff: site.name,
      footer: `Sent by ${site.name}.${o.member === false ? '' : ` You get this email as a member of ${site.name}.`}`,
    }),
  };
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/** Extra addresses typed by the admin: commas, semicolons, spaces or new lines between them; duplicates dropped. */
export function parseEmailList(raw: string): { ok: true; emails: string[] } | { ok: false; message: string } {
  const parts = [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const bad = parts.filter((x) => !EMAIL.test(x) || x.length > 254);
  if (bad.length) return { ok: false, message: `Please check ${bad.length === 1 ? 'this address' : 'these addresses'}: ${bad.slice(0, 5).join(', ')}` };
  if (parts.length > 100) return { ok: false, message: 'You can add at most 100 extra addresses.' };
  return { ok: true, emails: parts };
}
