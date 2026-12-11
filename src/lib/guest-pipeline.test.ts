import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_ITEMS,
  backgroundLinks,
  backgroundLead,
  backgroundTally,
  emptyBackground,
  finalVoteTally,
  voteSeats,
  votingPanel,
  interviewsPassed,
  applicationDue,
  applicationRemindersDue,
  applicationWait,
  describeGuestEvent,
  isPacificMonday,
  GUEST_STAGES,
  GUEST_STEPS,
  groupByStage,
  guestProgress,
  guestReminders,
  guestStageHints,
  guestStageLabels,
  guestStepLabels,
  interviewSeats,
  interviewTally,
  inVetting,
  isGuestStage,
  laterStage,
  previousStage,
  rankSlots,
  stepState,
  votePassed,
  vettingOf,
  zoomLinkSender,
  type GuestFlow,
} from './guest-pipeline';

describe('guest pipeline (owner, 2026-11-24)', () => {
  it('has the six columns in the owner’s order', () => {
    expect(GUEST_STAGES.map((s) => guestStageLabels[s])).toEqual([
      'Accept or Reject',
      // Owner, 2026-11-25: accepting no longer sends the link by itself, so the column is "Zoom Link".
      'Zoom Link',
      'Send Application Form',
      // Owner, 2026-12-08: once the form is back the guest is in the Background Check. Owner, 2026-12-10: the Background
      // Check and the Interviews start together once the form is back.
      'Background Check and Interviews',
      // Owner, 2026-12-05: "Panel Interview" is now "Interviews".
      'Interviews',
      'Membership Approved',
    ]);
  });

  it('automatic steps only move a card forward', () => {
    expect(laterStage('review', 'zoom_sent')).toBe('zoom_sent');
    expect(laterStage('interview', 'zoom_sent')).toBe('interview');
    expect(laterStage('approved', 'approved')).toBe('approved');
  });

  it('checks stage names', () => {
    expect(isGuestStage('interview')).toBe(true);
    expect(isGuestStage('declined')).toBe(false);
    expect(isGuestStage(null)).toBe(false);
  });

  it('groups cards by column, most recently changed first', () => {
    const g = groupByStage([
      { id: 'a', stage: 'review' as const, changedAt: '2026-11-20T00:00:00Z' },
      { id: 'b', stage: 'review' as const, changedAt: '2026-11-22T00:00:00Z' },
      { id: 'c', stage: 'approved' as const, changedAt: '2026-11-21T00:00:00Z' },
    ]);
    expect(g.review.map((c) => c.id)).toEqual(['b', 'a']);
    expect(g.approved.map((c) => c.id)).toEqual(['c']);
    expect(g.interview).toEqual([]);
  });

  it('describes history lines', () => {
    expect(describeGuestEvent({ kind: 'stage', detail: 'interview' })).toBe('Moved to Interviews');
    expect(describeGuestEvent({ kind: 'status', detail: 'visited' })).toBe('Status: Visited');
    expect(describeGuestEvent({ kind: 'declined', detail: 'by phone' })).toBe('Declined: by phone');
    expect(describeGuestEvent({ kind: 'accepted', detail: null })).toBe('Accepted');
  });
});

const flowFor = (o: Partial<GuestFlow> = {}): GuestFlow => ({
  name: 'Gina Guest',
  phone: '650-555-0100',
  stage: 'review',
  status: 'requested',
  accepted: true,
  declined: null,
  zoomSentOn: 'Dec 1, 2026',
  zoomDismissed: false,
  formSentOn: 'Dec 2, 2026',
  formDue: null,
  paperApplication: false,
  interviewDone: false,
  interviews: interviewSeats([]),
  background: emptyBackground(),
  votes: [],
  votingInvitedOn: null,
  archived: false,
  announcedOn: null,
  announceDismissed: false,
  panel: null,
  membershipDeclined: null,
  welcomeSentOn: null,
  welcomeDismissed: false,
  ...o,
});

