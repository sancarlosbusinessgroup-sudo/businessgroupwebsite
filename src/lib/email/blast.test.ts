import { describe, expect, it } from 'vitest';
import { blastEmail, normalizeButtonUrl, parseBlastBody, parseEmailList } from './blast';
import { richHtml } from './templates';

const base = {
  siteUrl: 'https://www.bayareareferralpartners.com',
  subject: 'Holiday mixer on Dec 18',
  body: 'Join us for drinks.',
  greeting: true,
  senderName: 'Viv Kelvin',
  firstName: 'Elena',
};

describe('parseBlastBody', () => {
  it('splits paragraphs on empty lines and keeps single line breaks', () => {
    expect(parseBlastBody('First line\nsecond line\n\nNext paragraph')).toEqual([{ rich: 'First line\nsecond line' }, { rich: 'Next paragraph' }]);
  });
  it('turns "## " into headings and "- " / "* " / "• " into one bullet list', () => {
    expect(parseBlastBody('## What to bring\n- Cards\n* A friend\n• Smiles\nSee you!')).toEqual([
      { h: 'What to bring' },
      { bullets: ['Cards', 'A friend', 'Smiles'] },
      { rich: 'See you!' },
    ]);
  });
  it('joins an indented line to the bullet above and ignores Windows line endings', () => {
    expect(parseBlastBody('- One\r\n   more words\r\n\r\nDone')).toEqual([{ bullets: ['One more words'] }, { rich: 'Done' }]);
  });
  it('returns nothing for an empty message', () => {
    expect(parseBlastBody('  \n\n ')).toEqual([]);
  });
});

describe('richHtml', () => {
  it('escapes HTML, bolds **text** and links web and email addresses', () => {
    const html = richHtml('<b>Hi</b> **now** see https://example.com/a?b=1&c=2. or www.barp.org, mail me@x.com');
    expect(html).toContain('&lt;b&gt;Hi&lt;/b&gt;');
    expect(html).toContain('<strong>now</strong>');
    expect(html).toContain('href="https://example.com/a?b=1&amp;c=2"');
    expect(html).toContain('href="https://www.barp.org"');
    expect(html).toContain('href="mailto:me@x.com"');
    expect(html).not.toContain('<b>');
  });
});

describe('normalizeButtonUrl', () => {
  it('accepts full addresses, adds https:// and makes site paths absolute', () => {
    expect(normalizeButtonUrl('https://zoom.us/j/1', base.siteUrl)).toBe('https://zoom.us/j/1');
    expect(normalizeButtonUrl('example.com/rsvp', base.siteUrl)).toBe('https://example.com/rsvp');
    expect(normalizeButtonUrl('/events', base.siteUrl)).toBe('https://www.bayareareferralpartners.com/events');
    expect(normalizeButtonUrl('mailto:viv@example.com', base.siteUrl)).toBe('mailto:viv@example.com');
  });
  it('refuses anything else', () => {
    for (const bad of ['', 'javascript:alert(1)', 'not a link', '//evil.com', 'ftp://x.com']) expect(normalizeButtonUrl(bad, base.siteUrl)).toBeNull();
  });
});

describe('parseEmailList', () => {
  it('reads commas, semicolons and new lines, lower-cases and drops duplicates', () => {
    expect(parseEmailList('A@x.com, b@y.org;\na@x.com')).toEqual({ ok: true, emails: ['a@x.com', 'b@y.org'] });
    expect(parseEmailList('')).toEqual({ ok: true, emails: [] });
  });
  it('names the addresses that are wrong', () => {
    const r = parseEmailList('ok@x.com nope');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('nope');
  });
});

describe('blastEmail', () => {
  it('uses the site design with a personal greeting, the subject as title and the sender in the footer', () => {
    const e = blastEmail(base);
    expect(e.subject).toBe('Holiday mixer on Dec 18');
    expect(e.html).toContain('barp-logo-mark.png');
    expect(e.html).toContain('<h1');
    expect(e.html).toContain('Holiday mixer on Dec 18</h1>');
    expect(e.html).toContain('Hi Elena,');
    // From the group, not the admin who wrote it (owner, 2026-12-05).
    expect(e.text).toContain('Warm regards,\nBay Area Referral Partners');
    expect(e.html).toContain('<strong>Bay Area Referral Partners</strong>');
    expect(e.text).toContain('Sent by Bay Area Referral Partners.');
    expect(e.text).not.toContain('Viv Kelvin');
    expect(e.html).not.toContain('Viv Kelvin');
    expect(e.text).toContain('as a member of');
  });
  it('can skip the greeting, use its own title and add a button', () => {
    const e = blastEmail({ ...base, greeting: false, heading: 'Save the date', buttonLabel: 'RSVP', buttonUrl: '/events' });
    expect(e.html).not.toContain('Hi Elena');
    expect(e.html).toContain('Save the date</h1>');
    expect(e.html).toContain('href="https://www.bayareareferralpartners.com/events"');
    expect(e.text).toContain('RSVP: https://www.bayareareferralpartners.com/events');
    // The group signs off below the button.
    expect(e.html.indexOf('Warm regards')).toBeGreaterThan(e.html.indexOf('>RSVP</a>'));
  });
  it('greets an extra address without a name and leaves out the member line', () => {
    const e = blastEmail({ ...base, firstName: null, member: false });
    expect(e.text).toContain('Hi there,');
    expect(e.text).not.toContain('as a member of');
  });
  it('leaves the button out when its link is not usable', () => {
    const e = blastEmail({ ...base, buttonLabel: 'Go', buttonUrl: 'javascript:alert(1)' });
    expect(e.html).not.toContain('javascript:');
  });
});
