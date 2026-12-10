/**
 * Email signature maker (owner, 2026-12-10). Builds signature HTML that survives email apps: a table layout, inline
 * styles, web-safe fonts, fixed-size images with alt text and no tracking. Pure, so it is unit-tested.
 */

export const signatureLayouts = [
  { value: 'photo', label: 'Photo on the left' },
  { value: 'logo', label: 'Logo on the left' },
  { value: 'text', label: 'Text only' },
  { value: 'compact', label: 'Compact (phones)' },
] as const;
export type SignatureLayout = (typeof signatureLayouts)[number]['value'];

export type SignatureExtra = { label: string; url: string };

export type SignatureInput = {
  layout: SignatureLayout;
  color: string;
  name: string;
  title?: string;
  business?: string;
  phone?: string;
  email?: string;
  website?: string;
  photoUrl?: string | null;
  logoUrl?: string | null;
  /** Licence line for regulated trades (DRE, NMLS, CSLB…). */
  licence?: string;
  /** Buttons such as "Book a time" or "Leave a review". */
  links?: SignatureExtra[];
  /** "Member, Bay Area Referral Partners" linking to the member's BARP profile. */
  badge?: { label: string; url: string } | null;
  disclaimer?: string;
};

const HEX = /^#[0-9a-f]{6}$/i;

export function safeColor(c: string | undefined, fallback = '#008080'): string {
  return c && HEX.test(c) ? c.toLowerCase() : fallback;
}

/** Escapes text for HTML (text nodes and attribute values). */
export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Only web links and mail/phone links may appear in a signature. */
export function safeHref(url: string | undefined | null): string | null {
  if (!url) return null;
  const u = url.trim();
  if (/^mailto:[^\s<>"]+$/i.test(u) || /^tel:\+?[0-9().\-\s]{5,25}$/i.test(u)) return u;
  try {
    const parsed = new URL(u);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** "example.com/page" from a full address, for the visible text of a website link. */
export function displayUrl(url: string): string {
  return url
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
}

/** A phone number as a tel: link (digits and a leading +). */
export function telHref(phone: string): string {
  const digits = phone.replace(/[^0-9+]/g, '');
  return `tel:${digits}`;
}

const FONT = 'Arial, Helvetica, sans-serif';

export function buildSignatureHtml(input: SignatureInput): string {
  const color = safeColor(input.color);
  const muted = '#555555';
  const line = (content: string, extra = '') =>
    `<tr><td style="padding:0 0 2px 0;font-family:${FONT};font-size:13px;line-height:18px;color:${muted};${extra}">${content}</td></tr>`;
  const link = (href: string, text: string, style = '') => `<a href="${esc(href)}" style="color:${color};text-decoration:none;${style}">${esc(text)}</a>`;

  const rows: string[] = [];
  rows.push(
    `<tr><td style="padding:0 0 2px 0;font-family:${FONT};font-size:16px;line-height:20px;font-weight:bold;color:#1a1a1a;">${esc(input.name)}</td></tr>`,
  );
  const sub = [input.title, input.business].filter((v): v is string => !!v && !!v.trim()).map(esc);
  if (sub.length) rows.push(line(sub.join(' &middot; '), `color:${color};font-weight:bold;`));

  const contact: string[] = [];
  if (input.phone?.trim()) contact.push(link(telHref(input.phone), input.phone.trim(), `color:${muted};`));
  if (input.email?.trim()) contact.push(link(`mailto:${input.email.trim()}`, input.email.trim(), `color:${muted};`));
  const web = safeHref(input.website);
  if (web) contact.push(link(web, displayUrl(web)));
  if (input.layout === 'compact') {
    if (contact.length) rows.push(line(contact.join(' &nbsp;|&nbsp; ')));
  } else {
    for (const c of contact) rows.push(line(c));
  }
  if (input.licence?.trim()) rows.push(line(esc(input.licence.trim()), 'font-size:11px;'));

  const buttons = (input.links ?? [])
    .map((l) => ({ href: safeHref(l.url), label: l.label.trim() }))
    .filter((l): l is { href: string; label: string } => !!l.href && !!l.label);
  if (buttons.length) {
    const cells = buttons
      .map(
        (b) =>
          `<td style="padding:6px 6px 0 0;"><a href="${esc(b.href)}" style="display:inline-block;padding:5px 10px;border:1px solid ${color};border-radius:4px;font-family:${FONT};font-size:12px;line-height:16px;color:${color};text-decoration:none;">${esc(b.label)}</a></td>`,
      )
      .join('');
    rows.push(`<tr><td style="padding:2px 0 0 0;"><table cellpadding="0" cellspacing="0" border="0" role="presentation"><tr>${cells}</tr></table></td></tr>`);
  }
  const badgeHref = input.badge ? safeHref(input.badge.url) : null;
  if (input.badge && badgeHref) {
    rows.push(line(link(badgeHref, input.badge.label, 'font-size:11px;'), 'padding-top:6px;'));
  }

  const textTable = `<table cellpadding="0" cellspacing="0" border="0" role="presentation">${rows.join('')}</table>`;

  const imageUrl = input.layout === 'photo' ? input.photoUrl : input.layout === 'logo' ? input.logoUrl : null;
  const image = safeHref(imageUrl ?? null);
  const radius = input.layout === 'photo' ? 'border-radius:50%;' : '';
  let body: string;
  if (image) {
    body =
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;"><tr>` +
      `<td valign="top" style="padding:0 14px 0 0;"><img src="${esc(image)}" width="80" height="80" alt="${esc(input.layout === 'photo' ? input.name : input.business || input.name)}" style="display:block;width:80px;height:80px;${radius}object-fit:cover;border:0;"></td>` +
      `<td valign="top" style="padding:0 0 0 14px;border-left:2px solid ${color};">${textTable}</td>` +
      `</tr></table>`;
  } else {
    body = `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;"><tr><td valign="top" style="padding:0 0 0 12px;border-left:2px solid ${color};">${textTable}</td></tr></table>`;
  }
  const disclaimer = input.disclaimer?.trim()
    ? `<p style="margin:10px 0 0 0;max-width:520px;font-family:${FONT};font-size:10px;line-height:14px;color:#888888;">${esc(input.disclaimer.trim())}</p>`
    : '';
  return `<div style="font-family:${FONT};">${body}${disclaimer}</div>`;
}

/** A plain-text version for email apps that strip formatting. */
export function buildSignatureText(input: SignatureInput): string {
  const out = [input.name];
  const sub = [input.title, input.business].filter((v) => v && v.trim()).join(' · ');
  if (sub) out.push(sub);
  if (input.phone?.trim()) out.push(input.phone.trim());
  if (input.email?.trim()) out.push(input.email.trim());
  const web = safeHref(input.website);
  if (web) out.push(displayUrl(web));
  if (input.licence?.trim()) out.push(input.licence.trim());
  for (const l of input.links ?? []) {
    const h = safeHref(l.url);
    if (h && l.label.trim()) out.push(`${l.label.trim()}: ${h}`);
  }
  if (input.badge && safeHref(input.badge.url)) out.push(input.badge.label);
  if (input.disclaimer?.trim()) out.push('', input.disclaimer.trim());
  return out.join('\n');
}
