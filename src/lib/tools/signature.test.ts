import { describe, expect, it } from 'vitest';
import { buildSignatureHtml, buildSignatureText, displayUrl, esc, safeColor, safeHref, telHref } from './signature';

const base = {
  layout: 'photo' as const,
  color: '#008080',
  name: 'Elena Vasquez',
  title: 'Realtor',
  business: 'Bay Homes',
  phone: '(650) 555-0123',
  email: 'elena@example.com',
  website: 'https://www.bayhomes.example/',
  photoUrl: 'https://cdn.example/photo.webp',
  logoUrl: 'https://cdn.example/logo.png',
};

describe('email signature (owner, 2026-12-10)', () => {
  it('builds a table layout with inline styles, the photo, and tel/mailto/web links', () => {
    const html = buildSignatureHtml(base);
    expect(html).toContain('<table');
    expect(html).toContain('src="https://cdn.example/photo.webp"');
    expect(html).toContain('width="80" height="80"');
    expect(html).toContain('href="tel:6505550123"');
    expect(html).toContain('href="mailto:elena@example.com"');
    expect(html).toContain('>bayhomes.example</a>');
    expect(html).toContain('Realtor &middot; Bay Homes');
    expect(html).not.toMatch(/<script|<style|class=/i);
  });

  it('uses the logo for the logo layout and no image for text and compact layouts', () => {
    expect(buildSignatureHtml({ ...base, layout: 'logo' })).toContain('src="https://cdn.example/logo.png"');
    expect(buildSignatureHtml({ ...base, layout: 'text' })).not.toContain('<img');
    const compact = buildSignatureHtml({ ...base, layout: 'compact' });
    expect(compact).not.toContain('<img');
    expect(compact).toContain('&nbsp;|&nbsp;');
  });

  it('escapes everything the member types and drops unsafe links', () => {
    const html = buildSignatureHtml({
      ...base,
      name: '<script>alert(1)</script>',
      website: 'javascript:alert(1)',
      links: [
        { label: 'Book', url: 'javascript:alert(2)' },
        { label: 'Leave a review', url: 'https://barp.example/r/elena' },
      ],
      disclaimer: '"quoted" & <b>bold</b>',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://barp.example/r/elena"');
    expect(html).toContain('&quot;quoted&quot; &amp; &lt;b&gt;bold&lt;/b&gt;');
  });

  it('adds the BARP member line only when asked, and keeps a bad colour from reaching the HTML', () => {
    expect(buildSignatureHtml({ ...base, badge: { label: 'Member, Bay Area Referral Partners', url: 'https://barp.example/members/elena' } })).toContain(
      'Member, Bay Area Referral Partners',
    );
    expect(buildSignatureHtml(base)).not.toContain('Bay Area Referral Partners');
    expect(buildSignatureHtml({ ...base, color: 'red;background:url(x)' })).toContain('#008080');
    expect(safeColor('#ABCDEF')).toBe('#abcdef');
  });

  it('has a plain-text version with the same details', () => {
    const t = buildSignatureText({ ...base, licence: 'DRE #01234567', links: [{ label: 'Book a time', url: 'https://cal.example/e' }] });
    expect(t.split('\n')).toEqual([
      'Elena Vasquez',
      'Realtor · Bay Homes',
      '(650) 555-0123',
      'elena@example.com',
      'bayhomes.example',
      'DRE #01234567',
      'Book a time: https://cal.example/e',
    ]);
  });

  it('small helpers', () => {
    expect(esc(`a&b<c>"d'`)).toBe('a&amp;b&lt;c&gt;&quot;d&#39;');
    expect(safeHref('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(safeHref('tel:+16505550123')).toBe('tel:+16505550123');
    expect(safeHref('ftp://x.example')).toBeNull();
    expect(displayUrl('http://www.x.example/a/')).toBe('x.example/a');
    expect(telHref('+1 (650) 555-0123')).toBe('tel:+16505550123');
  });
});
