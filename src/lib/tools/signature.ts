/**
 * Email signature maker (owner, 2026-12-10). Builds signature HTML that survives email apps: a table layout, inline
 * styles, web-safe fonts, fixed-size images with alt text and no tracking. Pure, so it is unit-tested.
 *
 * Designs (owner, 2026-12-10, from eight example signatures): side panel, classic, elegant, big photo, corporate,
 * centred, logo first and brand circle, next to the four simple looks. Fonts are ones every email app has. A
 * handwritten name can't be a font in email, so it is a small picture of the name (with the name as its alt text).
 * Icons are small PNG pictures in the member's colour, served by the site (/sig/icon/…).
 */

import type { SignatureIconKind, SignatureIconStyle } from './signature-icons';

export const signatureLayouts = [
  { value: 'photo', label: 'Photo on the left' },
  { value: 'logo', label: 'Logo on the left' },
  { value: 'text', label: 'Text only' },
  { value: 'compact', label: 'Compact (phones)' },
] as const;

export type NameStyle = 'font' | 'flowing' | 'signature';

/**
 * The designed looks. Picking one also picks its font, name style and icon style; the member can change them after.
 * `uses` says which profile picture the design shows, so the page can say when one is missing.
 */
export const signatureDesigns = [
  { value: 'panel', label: 'Side panel', font: 'georgia', name: 'signature', icons: 'circle', uses: 'photo and logo' },
  { value: 'classic', label: 'Classic', font: 'georgia', name: 'font', icons: 'plain', uses: 'photo' },
  { value: 'elegant', label: 'Elegant', font: 'arial', name: 'flowing', icons: 'circle', uses: 'photo' },
  { value: 'bigphoto', label: 'Big photo', font: 'trebuchet', name: 'font', icons: 'plain', uses: 'photo' },
  { value: 'corporate', label: 'Corporate', font: 'arial', name: 'font', icons: 'circle', uses: 'logo' },
  { value: 'centred', label: 'Centred', font: 'trebuchet', name: 'signature', icons: 'plain', uses: '' },
  { value: 'logofirst', label: 'Logo first', font: 'arial', name: 'font', icons: 'circle', uses: 'logo' },
  { value: 'brand', label: 'Brand circle', font: 'trebuchet', name: 'font', icons: 'circle', uses: 'logo' },
] as const satisfies readonly { value: string; label: string; font: SignatureFont; name: NameStyle; icons: SignatureIconStyle; uses: string }[];

export type SignatureDesign = (typeof signatureDesigns)[number]['value'];
export type SignatureLayout = (typeof signatureLayouts)[number]['value'] | SignatureDesign;

export function isDesign(layout: string): layout is SignatureDesign {
  return signatureDesigns.some((d) => d.value === layout);
}

/** Fonts every email app has (Windows, Mac, iPhone, Android), each with fallbacks. */
export const signatureFonts = [
  { value: 'arial', label: 'Arial (clean)', stack: 'Arial, Helvetica, sans-serif' },
  { value: 'georgia', label: 'Georgia (classic serif)', stack: "Georgia, 'Times New Roman', Times, serif" },
  { value: 'trebuchet', label: 'Trebuchet (modern)', stack: "'Trebuchet MS', 'Lucida Grande', Tahoma, sans-serif" },
  { value: 'verdana', label: 'Verdana (wide, easy to read)', stack: 'Verdana, Geneva, sans-serif' },
  { value: 'tahoma', label: 'Tahoma (compact)', stack: 'Tahoma, Verdana, Geneva, sans-serif' },
  { value: 'times', label: 'Times (traditional)', stack: "'Times New Roman', Times, Georgia, serif" },
] as const;
export type SignatureFont = (typeof signatureFonts)[number]['value'];