describe('guest steps (owner, 2026-11-25)', () => {
  const flow = (o: Partial<GuestFlow> = {}): GuestFlow => ({
    name: 'Gina Guest',
    phone: '650-555-0100',
    stage: 'review',
    status: 'requested',
    accepted: false,
    declined: null,
    zoomSentOn: null,
    zoomDismissed: false,
    formSentOn: null,
    formDue: null,
    paperApplication: false,
    interviewDone: false,
    interviews: interviewSeats([]),
    background: emptyBackground(),
    votes: [],
    votingInvitedOn: null,
    archived: false,
    announcedOn: null,
    announceDismissed: false,
    panel: null,
    membershipDeclined: null,
    welcomeSentOn: null,
    welcomeDismissed: false,
    ...o,
  });

  it('the guest list has seven steps, with the Background Check before the Interviews (owner, 2026-12-08)', () => {
    expect(GUEST_STEPS.map((s) => guestStepLabels[s])).toEqual([
      'Accept or Reject',
      'Zoom Link',
      'Application Form',
      'Background Check',
      'Interviews',
      // Owner, 2026-12-09: "Final Vote" is now "Voting", before "Membership Approval" (was "Membership Approved").
      'Voting',
      'Membership Approval',
    ]);
  });

  it('uses the owner’s wording for the first column', () => {
    expect(guestStageHints.review).toMatch(/^New requests\. Check for membership rules compliance, or category conflict, then accept or decline\./);
  });

  it('shows progress per step', () => {
    expect(guestProgress('review')).toEqual({ step: 0, done: 0 });
    // Owner, 2026-12-08: a returned form is a finished Application Form step; the guest is on the Background Check.
    expect(guestProgress('application_done')).toEqual({ step: 3, done: 3 });
    expect(stepState('application_done', 'form')).toBe('done');
    expect(stepState('application_done', 'background')).toBe('current');
    expect(guestProgress('approved')).toEqual({ step: 6, done: 7 });
    expect(stepState('send_application', 'zoom')).toBe('done');
    expect(stepState('send_application', 'form')).toBe('current');
    expect(stepState('send_application', 'panel')).toBe('todo');
    expect(stepState('approved', 'membership')).toBe('done');
    expect(stepState('approved', 'vote')).toBe('done');
  });

  it('interviews done: the guest is at Voting; once the vote approves them, at the Membership Approval (owner, 2026-12-09)', () => {
    // Owner, 2026-12-10: before Voting, the "interview" stage is the Background Check and Interviews, worked together.
    expect(guestProgress('interview')).toEqual({ step: 3, done: 3 });
    expect(guestProgress('interview', true)).toEqual({ step: 5, done: 5 });
    expect(stepState('interview', 'panel', true)).toBe('done');
    expect(stepState('interview', 'vote', true)).toBe('current');
    expect(stepState('interview', 'membership', true)).toBe('todo');
    expect(stepState('interview', 'vote')).toBe('todo');
    // The vote approved them: Voting is done, Membership Approval is the step to work on.
    expect(guestProgress('interview', true, true)).toEqual({ step: 6, done: 6 });
    expect(stepState('interview', 'vote', true, true)).toBe('done');
    expect(stepState('interview', 'membership', true, true)).toBe('current');
    expect(guestProgress('approved')).toEqual({ step: 6, done: 7 });
  });

  it('application forms: 30 days from the latest email, overdue after that (owner, 2026-12-05)', () => {
    const sent = '2026-12-04T18:00:00.000Z';
    expect(applicationDue(sent).toISOString()).toBe('2027-01-03T18:00:00.000Z');
    const waiting = { status: 'visited' as const, stage: 'send_application' as const, declined: false };
    expect(applicationWait(waiting, sent, new Date('2026-12-20T00:00:00Z'))).toMatchObject({ overdue: false });
    expect(applicationWait(waiting, sent, new Date('2027-01-03T18:00:00Z'))).toMatchObject({ overdue: true });
    expect(applicationWait(waiting, null, new Date('2026-12-20T00:00:00Z'))).toBeNull();
    expect(applicationWait({ ...waiting, status: 'applied' }, sent, new Date('2026-12-20T00:00:00Z'))).toBeNull();
    expect(applicationWait({ ...waiting, declined: true }, sent, new Date('2026-12-20T00:00:00Z'))).toBeNull();
    expect(
      guestReminders(flow({ stage: 'send_application', status: 'visited', formSentOn: 'Dec 4, 2026', formDue: { on: 'Jan 3, 2027', overdue: true } })),
    ).toEqual([{ step: 'form', text: 'The 30 days ended Jan 3, 2027 without the form. Call them, send it again, or reject.', tone: 'red' }]);
  });

  it('Monday reminders go only on Mondays (California), only before the deadline, and not on the day the form went out', () => {
    const guests = [
      { id: 'a', status: 'visited' as const, stage: 'send_application' as const, declined: false },
      { id: 'b', status: 'visited' as const, stage: 'send_application' as const, declined: false },
      { id: 'c', status: 'applied' as const, stage: 'application_done' as const, declined: false },
      { id: 'd', status: 'visited' as const, stage: 'send_application' as const, declined: false },
      { id: 'e', status: 'visited' as const, stage: 'send_application' as const, declined: false },
    ];
    const sent = new Map([
      ['a', '2026-12-04T18:00:00.000Z'], // Friday: reminders on Dec 7, 14, 21, 28
      ['b', '2026-11-01T18:00:00.000Z'], // deadline Dec 1: over
      ['c', '2026-12-04T18:00:00.000Z'], // form already back
      ['e', '2026-12-07T15:30:00.000Z'], // sent the same Monday morning
    ]);
    const monday = new Date('2026-12-07T15:00:00Z'); // 7 AM Pacific, Monday Dec 7
    const tuesday = new Date('2026-12-08T15:00:00Z');
    expect(isPacificMonday(monday)).toBe(true);
    expect(isPacificMonday(tuesday)).toBe(false);
    expect(applicationRemindersDue(guests, sent, monday).map((g) => g.id)).toEqual(['a']);
    expect(applicationRemindersDue(guests, sent, tuesday)).toEqual([]);
    // Jan 4: a's 30 days ended Jan 3; e (sent Dec 7) is still within its 30 days.
    expect(applicationRemindersDue(guests, sent, new Date('2027-01-04T15:00:00Z')).map((g) => g.id)).toEqual(['e']);
  });

  it('undo goes back one column', () => {
    expect(previousStage('review')).toBeNull();
    expect(previousStage('zoom_sent')).toBe('review');
    expect(previousStage('approved')).toBe('interview');
    // Owner, 2026-12-10: the Background Check and Interviews are one place: both stages go back to the Application Form.
    expect(previousStage('application_done')).toBe('send_application');
    expect(previousStage('interview')).toBe('send_application');
  });

  // Owner, 2026-12-10: "make the background check and Interviews be triggered at the same time after the application is
  // returned".
  it('the Background Check and the Interviews start together when the form is back, and each finishes on its own', () => {
    const none = { background: false, interviews: false };
    for (const stage of ['application_done', 'interview'] as const) {
      expect(inVetting(stage)).toBe(true);
      expect(stepState(stage, 'form', false, false, none)).toBe('done');
      expect(stepState(stage, 'background', false, false, none)).toBe('current');
      expect(stepState(stage, 'panel', false, false, none)).toBe('current');
      expect(stepState(stage, 'vote', false, false, none)).toBe('todo');
      expect(guestProgress(stage, false, false, none)).toEqual({ step: 3, done: 3 });
    }
    // Interviews passed first: the Background Check is still open.
    const iv = { background: false, interviews: true };
    expect(stepState('interview', 'background', false, false, iv)).toBe('current');
    expect(stepState('interview', 'panel', false, false, iv)).toBe('done');
    expect(stepState('interview', 'vote', false, false, iv)).toBe('todo');
    expect(guestProgress('interview', false, false, iv)).toEqual({ step: 3, done: 4 });
    // Background Check approved first: the Interviews are still open.
    const bg = { background: true, interviews: false };
    expect(stepState('interview', 'background', false, false, bg)).toBe('done');
    expect(stepState('interview', 'panel', false, false, bg)).toBe('current');
    expect(guestProgress('interview', false, false, bg)).toEqual({ step: 4, done: 4 });
    // At Voting, both are done whatever was passed.
    expect(inVetting('interview', true)).toBe(false);
    expect(stepState('interview', 'background', true, false, none)).toBe('done');
    expect(stepState('interview', 'panel', true, false, none)).toBe('done');
    expect(inVetting('send_application')).toBe(false);
    expect(stepState('send_application', 'background', false, false, none)).toBe('todo');
    expect(stepState('send_application', 'panel', false, false, none)).toBe('todo');
  });

  it('reminds about emails that were not sent and calls to make', () => {
    expect(guestReminders(flow())).toEqual([]);
    expect(guestReminders(flow({ accepted: true, stage: 'zoom_sent' }))).toEqual([{ step: 'zoom', text: 'Zoom link not sent yet.', tone: 'amber' }]);
    expect(guestReminders(flow({ accepted: true, stage: 'zoom_sent', zoomDismissed: true }))).toEqual([]);
    expect(guestReminders(flow({ accepted: true, stage: 'zoom_sent', zoomSentOn: 'Nov 17, 2026' }))).toEqual([]);
    expect(guestReminders(flow({ declined: { called: false } }))[0]).toMatchObject({
      step: 'accept',
      tone: 'red',
      text: expect.stringContaining('650-555-0100'),
    });
    expect(guestReminders(flow({ declined: { called: true } }))).toEqual([]);
    expect(guestReminders(flow({ stage: 'send_application', status: 'visited', accepted: true, zoomSentOn: 'x' }))[0]!.step).toBe('form');
    expect(guestReminders(flow({ stage: 'approved', status: 'joined', accepted: true, zoomSentOn: 'x' }))).toEqual([
      { step: 'membership', text: 'Approval email not sent yet.', tone: 'amber' },
      // Owner, 2026-12-08: and the "please welcome" email to all members.
      { step: 'membership', text: 'Members not told about them yet.', tone: 'teal' },
    ]);
    expect(
      guestReminders(flow({ stage: 'approved', status: 'joined', accepted: true, zoomSentOn: 'x', welcomeSentOn: 'Dec 8', announcedOn: 'Dec 8' })),
    ).toEqual([]);
    expect(guestReminders(flow({ stage: 'interview', status: 'applied', membershipDeclined: { called: false } }))[0]).toMatchObject({
      step: 'vote',
      tone: 'red',
    });
  });

  it('panel reminders: waiting for answers, a time for all three, the guest not told', () => {
    const panel = (o: Partial<NonNullable<GuestFlow['panel']>>) => ({
      id: 'p',
      status: 'scheduling' as const,
      when: null,
      panelists: [
        { id: 'a', name: 'Ann A', answered: true },
        { id: 'b', name: 'Bob B', answered: false },
        { id: 'c', name: 'Cy C', answered: false },
      ],
      best: null,
      guestEmailed: false,
      guestEmailDismissed: false,
      ...o,
    });
    const base = { stage: 'interview' as const, status: 'applied' as const, accepted: true, zoomSentOn: 'x', formSentOn: 'y' };
    expect(guestReminders(flow({ ...base, panel: panel({}) }))[0]!.text).toBe('Waiting for Bob, Cy to mark their times.');
    expect(guestReminders(flow({ ...base, panel: panel({ best: { label: 'Tue, Dec 1, 10:00 AM', allYes: true, slotId: 's' } }) }))[0]!.text).toMatch(
      /^All three can make/,
    );
    expect(guestReminders(flow({ ...base, panel: panel({ status: 'scheduled', when: 'Tue' }) }))[0]!.text).toBe('Interview time not emailed to the guest yet.');
    expect(guestReminders(flow({ ...base, panel: panel({ status: 'scheduled', when: 'Tue', guestEmailed: true }) }))).toEqual([]);
    // Owner, 2026-12-09: at Voting the only reminder is the voting invitation, here already sent.
    expect(guestReminders(flow({ ...base, interviewDone: true, votingInvitedOn: 'Dec 9, 2026', panel: panel({}) }))).toEqual([]);
  });

  it('ranks proposed times: nobody says no, then most yes, then most maybe, then earliest', () => {
    const slots = [
      { id: 's1', startsAt: '2026-12-01T18:00:00Z' },
      { id: 's2', startsAt: '2026-12-02T18:00:00Z' },
      { id: 's3', startsAt: '2026-12-03T18:00:00Z' },
    ];
    const r = rankSlots(
      slots,
      ['a', 'b', 'c'],
      [
        { slotId: 's1', profileId: 'a', answer: 'yes' },
        { slotId: 's1', profileId: 'b', answer: 'no' },
        { slotId: 's2', profileId: 'a', answer: 'yes' },
        { slotId: 's2', profileId: 'b', answer: 'yes' },
        { slotId: 's2', profileId: 'c', answer: 'yes' },
        { slotId: 's3', profileId: 'a', answer: 'maybe' },
        { slotId: 's3', profileId: 'x', answer: 'yes' },
      ],
    );
    expect(r.map((t) => t.id)).toEqual(['s2', 's3', 's1']);
    expect(r[0]).toMatchObject({ allYes: true, waiting: 0 });
    expect(r[1]).toMatchObject({ yes: 0, maybe: 1, waiting: 2, allYes: false });
  });
});

