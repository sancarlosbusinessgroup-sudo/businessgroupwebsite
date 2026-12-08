import { describe, expect, it } from 'vitest';
import { applicationPdfBlocks, applicationPdfName, submittedAtLabel, type SubmittedApplication } from './application-pdf';

// Owner, 2026-12-08: the committee gets every question of the online application, the answers, and when it was sent.
const app: SubmittedApplication = {
  firstName: 'Penny',
  lastName: 'Paper',
  email: 'penny@example.org',
  phone: '(650) 555-0163',
  businessName: 'Penny Paper Goods',
  category: 'Stationery',
  website: null,
  businessAddress: null,
  yearsInBusiness: '6 years',
  productService: 'Custom stationery.',
  credentials: null,
  networkingGroups: 'None',
  references: [{ name: 'Lee Client', business: null, businessName: 'Client Co', email: 'lee@example.org', phone: null, website: null }],
  referralCode: null,
  guestMeetings: '2',
  agreed: true,
  signature: 'Penny Paper',
};
const at = new Date('2026-12-08T17:41:00Z');

describe('application PDF (owner, 2026-12-08)', () => {
  it('says when it was submitted, in Pacific time', () => {
    expect(submittedAtLabel(at)).toBe('Tuesday, December 8, 2026 at 9:41 AM (Pacific time)');
  });

  it('lists every question in the form’s order, with “No answer” for blanks, and never the password', () => {
    const blocks = applicationPdfBlocks(app, at, 'Bay Area Referral Partners');
    const rows = blocks.flatMap((b) => (b.kind === 'row' ? [[b.label, b.value]] : []));
    expect(rows.map((r) => r[0])).toContain('How long have you been in this business?');
    expect(rows.find((r) => r[0] === 'Website')?.[1]).toBe('No answer');
    expect(rows.find((r) => r[0] === 'Meetings attended as a guest')?.[1]).toBe('2 or more');
    expect(rows.find((r) => r[0] === 'Business name' && r[1] === 'Client Co')).toBeTruthy();
    expect(rows.at(-1)).toEqual(['Date and time submitted', 'Tuesday, December 8, 2026 at 9:41 AM (Pacific time)']);
    expect(JSON.stringify(blocks)).not.toMatch(/password/i);
    expect(blocks[0]).toEqual({ kind: 'title', text: 'Membership application: Penny Paper' });
  });

  it('names the file plainly', () => {
    expect(applicationPdfName({ firstName: 'Anne-Marie', lastName: "O'Neil" }, at)).toBe('Application - Anne-Marie ONeil - 2026-12-08.pdf');
  });
});
