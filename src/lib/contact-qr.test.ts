import QRCode from 'qrcode';
import { describe, expect, it, vi } from 'vitest';
import { contactQr } from './contact-qr';

describe('contact QR code (owner, 2026-12-11)', () => {
  it('is an SVG image that holds the member’s vCard', async () => {
    const spy = vi.spyOn(QRCode, 'toString');
    const url = await contactQr({
      firstName: 'Nina',
      lastName: 'New',
      business: 'Nina & Co',
      category: 'Florist',
      email: 'nina@example.test',
      phone: '650-555-0100',
      website: 'https://nina.example',
    });
    expect(url.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(Buffer.from(url.split(',')[1]!, 'base64').toString()).toContain('<svg');
    const text = String(spy.mock.calls[0]![0]);
    expect(text).toMatch(/^BEGIN:VCARD/);
    expect(text).toContain('FN:Nina New');
    expect(text).toContain('ORG:Nina & Co');
    expect(text).toContain('TEL;TYPE=WORK,VOICE:650-555-0100');
    expect(text).toContain('EMAIL;TYPE=INTERNET:nina@example.test');
    expect(text).toMatch(/END:VCARD$/);
  });
});