describe('who sent the Zoom link (owner, 2026-12-04)', () => {
  const email = '2026-12-03T22:58:30.889Z';

  it('names the admin whose history line follows the latest email', () => {
    expect(zoomLinkSender(email, [{ at: '2026-12-03T22:58:31.554Z', by: 'Laura Biche' }])).toBe('Laura Biche');
  });

  it('uses the latest send when the link was sent again', () => {
    const events = [
      { at: '2026-12-05T17:00:01.000Z', by: 'Ada Admin' },
      { at: '2026-12-03T22:58:31.554Z', by: 'Laura Biche' },
    ];
    expect(zoomLinkSender('2026-12-05T17:00:00.500Z', events)).toBe('Ada Admin');
  });

  it('shows no name when the latest email has no history line of its own', () => {
    // Sent before the history existed.
    expect(zoomLinkSender('2026-11-17T18:00:00.000Z', [])).toBeNull();
    // Sent again later from the email log: the older line belongs to the earlier email.
    expect(zoomLinkSender('2026-12-06T09:00:00.000Z', [{ at: '2026-12-03T22:58:31.554Z', by: 'Laura Biche' }])).toBeNull();
  });

  it('shows no name without an email, or when the admin account is gone', () => {
    expect(zoomLinkSender(null, [{ at: '2026-12-03T22:58:31.554Z', by: 'Laura Biche' }])).toBeNull();
    expect(zoomLinkSender(email, [{ at: '2026-12-03T22:58:31.554Z', by: null }])).toBeNull();
  });
});

