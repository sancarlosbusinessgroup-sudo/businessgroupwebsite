import { describe, expect, it } from 'vitest';
import {
  NAME_IMAGE_TEXT,
  buildSignatureHtml,
  buildSignatureText,
  displayUrl,
  esc,
  isDesign,
  nameImageUrl,
  safeColor,
  safeHref,
  signatureDesigns,
  signatureFonts,
  telHref,
} from './signature';
import { iconSvg, parseIconFile } from './signature-icons';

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

describe('email signature designs, icons and fonts (owner, 2026-12-10)', () => {
  const full = {
    ...base,
    address: '123 Laurel St, San Carlos, CA',
    assetBase: 'https://barp.example',
    badge: { label: 'Member, Bay Area Referral Partners', url: 'https://barp.example/members/elena' },
  };

  it('has the eight designs, each with an email-safe font, a name style and icons', () => {
    expect(signatureDesigns.map((d) => d.label)).toEqual([
      'Side panel',
      'Classic',
      'Elegant',
      'Big photo',
      'Corporate',
      'Centred',
      'Logo first',
      'Brand circle',
    ]);
    const stacks = signatureFonts.map((f) => f.stack).join(' ');
    for (const safe of ['Arial', 'Georgia', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Times New Roman']) expect(stacks).toContain(safe);
    for (const f of signatureFonts) expect(f.stack).toMatch(/(sans-serif|serif)$/);
  });

  it('every design is a table with inline styles, the details, safe links and no classes or scripts', () => {
    for (const d of signatureDesigns) {
      const html = buildSignatureHtml({ ...full, layout: d.value });
      expect(html, d.value).toContain('<table');
      expect(html, d.value).not.toMatch(/<script|<style|class=|javascript:/i);
      for (const bit of ['Elena Vasquez', 'href="tel:6505550123"', 'href="mailto:elena@example.com"', 'bayhomes.example', '123 Laurel St, San Carlos, CA'])
        expect(html, `${d.value}: ${bit}`).toContain(bit);
      expect(html, d.value).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=123%20Laurel%20St%2C%20San%20Carlos%2C%20CA"');
      expect(html, d.value).toContain('Member, Bay Area Referral Partners');
    }
  });

  it('icons are PNG pictures from the site in the chosen colour and style, or left out', () => {
    const circle = buildSignatureHtml({ ...full, layout: 'elegant' });
    for (const k of ['phone', 'mail', 'web', 'pin']) expect(circle).toContain(`src="https://barp.example/sig/icon/circle-${k}-008080.png"`);
    expect(circle).toContain('alt=""');
    expect(buildSignatureHtml({ ...full, layout: 'elegant', iconStyle: 'plain' })).toContain('/sig/icon/plain-phone-008080.png');
    expect(buildSignatureHtml({ ...full, layout: 'elegant', iconStyle: 'none' })).not.toContain('/sig/icon/');
    expect(buildSignatureHtml({ ...full, layout: 'elegant', assetBase: undefined })).not.toContain('/sig/icon/');
  });

  it('uses the chosen web-safe font throughout', () => {
    const html = buildSignatureHtml({ ...full, layout: 'classic', font: 'verdana' });
    expect(html).toContain('font-family:Verdana, Geneva, sans-serif');
    expect(html).not.toContain('Georgia');
  });

  it('a handwritten name is a picture with the name as alt text once its size is known, and text until then', () => {
    const src = nameImageUrl('https://barp.example', 'Elena  Vasquez', 'flowing');
    expect(src).toBe('https://barp.example/sig/name.png?t=Elena+Vasquez&f=flowing&c=1f1f1f');
    const withPic = buildSignatureHtml({ ...full, layout: 'elegant', nameStyle: 'flowing', nameImage: { src: src!, width: 210, height: 52 } });
    expect(withPic).toContain(`src="${src!.replace(/&/g, '&amp;')}" width="210" height="52" alt="Elena Vasquez"`);
    const waiting = buildSignatureHtml({ ...full, layout: 'elegant', nameStyle: 'flowing', nameImage: null });
    expect(waiting).toContain('>Elena Vasquez</span>');
    // The same picture is ignored when the member picks a typed name.
    expect(buildSignatureHtml({ ...full, layout: 'elegant', nameStyle: 'font', nameImage: { src: src!, width: 210, height: 52 } })).not.toContain(
      '/sig/name.png',
    );
  });

  it('only names (letters, spaces, . ’ -) become a handwritten picture', () => {
    expect(nameImageUrl('https://b.example', 'José Núñez-O’Neil', 'signature')).toContain('f=signature');
    expect(nameImageUrl('https://b.example', '<b>x</b>', 'flowing')).toBeNull();
    expect(nameImageUrl('https://b.example', 'a'.repeat(61), 'flowing')).toBeNull();
    expect(nameImageUrl('https://b.example', 'Elena', 'font')).toBeNull();
    expect(nameImageUrl(undefined, 'Elena', 'flowing')).toBeNull();
    expect(NAME_IMAGE_TEXT.test('Elena & Co')).toBe(false);
  });

  it('designs work without a photo or logo (brand circle shows initials)', () => {
    const html = buildSignatureHtml({ ...full, layout: 'brand', photoUrl: null, logoUrl: null });
    expect(html).not.toContain('<img src="https://cdn.example');
    expect(html).toContain('>BH</td>');
    for (const d of signatureDesigns)
      expect(() => buildSignatureHtml({ ...full, layout: d.value, photoUrl: null, logoUrl: null, title: '', business: '' })).not.toThrow();
  });

  it('isDesign tells designs from the simple looks; the plain text includes the address', () => {
    expect(isDesign('corporate')).toBe(true);
    expect(isDesign('photo')).toBe(false);
    expect(buildSignatureText({ ...full, layout: 'centred' })).toContain('123 Laurel St, San Carlos, CA');
  });
});

describe('signature icon pictures (owner, 2026-12-10)', () => {
  it('only draws the four icons, two styles and 6-digit colours', () => {
    expect(parseIconFile('circle-phone-008080.png')).toEqual({ style: 'circle', kind: 'phone', hex: '008080' });
    expect(parseIconFile('plain-pin-ABCDEF.png')).toBeNull();
    expect(parseIconFile('circle-phone-008080.svg')).toBeNull();
    expect(parseIconFile('circle-skull-008080.png')).toBeNull();
    expect(parseIconFile('../circle-phone-008080.png')).toBeNull();
    expect(iconSvg('circle', 'mail', '123456')).toContain('fill="#123456"');
    expect(iconSvg('plain', 'web', '123456')).toContain('stroke="#123456"');
  });
});
