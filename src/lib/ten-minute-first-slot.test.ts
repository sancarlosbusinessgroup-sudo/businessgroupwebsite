import { describe, expect, it } from 'vitest';
import { scoreChampion, type ChampionInput } from './champion';
import { educationIsTen, slotDescriptionFor, slotLabelFor, slotMinutes, slotShortFor, slotTitleFor, slotTitles } from './content';
import { meetingRecapEmail, meetingReminderEmail, presentationReminderEmail, slotAssignedEmail, slotRevokedEmail } from './email/templates';

// Owner, 2026-12-07: at some 2027 meetings Speaker 1 gives a 10-minute business presentation instead of the
// 5-minute educator talk (meetings.education_minutes = 10). The slot stays 'education' in the database.
const ten = { education_minutes: 10 };
const five = { education_minutes: 5 };

describe('first slot length', () => {
  it('is 5 minutes unless the meeting says 10', () => {
    expect(slotMinutes('education')).toBe(5);
    expect(slotMinutes('education', five)).toBe(5);
    expect(slotMinutes('education', ten)).toBe(10);
    expect(slotMinutes('presentation')).toBe(10);
    expect(slotMinutes('presentation', ten)).toBe(10);
    expect(educationIsTen(ten)).toBe(true);
    expect(educationIsTen(five)).toBe(false);
    expect(educationIsTen(null)).toBe(false);
  });

  it('uses business-presentation wording for a 10-minute first slot', () => {
    expect(slotShortFor('education', ten)).toBe('10-minute');
    expect(slotLabelFor('education', ten)).toBe('10-minute presentation');
    expect(slotTitleFor('education', ten)).toBe('10-Minute Business Presentation');
    expect(slotDescriptionFor('education', ten)).toMatch(/10 minutes/);
  });

  it('keeps the usual wording otherwise', () => {
    expect(slotShortFor('education', five)).toBe('5-minute');
    expect(slotTitleFor('education', five)).toBe(slotTitles.education);
    expect(slotTitleFor('presentation', ten)).toBe(slotTitles.presentation);
  });
});

describe('champion points for a 10-minute first slot', () => {
  const input: ChampionInput = {
    members: [
      { id: 'a', name: 'Ana' },
      { id: 'b', name: 'Bob' },
    ],
    referrals: [],
    closed: [],
    oneOnOnes: [],
    visitors: [],
    joined: [],
    meetingsTaken: 0,
    attendance: [],
    month: '2027-03',
    presentations: [
      { profile_id: 'a', slot: 'education', minutes: 10, month: '2027-03' },
      { profile_id: 'b', slot: 'education', minutes: 5, month: '2027-03' },
    ],
  };

  it('scores 2 points like a 10-minute presentation, and 1 for a normal 5-minute talk', () => {
    const rows = scoreChampion(input);
    expect(rows.find((r) => r.id === 'a')?.presentationPoints).toBe(2);
    expect(rows.find((r) => r.id === 'b')?.presentationPoints).toBe(1);
  });
});

describe('presenter emails for a 10-minute first slot', () => {
  const siteUrl = 'https://example.org';
  const when = 'Mon, Mar 1 at 8:15 AM PT';

  it('reminder names the business presentation and 10 minutes', () => {
    const e = presentationReminderEmail({ siteUrl, firstName: 'Sofia', slot: 'education', when, title: 'Meeting: Mar 1', educationMinutes: 10 });
    expect(e.subject).toContain('10-Minute Business Presentation');
    expect(e.text).toContain('prepare your 10 minutes');
    expect(e.text).not.toContain('5 minutes');
  });

  it('reminder for a normal first slot is unchanged', () => {
    const e = presentationReminderEmail({ siteUrl, firstName: 'Ana', slot: 'education', when, title: 'Meeting: Mar 15' });
    expect(e.subject).toContain(slotTitles.education);
    expect(e.text).toContain('prepare your 5 minutes');
  });

  it('assigned, revoked, meeting-day and recap emails use the same title', () => {
    expect(slotAssignedEmail({ siteUrl, firstName: 'Dan', slot: 'education', when, educationMinutes: 10 }).subject).toContain(
      '10-Minute Business Presentation',
    );
    expect(slotRevokedEmail({ siteUrl, firstName: 'Dan', slot: 'education', when, educationMinutes: 10 }).subject).toContain('10-Minute Business Presentation');
    expect(meetingReminderEmail({ siteUrl, firstName: 'Bob', when, title: 'Meeting', five: 'Shannon Kampa', educationMinutes: 10 }).text).toContain(
      '10-Minute Business Presentation: Shannon Kampa',
    );
    const recap = meetingRecapEmail({
      siteUrl,
      firstName: 'Bob',
      meetingTitle: 'Meeting',
      slidesHref: `${siteUrl}/present/x`,
      visitors: [],
      inviters: [],
      five: { name: 'Shannon Kampa', business: 'Ellaphun Mobile Notary', topic: null, description: null },
      educationMinutes: 10,
      events: [],
      next: { date: '04/26', location: 'Zoom', five: 'Shannon Kampa', ten: 'Ranger Kielak', educationMinutes: 10 },
    });
    expect(recap.text).toContain('10-Minute Business Presentation');
    expect(recap.text).toContain('10-Minute Business');
    expect(recap.text).not.toContain('5-Minute Education');
  });
});