describe('interviews (owner, 2026-12-05)', () => {
  const names = new Map([
    ['p1', 'Laura Lead'],
    ['p2', 'Bob Board'],
  ]);
  const nameOf = (id: string) => names.get(id);

  it('always has three interviewer seats, empty until someone is chosen', () => {
    expect(interviewSeats([])).toEqual([
      { seat: 1, interviewerId: null, interviewerName: null, done: false, decision: null, comment: null },
      { seat: 2, interviewerId: null, interviewerName: null, done: false, decision: null, comment: null },
      { seat: 3, interviewerId: null, interviewerName: null, done: false, decision: null, comment: null },
    ]);
  });

  it('fills each seat with its interviewer, done mark and decision', () => {
    const seats = interviewSeats(
      [
        { seat: 2, interviewer_id: 'p2', done_at: '2026-12-05T18:00:00Z', decision: 'disapprove', comment: 'Not a fit yet' },
        { seat: 1, interviewer_id: 'p1', done_at: null, decision: null },
      ],
      nameOf,
    );
    expect(seats).toEqual([
      { seat: 1, interviewerId: 'p1', interviewerName: 'Laura Lead', done: false, decision: null, comment: null },
      { seat: 2, interviewerId: 'p2', interviewerName: 'Bob Board', done: true, decision: 'disapprove', comment: 'Not a fit yet' },
      { seat: 3, interviewerId: null, interviewerName: null, done: false, decision: null, comment: null },
    ]);
  });

  it('a decision only counts once the interview is done, and a deleted account shows as a former member', () => {
    const seats = interviewSeats(
      [
        { seat: 1, interviewer_id: 'p1', done_at: null, decision: 'approve' },
        { seat: 2, interviewer_id: 'gone', done_at: '2026-12-05T18:00:00Z', decision: 'approve' },
        { seat: 3, interviewer_id: null, done_at: '2026-12-05T18:00:00Z', decision: 'something else' },
      ],
      nameOf,
    );
    expect(seats.map((s) => s.decision)).toEqual([null, 'approve', null]);
    expect(seats.map((s) => s.interviewerName)).toEqual(['Laura Lead', 'Former member', 'Former member']);
  });

  it('counts the interviews done and the decisions; passed with two approved (owner, 2026-12-08)', () => {
    const done = '2026-12-05T18:00:00Z';
    const two = interviewSeats([
      { seat: 1, interviewer_id: 'p1', done_at: done, decision: 'approve' },
      { seat: 2, interviewer_id: 'p2', done_at: done, decision: 'disapprove' },
      { seat: 3, interviewer_id: 'p3', done_at: null, decision: null },
    ]);
    expect(interviewTally(two)).toEqual({ done: 2, allDone: false, approve: 1, disapprove: 1, passed: false, blocked: false });
    const three = interviewSeats([
      { seat: 1, interviewer_id: 'p1', done_at: done, decision: 'approve' },
      { seat: 2, interviewer_id: 'p2', done_at: done, decision: 'approve' },
      { seat: 3, interviewer_id: 'p3', done_at: done, decision: null },
    ]);
    expect(interviewTally(three)).toEqual({ done: 3, allDone: true, approve: 2, disapprove: 0, passed: true, blocked: false });
    expect(interviewTally(interviewSeats([]))).toEqual({ done: 0, allDone: false, approve: 0, disapprove: 0, passed: false, blocked: false });
    // Two disapprovals leave only one seat: two approvals can no longer be reached.
    const out = interviewSeats([
      { seat: 1, interviewer_id: 'p1', done_at: done, decision: 'disapprove' },
      { seat: 2, interviewer_id: 'p2', done_at: done, decision: 'disapprove' },
    ]);
    expect(interviewTally(out)).toMatchObject({ passed: false, blocked: true });
    // The same rule on database rows: done and approved, twice.
    expect(
      interviewsPassed([
        { done_at: done, decision: 'approve' },
        { done_at: done, decision: 'approve' },
      ]),
    ).toBe(true);
    expect(
      interviewsPassed([
        { done_at: done, decision: 'approve' },
        { done_at: null, decision: 'approve' },
      ]),
    ).toBe(false);
  });
});

