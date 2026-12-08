import { describe, expect, it } from 'vitest';
import { fileLinkLabel, fileSize, guestKey, isVisitorKey, messageParagraphs, recapFileHref, zoomKey } from './recap-options';
import { meetingRecapEmail } from './email/templates';

// Member Recap extras (owner, 2026-12-08).
describe('recap options', () => {
  it('keys visitors by guest request or Zoom participant', () => {
    const id = '00000000-0000-4000-8000-000000000123';
    expect(guestKey(id)).toBe(`g:${id}`);
    expect(zoomKey(id)).toBe(`z:${id}`);
    expect(isVisitorKey(guestKey(id))).toBe(true);
    expect(isVisitorKey('x:nope')).toBe(false);
  });

  it('splits the message into paragraphs at blank lines and keeps line breaks inside one', () => {
    expect(messageParagraphs('One\nstill one\n\n\nTwo\r\n\r\nThree  ')).toEqual(['One\nstill one', 'Two', 'Three']);
    expect(messageParagraphs('  ')).toEqual([]);
    expect(messageParagraphs(null)).toEqual([]);
  });

  it('labels and sizes files', () => {
    expect(fileLinkLabel('Membership application', 'form.PDF')).toBe('Membership application (PDF)');
    expect(fileLinkLabel('Dues', 'dues.xlsx')).toBe('Dues (Excel)');
    expect(fileLinkLabel('Notes', 'notes')).toBe('Notes');
    expect(fileSize(240 * 1024)).toBe('240 KB');
    expect(fileSize(1.4 * 1024 * 1024)).toBe('1.4 MB');
    expect(recapFileHref('https://x.org', 'abc')).toBe('https://x.org/files/abc');
  });

  it('the recap ends with the admin’s message and download links, before the sign-off', () => {
    const base = {
      siteUrl: 'https://x.org',
      firstName: 'Ada',
      meetingTitle: 'Group meeting',
      slidesHref: 'https://x.org/present/m',
      visitors: [],
      inviters: [],
      events: [],
    };
    const e = meetingRecapEmail({
      ...base,
      closing: { title: 'Forms for new members', paragraphs: ['Please fill in the **form**.'], files: [['Application (PDF)', 'https://x.org/files/1']] },
    });
    expect(e.html).toContain('Forms for new members');
    expect(e.html).toContain('<strong>form</strong>');
    expect(e.html).toContain('href="https://x.org/files/1"');
    expect(e.text.indexOf('Forms for new members')).toBeLessThan(e.text.indexOf('Go make it a great week'));
    expect(e.text).toContain('Download: https://x.org/files/1');
    // No message: no section.
    expect(meetingRecapEmail({ ...base, closing: null }).text).not.toContain('Forms for new members');
  });
});