export const nameStyles = [
  { value: 'font', label: 'Same font as the rest' },
  { value: 'flowing', label: 'Handwritten: flowing' },
  { value: 'signature', label: 'Handwritten: signature' },
] as const satisfies readonly { value: NameStyle; label: string }[];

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
  /** Street address or city line, shown with a map pin and linked to Google Maps. */
  address?: string;
  photoUrl?: string | null;
  logoUrl?: string | null;
  /** Licence line for regulated trades (DRE, NMLS, CSLB…). */
  licence?: string;
  /** Buttons such as "Book a time" or "Leave a review". */
  links?: SignatureExtra[];
  /** "Member, Bay Area Referral Partners" linking to the member's BARP profile. */
  badge?: { label: string; url: string } | null;
  disclaimer?: string;
  /** Designs only. */
  font?: SignatureFont;
  nameStyle?: NameStyle;
  /** The handwritten name picture once its size is known (see nameImageUrl); until then the name is text. */
  nameImage?: { src: string; width: number; height: number } | null;
  iconStyle?: SignatureIconStyle;
  /** The site's address, for the icon pictures. No icons without it. */
  assetBase?: string;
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

/** A Google Maps search link for an address. */
export function mapsHref(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
}

/** Names the handwritten picture accepts: letters (any language), spaces, dots, apostrophes and hyphens. */
export const NAME_IMAGE_TEXT = /^[\p{L}\p{M} .'’-]{1,60}$/u;

/** The handwritten name picture's address, or null when the name can't be drawn (then the name stays text). */
export function nameImageUrl(assetBase: string | undefined, name: string, style: NameStyle, color = '#1f1f1f'): string | null {
  const text = name.trim().replace(/\s+/g, ' ');
  if (!assetBase || style === 'font' || !NAME_IMAGE_TEXT.test(text)) return null;
  const params = new URLSearchParams({ t: text, f: style, c: safeColor(color, '#1f1f1f').slice(1) });
  return `${assetBase.replace(/\/$/, '')}/sig/name.png?${params.toString()}`;
}

const FONT = 'Arial, Helvetica, sans-serif';

export function buildSignatureHtml(input: SignatureInput): string {
  if (isDesign(input.layout)) return buildDesignHtml(input, input.layout);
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
  if (input.address?.trim()) contact.push(link(mapsHref(input.address), input.address.trim(), `color:${muted};`));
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
  return `<div style="font-family:${FONT};">${body}${disclaimerHtml(input, FONT)}</div>`;
}

/** Buttons and the BARP member line, shared by every look. */
function extrasHtml(input: SignatureInput, color: string, font: string, align: 'left' | 'center' = 'left'): string {
  const parts: string[] = [];
  const buttons = (input.links ?? [])
    .map((l) => ({ href: safeHref(l.url), label: l.label.trim() }))
    .filter((l): l is { href: string; label: string } => !!l.href && !!l.label);
  if (buttons.length) {
    const cells = buttons
      .map(
        (b) =>
          `<td style="padding:6px 6px 0 0;"><a href="${esc(b.href)}" style="display:inline-block;padding:5px 10px;border:1px solid ${color};border-radius:4px;font-family:${font};font-size:12px;line-height:16px;color:${color};text-decoration:none;">${esc(b.label)}</a></td>`,
      )
      .join('');
    parts.push(
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation"${align === 'center' ? ' align="center"' : ''} style="padding-top:2px;"><tr>${cells}</tr></table>`,
    );
  }
  const badgeHref = input.badge ? safeHref(input.badge.url) : null;
  if (input.badge && badgeHref) {
    parts.push(
      `<p style="margin:6px 0 0 0;font-family:${font};font-size:11px;line-height:15px;text-align:${align};"><a href="${esc(badgeHref)}" style="color:${color};text-decoration:none;">${esc(input.badge.label)}</a></p>`,
    );
  }
  return parts.join('');
}

function disclaimerHtml(input: SignatureInput, font: string): string {
  return input.disclaimer?.trim()
    ? `<p style="margin:10px 0 0 0;max-width:520px;font-family:${font};font-size:10px;line-height:14px;color:#888888;">${esc(input.disclaimer.trim())}</p>`
    : '';
}

type Contact = { kind: SignatureIconKind; text: string; href: string };

function contactsOf(input: SignatureInput): Contact[] {
  const out: Contact[] = [];
  if (input.phone?.trim()) out.push({ kind: 'phone', text: input.phone.trim(), href: telHref(input.phone) });
  if (input.email?.trim()) out.push({ kind: 'mail', text: input.email.trim(), href: `mailto:${input.email.trim()}` });
  const web = safeHref(input.website);
  if (web) out.push({ kind: 'web', text: displayUrl(web), href: web });
  if (input.address?.trim()) out.push({ kind: 'pin', text: input.address.trim(), href: mapsHref(input.address) });
  return out;
}

const TABLE = 'cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;"';

/** The eight designs (owner, 2026-12-10). */
function buildDesignHtml(input: SignatureInput, design: SignatureDesign): string {
  const color = safeColor(input.color);
  const preset = signatureDesigns.find((d) => d.value === design)!;
  const font = signatureFonts.find((f) => f.value === (input.font ?? preset.font))?.stack ?? FONT;
  const nameStyle = input.nameStyle ?? preset.name;
  const iconStyle = input.iconStyle ?? preset.icons;
  const ink = '#262a2e';
  const muted = '#5a5f66';
  const base = input.assetBase?.replace(/\/$/, '');
  const photo = safeHref(input.photoUrl ?? null);
  const logo = safeHref(input.logoUrl ?? null);
  const contacts = contactsOf(input);
  const title = input.title?.trim() ?? '';
  const business = input.business?.trim() ?? '';

  const icon = (kind: SignatureIconKind, size = 18) =>
    base && iconStyle !== 'none'
      ? `<img src="${esc(`${base}/sig/icon/${iconStyle}-${kind}-${color.slice(1)}.png`)}" width="${size}" height="${size}" alt="" style="display:block;width:${size}px;height:${size}px;border:0;">`
      : '';
  const a = (href: string, text: string, style: string) => `<a href="${esc(href)}" style="text-decoration:none;${style}">${esc(text)}</a>`;
  const td = (style: string, content: string, attrs = '') => `<td${attrs} style="font-family:${font};${style}">${content}</td>`;

  /** The name: handwritten picture when chosen and ready, otherwise text in the chosen font. */
  const nameHtml = (o: { size: number; color?: string; upper?: boolean; spacing?: number; weight?: string; center?: boolean }) => {
    const img = nameStyle !== 'font' && input.nameImage && safeHref(input.nameImage.src) ? input.nameImage : null;
    if (img) {
      const w = Math.max(1, Math.round(img.width));
      const h = Math.max(1, Math.round(img.height));
      return `<img src="${esc(img.src)}" width="${w}" height="${h}" alt="${esc(input.name)}" style="display:block;width:${w}px;height:${h}px;border:0;${o.center ? 'margin:0 auto;' : ''}">`;
    }
    const text = o.upper ? input.name.toUpperCase() : input.name;
    return `<span style="font-family:${font};font-size:${o.size}px;line-height:${Math.round(o.size * 1.2)}px;font-weight:${o.weight ?? 'bold'};color:${o.color ?? ink};${o.spacing ? `letter-spacing:${o.spacing}px;` : ''}">${esc(text)}</span>`;
  };

  /** Icon and text, one contact per row. */
  const contactRows = (list: Contact[], o: { size?: number; color?: string; upper?: boolean; spacing?: number } = {}) => {
    if (!list.length) return '';
    const size = o.size ?? 13;
    const rows = list
      .map((c) => {
        const ic = icon(c.kind);
        const text = o.upper ? c.text.toUpperCase() : c.text;
        return (
          `<tr>` +
          (ic ? `<td width="18" valign="middle" style="padding:3px 10px 3px 0;">${ic}</td>` : '') +
          td(
            `padding:3px 0;font-size:${size}px;line-height:${size + 5}px;color:${o.color ?? muted};${o.spacing ? `letter-spacing:${o.spacing}px;` : ''}`,
            a(c.href, text, `color:${o.color ?? muted};`),
            ' valign="middle"',
          ) +
          `</tr>`
        );
      })
      .join('');
    return `<table ${TABLE}>${rows}</table>`;
  };

  const titleCaps = (spacing = 2, size = 12, c = muted) =>
    title
      ? `<p style="margin:4px 0 0 0;font-family:${font};font-size:${size}px;line-height:${size + 6}px;letter-spacing:${spacing}px;color:${c};">${esc(title.toUpperCase())}</p>`
      : '';
  const licence = input.licence?.trim()
    ? `<p style="margin:6px 0 0 0;font-family:${font};font-size:11px;line-height:15px;color:${muted};">${esc(input.licence.trim())}</p>`
    : '';
  const photoImg = (size: number, round: boolean) =>
    photo
      ? `<img src="${esc(photo)}" width="${size}" height="${size}" alt="${esc(input.name)}" style="display:block;width:${size}px;height:${size}px;${round ? 'border-radius:50%;' : 'border-radius:6px;'}border:0;">`
      : '';
  const logoImg = (width: number, center = false) =>
    logo
      ? `<img src="${esc(logo)}" width="${width}" alt="${esc(business || input.name)}" style="display:block;width:${width}px;max-width:${width}px;height:auto;border:0;${center ? 'margin:0 auto;' : ''}">`
      : '';
  const extras = (align: 'left' | 'center' = 'left') => extrasHtml(input, color, font, align);
  const bar = (h: number, content = '') =>
    `<tr><td colspan="9" bgcolor="${color}" style="background:${color};height:${h}px;line-height:${h}px;font-size:0;padding:0;">${content || '&nbsp;'}</td></tr>`;

  let body = '';
  switch (design) {
    // Side panel: round photo, name and title, icons; a coloured panel with the logo and business on the right.
    case 'panel': {
      const panel =
        logo || business
          ? `<td valign="middle" align="center" width="160" bgcolor="${color}" style="background:${color};padding:18px 14px;border-radius:0 8px 8px 0;">` +
            (logo ? `<div style="background:#ffffff;border-radius:8px;padding:8px;display:inline-block;">${logoImg(96, true)}</div>` : '') +
            (business
              ? `<p style="margin:${logo ? '10px' : '0'} 0 0 0;font-family:${font};font-size:13px;line-height:18px;letter-spacing:2px;color:#ffffff;text-align:center;">${esc(business.toUpperCase())}</p>`
              : '') +
            `</td>`
          : '';
      body =
        `<table ${TABLE}><tr>` +
        (photo ? `<td valign="middle" style="padding:0 18px 0 0;">${photoImg(110, true)}</td>` : '') +
        `<td valign="middle" style="padding:6px 18px 6px 0;">${nameHtml({ size: 26, weight: 'normal' })}${titleCaps(2, 12)}<div style="height:10px;line-height:10px;font-size:0;">&nbsp;</div>${contactRows(contacts)}${licence}${extras()}</td>` +
        panel +
        `</tr></table>`;
      break;
    }
    // Classic: round photo with a ring, serif name, spaced title, a rule, plain icons; business on a band below.
    case 'classic': {
      body =
        `<table ${TABLE}><tr>` +
        (photo ? `<td valign="middle" style="padding:0 22px 0 0;">${photoImg(110, true)}</td>` : '') +
        `<td valign="middle" style="padding:0;">${nameHtml({ size: 28, weight: 'normal' })}` +
        (title
          ? `<p style="margin:6px 0 0 0;font-family:${font};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:3px;color:${ink};">${esc(title.toUpperCase())}</p>`
          : '') +
        `<div style="margin:10px 0 8px 0;border-top:2px solid ${color};width:280px;font-size:0;line-height:0;">&nbsp;</div>` +
        contactRows(contacts, { size: 12, spacing: 1 }) +
        licence +
        extras() +
        `</td></tr>` +
        (business
          ? `<tr><td colspan="2" style="padding:14px 0 0 0;"><table ${TABLE}><tr><td bgcolor="${color}" style="background:${color};padding:7px 16px;font-family:${font};font-size:13px;line-height:18px;font-weight:bold;letter-spacing:2px;color:#ffffff;">${esc(business.toUpperCase())}</td></tr></table></td></tr>`
          : '') +
        `</table>`;
      break;
    }
    // Elegant: round photo, a thin coloured line, handwritten name, title, icons in circles.
    case 'elegant': {
      body =
        `<table ${TABLE}><tr>` +
        (photo ? `<td valign="middle" style="padding:0 20px 0 0;">${photoImg(110, true)}</td>` : '') +
        `<td valign="middle" style="padding:4px 0 4px 20px;border-left:2px solid ${color};">${nameHtml({ size: 26, weight: 'normal' })}` +
        (title || business
          ? `<p style="margin:4px 0 10px 0;font-family:${font};font-size:15px;line-height:20px;color:${ink};">${esc([title, business].filter(Boolean).join(' · '))}</p>`
          : '<div style="height:8px;line-height:8px;font-size:0;">&nbsp;</div>') +
        contactRows(contacts) +
        licence +
        extras() +
        `</td></tr></table>`;
      break;
    }
    // Big photo: a large square photo, spaced capitals, italic title, a short thick rule, plain icons.
    case 'bigphoto': {
      body =
        `<table ${TABLE}><tr>` +
        (photo ? `<td valign="top" style="padding:0 22px 0 0;">${photoImg(140, false)}</td>` : '') +
        `<td valign="middle" style="padding:0;">${nameHtml({ size: 22, upper: true, spacing: 3 })}` +
        (title
          ? `<p style="margin:4px 0 0 0;font-family:${font};font-size:14px;line-height:19px;font-style:italic;letter-spacing:2px;color:${ink};">${esc(title.toLowerCase())}</p>`
          : '') +
        `<div style="margin:10px 0 8px 0;border-top:4px solid ${color};width:120px;font-size:0;line-height:0;">&nbsp;</div>` +
        contactRows(contacts, { size: 14, color: ink }) +
        (business
          ? `<p style="margin:6px 0 0 0;font-family:${font};font-size:13px;line-height:18px;font-weight:bold;color:${color};">${esc(business)}</p>`
          : '') +
        licence +
        extras() +
        `</td></tr></table>`;
      break;
    }
    // Corporate: big name, title in colour, logo on the right; contacts in columns with icons above; a colour band.
    case 'corporate': {
      const cols = contacts.slice(0, 3);
      const cells = cols
        .map(
          (c, i) =>
            `<td valign="top" align="center" style="padding:10px 16px;${i ? `border-left:2px solid ${color};` : ''}">` +
            (icon(c.kind, 22) ? `<div style="width:22px;margin:0 auto 6px auto;">${icon(c.kind, 22)}</div>` : '') +
            `<span style="font-family:${font};font-size:13px;line-height:18px;color:${ink};">${a(c.href, c.text, `color:${ink};`)}</span>` +
            `</td>`,
        )
        .join('');
      body =
        `<table ${TABLE} width="560"><tr>` +
        `<td valign="top" style="padding:0 0 12px 0;">${nameHtml({ size: 30 })}` +
        (title ? `<p style="margin:4px 0 0 0;font-family:${font};font-size:16px;line-height:21px;color:${color};">${esc(title)}</p>` : '') +
        (business && !logo ? `<p style="margin:2px 0 0 0;font-family:${font};font-size:13px;line-height:18px;color:${muted};">${esc(business)}</p>` : '') +
        `</td>` +
        `<td valign="top" align="right" style="padding:0 0 12px 12px;">${logoImg(110)}</td>` +
        `</tr>` +
        (cells
          ? `<tr><td colspan="2" bgcolor="#f3f6fa" style="background:#f3f6fa;border-radius:8px;padding:4px;"><table ${TABLE} align="center"><tr>${cells}</tr></table></td></tr>`
          : '') +
        (contacts.length > 3 ? `<tr><td colspan="2" style="padding:6px 0 0 0;">${contactRows(contacts.slice(3))}</td></tr>` : '') +
        (licence || extras() ? `<tr><td colspan="2" style="padding:0;">${licence}${extras()}</td></tr>` : '') +
        `<tr><td colspan="2" style="padding:12px 0 0 0;"><table ${TABLE} width="100%">${bar(10)}</table></td></tr>` +
        `</table>`;
      break;
    }
    // Centred: handwritten name in the middle, spaced title, contacts in two columns.
    case 'centred': {
      const half = Math.ceil(contacts.length / 2);
      const left = contacts.slice(0, half);
      const right = contacts.slice(half);
      body =
        `<table ${TABLE} width="520">` +
        `<tr><td align="center" style="padding:0;">${nameHtml({ size: 28, weight: 'normal', center: true })}</td></tr>` +
        (title || business
          ? `<tr><td align="center" style="padding:6px 0 0 0;font-family:${font};font-size:13px;line-height:18px;letter-spacing:3px;color:${ink};">${esc([title, business].filter(Boolean).join(' · ').toUpperCase())}</td></tr>`
          : '') +
        (contacts.length
          ? `<tr><td align="center" style="padding:14px 0 0 0;"><table ${TABLE}><tr><td valign="top" style="padding:0 22px 0 0;">${contactRows(left, { color: ink })}</td><td valign="top" style="padding:0;">${contactRows(right, { color: ink })}</td></tr></table></td></tr>`
          : '') +
        (licence ? `<tr><td align="center" style="padding:0;">${licence}</td></tr>` : '') +
        (extras('center') ? `<tr><td align="center" style="padding:0;">${extras('center')}</td></tr>` : '') +
        `</table>`;
      break;
    }
    // Logo first: name and title on top; then the logo, the address and the contacts, split by lines.
    case 'logofirst': {
      const place = contacts.find((c) => c.kind === 'pin');
      const rest = contacts.filter((c) => c.kind !== 'pin');
      const logoCell = logo
        ? `<td valign="middle" style="padding:0 18px 0 0;">${logoImg(120)}</td>`
        : business
          ? `<td valign="middle" style="padding:0 18px 0 0;font-family:${font};font-size:24px;line-height:28px;font-weight:bold;color:${ink};">${esc(business.toUpperCase())}</td>`
          : '';
      body =
        `<table ${TABLE}>` +
        `<tr><td style="padding:0 0 16px 0;">${nameHtml({ size: 22 })}` +
        (title ? `<p style="margin:2px 0 0 0;font-family:${font};font-size:13px;line-height:18px;color:${muted};">${esc(title)}</p>` : '') +
        `</td></tr>` +
        `<tr><td style="padding:0;"><table ${TABLE}><tr>` +
        logoCell +
        (place
          ? `<td valign="middle" width="150" style="padding:0 18px;border-left:2px solid ${color};font-family:${font};font-size:13px;line-height:19px;color:${ink};">${a(place.href, place.text, `color:${ink};`)}</td>`
          : '') +
        (rest.length ? `<td valign="middle" style="padding:0 0 0 18px;border-left:2px solid ${color};">${contactRows(rest, { color: ink })}</td>` : '') +
        `</tr></table></td></tr>` +
        (licence || extras() ? `<tr><td style="padding:0;">${licence}${extras()}</td></tr>` : '') +
        `</table>`;
      break;
    }
    // Brand circle: the logo (or initials) in a circle with the business name; a line; the name in colour; a band.
    case 'brand': {
      const initials = (business || input.name)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]!.toUpperCase())
        .join('');
      const mark = logo
        ? logoImg(100, true)
        : `<table ${TABLE} align="center"><tr><td width="90" height="90" align="center" valign="middle" bgcolor="${color}" style="background:${color};width:90px;height:90px;border-radius:50%;font-family:${font};font-size:32px;font-weight:bold;color:#ffffff;">${esc(initials)}</td></tr></table>`;
      body =
        `<table ${TABLE}><tr>` +
        `<td valign="middle" align="center" width="170" style="padding:0 20px 0 0;">${mark}` +
        (business
          ? `<p style="margin:8px 0 0 0;font-family:${font};font-size:15px;line-height:19px;font-weight:bold;letter-spacing:1px;color:${color};text-align:center;">${esc(business.toUpperCase())}</p>`
          : '') +
        `</td>` +
        `<td valign="middle" style="padding:4px 0 4px 22px;border-left:3px solid ${color};">${nameHtml({ size: 28, color })}` +
        (title ? `<p style="margin:4px 0 10px 0;font-family:${font};font-size:16px;line-height:21px;font-style:italic;color:${ink};">${esc(title)}</p>` : '') +
        contactRows(contacts, { color: ink }) +
        licence +
        extras() +
        `</td></tr>` +
        `<tr><td colspan="2" style="padding:14px 0 0 0;"><table ${TABLE} width="100%">${bar(8)}</table></td></tr>` +
        `</table>`;
      break;
    }
  }
  return `<div style="font-family:${font};color:${ink};">${body}${disclaimerHtml(input, font)}</div>`;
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
  if (input.address?.trim()) out.push(input.address.trim());
  if (input.licence?.trim()) out.push(input.licence.trim());
  for (const l of input.links ?? []) {
    const h = safeHref(l.url);
    if (h && l.label.trim()) out.push(`${l.label.trim()}: ${h}`);
  }
  if (input.badge && safeHref(input.badge.url)) out.push(input.badge.label);
  if (input.disclaimer?.trim()) out.push('', input.disclaimer.trim());
  return out.join('\n');
}