describe('Background Check (owner, 2026-12-08)', () => {
  it('follows the business legitimacy list, plus the online reviews', () => {
    expect(BACKGROUND_ITEMS.map((i) => i.label)).toEqual([
      'Website',
      'LinkedIn',
      'Google Business profile and reviews',
      'Yelp reviews',
      'Better Business Bureau',
      'Registered business',
      'Licenses, insurance and certifications',
      'Time in business',
    ]);
  });

  // Owner, 2026-12-11: every item is optional; at least one must be ticked (was: every item, 2026-12-08).
  it('approving needs at least one item ticked', () => {
    const b = emptyBackground();
    expect(backgroundTally(b)).toEqual({ checked: 0, total: 8, enough: false });
    const one = { ...b, items: b.items.map((i, n) => (n === 1 ? { ...i, checkedAt: 'Dec 11, 2026, 9:00 AM', checkedBy: 'Laura Biche' } : i)) };
    expect(backgroundTally(one)).toEqual({ checked: 1, total: 8, enough: true });
    const all = { ...b, items: b.items.map((i) => ({ ...i, checkedAt: 'Dec 8, 2026, 9:00 AM', checkedBy: 'Laura Biche' })) };
    expect(backgroundTally(all)).toEqual({ checked: 8, total: 8, enough: true });
  });

  it('the voters take turns being in charge of the Background Checks, a month each, alphabetically from Dec 2026', () => {
    const voters = [
      { id: 'm', name: 'Mark Rogers' },
      { id: 'd', name: 'David Flaig' },
      { id: 'v', name: 'Michelle Velez' },
    ];
    expect(['2026-12', '2027-01', '2027-02', '2027-03', '2027-12'].map((k) => backgroundLead(voters, k)?.name)).toEqual([
      'David Flaig',
      'Mark Rogers',
      'Michelle Velez',
      'David Flaig',
      'David Flaig',
    ]);
    expect(backgroundLead([], '2027-01')).toBeNull();
  });

  it('links each item to where to look, with the guest’s name and business', () => {
    const l = backgroundLinks({ name: 'Gina Guest', business: 'Gina & Co', website: 'https://gina.example' });
    expect(l.website).toBe('https://gina.example');
    expect(l.linkedin).toContain('keywords=Gina%20Guest%20Gina%20%26%20Co');
    expect(l.yelp).toContain('find_desc=Gina%20%26%20Co');
    expect(backgroundLinks({ name: 'Gina Guest', business: null, website: null }).website).toBeNull();
  });

  it('reminds to call when the Background Check is not approved', () => {
    expect(guestReminders(flowFor({ stage: 'application_done', status: 'applied', background: { ...emptyBackground(), decision: 'disapprove' } }))).toEqual([
      { step: 'background', text: expect.stringContaining('Background Check not approved'), tone: 'red' },
    ]);
    // Owner, 2026-12-10: also once interviewers are chosen (the "interview" stage), since both run together.
    expect(guestReminders(flowFor({ stage: 'interview', status: 'applied', background: { ...emptyBackground(), decision: 'disapprove' } }))).toEqual([
      { step: 'background', text: expect.stringContaining('Background Check not approved'), tone: 'red' },
    ]);
  });

  it('says which of the two side-by-side steps is still open (owner, 2026-12-10)', () => {
    const twoApproved = interviewSeats([
      { seat: 1, interviewer_id: 'a', done_at: '2026-12-10T10:00:00Z', decision: 'approve' },
      { seat: 2, interviewer_id: 'b', done_at: '2026-12-10T11:00:00Z', decision: 'approve' },
    ]);
    const bgApproved = { ...emptyBackground(), decision: 'approve' as const };
    expect(vettingOf({ background: bgApproved, interviews: twoApproved })).toEqual({ background: true, interviews: true });
    expect(vettingOf({ background: emptyBackground(), interviews: interviewSeats([]) })).toEqual({ background: false, interviews: false });
    // Interviews passed, Background Check not yet approved.
    expect(guestReminders(flowFor({ stage: 'interview', status: 'applied', interviews: twoApproved }))).toEqual([
      { step: 'background', text: 'Two interviews are approved. Approve the Background Check to move them on to Voting.', tone: 'amber' },
    ]);
    // Background Check approved, interviews not yet passed.
    expect(guestReminders(flowFor({ stage: 'interview', status: 'applied', background: bgApproved }))).toEqual([
      { step: 'panel', text: 'The Background Check is approved. Two approved interviews move them on to Voting.', tone: 'teal' },
    ]);
    // Both done: they are at Voting, so neither reminder shows.
    expect(
      guestReminders(
        flowFor({
          stage: 'interview',
          status: 'applied',
          background: bgApproved,
          interviews: twoApproved,
          interviewDone: true,
          votingInvitedOn: 'Dec 10, 2026',
        }),
      ),
    ).toEqual([]);
  });
});

