import type { PdfBlock } from './pdf';

// The membership application as a PDF for the Membership Committee (owner, 2026-12-08): every question of the online
// form, in the form's order and with its own wording, the applicant's answer (or "No answer"), and the date and time
// it was submitted. The password is never part of it.

export type SubmittedApplication = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  businessName: string;
  category: string | null;
  website: string | null;
  businessAddress: string | null;
  yearsInBusiness: string;
  productService: string;
  credentials: string | null;
  networkingGroups: string | null;
  references: { name: string; business: string | null; businessName: string | null; email: string | null; phone: string | null; website: string | null }[];
  referralCode: string | null;
  guestMeetings: string;
  agreed: boolean;
  signature: string;
};

const answer = (v: string | null | undefined) => (v && v.trim() ? v.trim() : 'No answer');

/** "Monday, December 8, 2026 at 9:41 AM (Pacific time)". */
export function submittedAtLabel(at: Date): string {
  const day = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' });
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });
  return `${day} at ${time} (Pacific time)`;
}

export function applicationPdfBlocks(a: SubmittedApplication, submittedAt: Date, groupName: string): PdfBlock[] {
  const row = (label: string, value: string | null | undefined): PdfBlock => ({ kind: 'row', label, value: answer(value) });
  const meetings = a.guestMeetings === '2' ? '2 or more' : a.guestMeetings;
  return [
    { kind: 'title', text: `Membership application: ${a.firstName} ${a.lastName}` },
    { kind: 'subtitle', text: `${groupName} · Submitted ${submittedAtLabel(submittedAt)}` },
    { kind: 'heading', text: 'Business information' },
    row('First name', a.firstName),
    row('Last name', a.lastName),
    row('Email', a.email),
    row('Business phone', a.phone),
    row('Business name', a.businessName),
    row('Category', a.category),
    row('Website', a.website),
    row('Business address', a.businessAddress),
    row('How long have you been in this business?', a.yearsInBusiness),
    row('Describe your product or service', a.productService),
    row('Education, degrees, licenses or credentials required for your position', a.credentials),
    row('Name all the networking groups you currently belong to', a.networkingGroups),
    ...a.references.flatMap((r, i): PdfBlock[] => [
      { kind: 'heading', text: `Business reference ${i + 1}` },
      row('Name', r.name),
      row('Business', r.business),
      row('Business name', r.businessName),
      row('Email', r.email),
      row('Phone', r.phone),
      row('Website', r.website),
    ]),
    { kind: 'heading', text: 'How you found us' },
    row('Referral code', a.referralCode),
    row('Meetings attended as a guest', meetings),
    { kind: 'heading', text: 'Agreement terms' },
    row(
      'By signing below, I agree to the terms above, acknowledge that I have read and understood the Bylaws and group Procedures, and that all information is correct to the best of my ability.',
      a.agreed ? 'Agreed' : 'Not agreed',
    ),
    row('Signature', a.signature),
    row('Date and time submitted', submittedAtLabel(submittedAt)),
  ];
}

/** "Application - Jane Doe - 2026-12-08.pdf" (letters, digits, spaces and dashes only). */
export function applicationPdfName(a: { firstName: string; lastName: string }, submittedAt: Date): string {
  const day = submittedAt.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const name =
    `${a.firstName} ${a.lastName}`
      .replace(/[^\p{L}\p{N} -]/gu, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Applicant';
  return `Application - ${name} - ${day}.pdf`;
}
