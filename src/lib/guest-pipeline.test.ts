import { describe, expect, it } from 'vitest';
import {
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
  isGuestStage,
  laterStage,
  previousStage,
  rankSlots,
  stepState,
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
      'Application Form Accomplished',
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
    panel: null,
    membershipDeclined: null,
    welcomeSentOn: null,
    welcomeDismissed: false,
    ...o,
  });

  it('the guest list has six steps, ending with the Final Vote (owner, 2026-12-05)', () => {
    expect(GUEST_STEPS.map((s) => guestStepLabels[s])).toEqual([
      'Accept or Reject',
      'Zoom Link',
      'Application Form',
      'Interviews',
      'Membership Approved',
      'Final Vote',
    ]);
  });

  it('uses the owner’s wording for the first column', () => {
    expect(guestStageHints.review).toMatch(/^New requests\. Check for membership rules compliance, or category conflict, then accept or decline\./);
  });

  it('shows progress per step', () => {
    expect(guestProgress('review')).toEqual({ step: 0, done: 0 });
    expect(guestProgress('application_done')).toEqual({ step: 2, done: 2.5 });
    expect(guestProgress('approved')).toEqual({ step: 5, done: 6 });
    expect(stepState('send_application', 'zoom')).toBe('done');
    expect(stepState('send_application', 'form')).toBe('current');
    expect(stepState('send_application', 'panel')).toBe('todo');
    expect(stepState('approved', 'membership')).toBe('done');
    expect(stepState('approved', 'vote')).toBe('done');
  });

  it('interviews done: the guest is at the Final Vote; Membership Approved fills only with the approval', () => {
    expect(guestProgress('interview')).toEqual({ step: 3, done: 3 });
    expect(guestProgress('interview', true)).toEqual({ step: 5, done: 4 });
    expect(stepState('interview', 'panel', true)).toBe('done');
    expect(stepState('interview', 'vote', true)).toBe('current');
    expect(stepState('interview', 'membership', true)).toBe('todo');
    expect(stepState('interview', 'vote')).toBe('todo');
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
    expect(guestReminders(flow({ stage: 'send_application', status: 'visited', formSentOn: 'Dec 4, 2026', formDue: { on: 'Jan 3, 2027', overdue: true } }))).toEqual([
      { step: 'form', text: 'The 30 days ended Jan 3, 2027 without the form. Call them, send it again, or reject.', tone: 'red' },
    ]);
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
    ]);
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
    expect(guestReminders(flow({ ...base, interviewDone: true, panel: panel({}) }))).toEqual([]);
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
      { seat: 1, interviewerId: null, interviewerName: null, done: false, decision: null },
      { seat: 2, interviewerId: null, interviewerName: null, done: false, decision: null },
      { seat: 3, interviewerId: null, interviewerName: null, done: false, decision: null },
    ]);
  });

  it('fills each seat with its interviewer, done mark and decision', () => {
    const seats = interviewSeats(
      [
        { seat: 2, interviewer_id: 'p2', done_at: '2026-12-05T18:00:00Z', decision: 'disapprove' },
        { seat: 1, interviewer_id: 'p1', done_at: null, decision: null },
      ],
      nameOf,
    );
    expect(seats).toEqual([
      { seat: 1, interviewerId: 'p1', interviewerName: 'Laura Lead', done: false, decision: null },
      { seat: 2, interviewerId: 'p2', interviewerName: 'Bob Board', done: true, decision: 'disapprove' },
      { seat: 3, interviewerId: null, interviewerName: null, done: false, decision: null },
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

  it('counts the interviews done and the decisions; all done only when all three are', () => {
    const done = '2026-12-05T18:00:00Z';
    const two = interviewSeats([
      { seat: 1, interviewer_id: 'p1', done_at: done, decision: 'approve' },
      { seat: 2, interviewer_id: 'p2', done_at: done, decision: 'disapprove' },
      { seat: 3, interviewer_id: 'p3', done_at: null, decision: null },
    ]);
    expect(interviewTally(two)).toEqual({ done: 2, allDone: false, approve: 1, disapprove: 1 });
    const three = interviewSeats([
      { seat: 1, interviewer_id: 'p1', done_at: done, decision: 'approve' },
      { seat: 2, interviewer_id: 'p2', done_at: done, decision: 'approve' },
      { seat: 3, interviewer_id: 'p3', done_at: done, decision: null },
    ]);
    expect(interviewTally(three)).toEqual({ done: 3, allDone: true, approve: 2, disapprove: 0 });
    expect(interviewTally(interviewSeats([]))).toEqual({ done: 0, allDone: false, approve: 0, disapprove: 0 });
  });
});