describe('Voting (owner, 2026-12-08; three voters, all must approve, since 2026-12-11)', () => {
  const three = ['a', 'b', 'c'].map((id) => ({ voterId: id, name: `Voter ${id}`, vote: null as 'approve' | 'disapprove' | null, at: null }));
  const cast = (approve: number, disapprove: number) =>
    three.map((v, i) => ({ ...v, vote: i < approve ? ('approve' as const) : i < approve + disapprove ? ('disapprove' as const) : null }));

  it('all three must approve; one Disapprove decides it', () => {
    expect(finalVoteTally(cast(0, 0))).toMatchObject({ needed: 3, result: null, waiting: 3 });
    expect(finalVoteTally(cast(2, 0))).toMatchObject({ result: null, waiting: 1 });
    expect(finalVoteTally(cast(3, 0))).toMatchObject({ result: 'approve', waiting: 0 });
    expect(finalVoteTally(cast(0, 1))).toMatchObject({ result: 'disapprove' });
    expect(finalVoteTally(cast(2, 1))).toMatchObject({ result: 'disapprove' });
    expect(finalVoteTally([])).toMatchObject({ result: null });
  });

  it('voters and subs come from the Management list (approved admins only), in its order', () => {
    const p = (id: string, first: string, o: Partial<{ role: string; status: string }> = {}) => ({
      id,
      first_name: first,
      last_name: 'X',
      role: 'admin',
      status: 'approved',
      ...o,
    });
    expect(
      votingPanel([
        { guest_vote: 'sub', profile: p('v', 'Viv') },
        { guest_vote: 'voter', profile: [p('m', 'Mark')] },
        { guest_vote: null, profile: p('j', 'Jeanie') },
        { guest_vote: 'voter', profile: p('d', 'David') },
        { guest_vote: 'voter', profile: p('n', 'Nora', { role: 'member' }) },
        { guest_vote: 'sub', profile: null },
      ]),
    ).toEqual({
      voters: [
        { id: 'm', name: 'Mark X' },
        { id: 'd', name: 'David X' },
      ],
      subs: [{ id: 'v', name: 'Viv X' }],
    });
  });

  it('a sub’s vote fills the seat of the voter they stand in for', () => {
    const voters = [
      { id: 'm', name: 'Mark' },
      { id: 'd', name: 'David' },
    ];
    const subs = [{ id: 'v', name: 'Viv' }];
    const seats = voteSeats(voters, subs, [
      { seat_id: 'm', voter_id: 'm', vote: 'approve' },
      { seat_id: 'd', voter_id: 'v', vote: 'approve' },
      { seat_id: 'x', voter_id: 'x', vote: 'disapprove' },
    ]);
    expect(seats).toEqual([
      { voterId: 'm', name: 'Mark', vote: 'approve', at: null, byId: null, by: null },
      { voterId: 'd', name: 'David', vote: 'approve', at: null, byId: 'v', by: 'Viv' },
    ]);
    expect(finalVoteTally(seats).result).toBe('approve');
  });

  it('reminds to send the voting invitation until it is sent or someone votes (owner, 2026-12-09)', () => {
    const at = { stage: 'interview' as const, status: 'applied' as const, interviewDone: true };
    expect(guestReminders(flowFor({ ...at, votes: cast(0, 0) }))).toEqual([
      { step: 'vote', text: 'Voting invitation not sent to the Membership Committee yet.', tone: 'amber' },
      { step: 'vote', text: 'Waiting for 3 of 3 votes (all 3 must approve).', tone: 'teal' },
    ]);
    expect(guestReminders(flowFor({ ...at, votes: cast(0, 0), votingInvitedOn: 'Dec 9, 2026' }))).toEqual([
      { step: 'vote', text: 'Waiting for 3 of 3 votes (all 3 must approve).', tone: 'teal' },
    ]);
  });

  it('an approved vote waits for Approve membership in the Membership Approval (owner, 2026-12-09)', () => {
    const at = { stage: 'interview' as const, status: 'applied' as const, interviewDone: true };
    const passed = flowFor({ ...at, votes: cast(3, 0) });
    expect(votePassed(passed)).toBe(true);
    expect(guestReminders(passed)).toEqual([{ step: 'membership', text: 'The vote approved them: press Approve membership.', tone: 'amber' }]);
    expect(votePassed(flowFor({ ...at, votes: cast(2, 0) }))).toBe(false);
    expect(votePassed(flowFor({ ...at, votes: cast(3, 0), interviewDone: false }))).toBe(false);
    expect(votePassed(flowFor({ ...at, votes: cast(3, 0), status: 'joined' }))).toBe(false);
  });

  it('reminds how many are still to vote', () => {
    const at = { stage: 'interview' as const, status: 'applied' as const, interviewDone: true, votingInvitedOn: 'Dec 9, 2026' };
    expect(guestReminders(flowFor({ ...at, votes: cast(2, 0) }))).toEqual([
      { step: 'vote', text: 'Waiting for 1 of 3 votes (all 3 must approve).', tone: 'teal' },
    ]);
  });
});
