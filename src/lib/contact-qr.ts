import QRCode from 'qrcode';
import { toVcards, type VcardMember } from './exports';

/**
 * "Scan to save my contact" (owner, 2026-12-11): a QR code that holds the member's contact card itself (a vCard), so a
 * phone camera offers to add them to the phone's contacts straight away, with no website login. Returned as an SVG data
 * URL for an <img>. Only pass details the viewer is already allowed to see.
 */
export async function contactQr(m: VcardMember): Promise<string> {
  const svg = await QRCode.toString(toVcards([m]).trim(), {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'L',
    color: { dark: '#111111', light: '#ffffff' },
  });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
