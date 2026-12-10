/**
 * Icons for email signatures (owner, 2026-12-10): phone, email, website and address, in the member's colour.
 * Email apps don't show SVG, so the site turns these into small PNG pictures at /sig/icon/<style>-<icon>-<colour>.png.
 *
 * Shapes from Lucide (https://lucide.dev), ISC licence:
 * Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright
 * (c) for Lucide are held by Lucide Contributors 2022. Permission to use, copy, modify, and/or distribute this software
 * for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission
 * notice appear in all copies.
 */

export const signatureIconKinds = ['phone', 'mail', 'web', 'pin'] as const;
export type SignatureIconKind = (typeof signatureIconKinds)[number];

export const signatureIconStyles = [
  { value: 'circle', label: 'In circles' },
  { value: 'plain', label: 'Plain' },
  { value: 'none', label: 'No icons' },
] as const;
export type SignatureIconStyle = (typeof signatureIconStyles)[number]['value'];

const shapes: Record<SignatureIconKind, string> = {
  phone:
    '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>',
  mail: '<path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/><rect x="2" y="4" width="20" height="16" rx="2"/>',
  web: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
};

/** The picture is drawn at 3× (54 px) so it stays sharp on phones; signatures show it at 18 px. */
export const ICON_PX = 54;

/** "circle-phone-008080.png" → its parts, or null when the name isn't one the site draws. */
export function parseIconFile(file: string): { style: 'circle' | 'plain'; kind: SignatureIconKind; hex: string } | null {
  const m = /^(circle|plain)-(phone|mail|web|pin)-([0-9a-f]{6})\.png$/.exec(file);
  if (!m) return null;
  return { style: m[1] as 'circle' | 'plain', kind: m[2] as SignatureIconKind, hex: m[3]! };
}

/** The SVG the PNG is made from. Colours are 6-digit hex without '#', checked by parseIconFile. */
export function iconSvg(style: 'circle' | 'plain', kind: SignatureIconKind, hex: string): string {
  const shape = shapes[kind];
  if (style === 'circle') {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_PX}" height="${ICON_PX}" viewBox="0 0 24 24">` +
      `<circle cx="12" cy="12" r="12" fill="#${hex}"/>` +
      `<g transform="translate(5.6 5.6) scale(0.533)" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${shape}</g></svg>`
    );
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_PX}" height="${ICON_PX}" viewBox="0 0 24 24">` +
    `<g transform="translate(1 1) scale(0.9167)" fill="none" stroke="#${hex}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${shape}</g></svg>`
  );
}
