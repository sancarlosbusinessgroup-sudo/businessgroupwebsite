import { describe, expect, it } from 'vitest';
import { buildActionItems, splitDone, type ActionInput } from './admin-action-items';

const now = new Date('2026-11-24T20:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const daysAgo = (d: number) => hoursAgo(d * 24);
const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

const quiet: ActionInput = {
  now,
  lastMeeting: { id: 'm1', starts_at: hoursAgo(50), ends_at: hoursAgo(48) },
  lastAttendanceTaken: true,
  lastZoomToReview: 0,
  lastMemberRecapSent: 30,
  lastManagementRecapSent: 12,
  managementRecapEnabled: true,
  nextMeeting: { id: 'm2', starts_at: inDays(5), ends_at: inDays(5), hasZoomLink: true, bookedSlots: ['education', 'presentation'] },
  atAbsenceLimit: [],
  openCorrections: 0,
  pendingApplications: [],
  guests: [],
  failedEmails: 0,
  onboardingOverdue: [],
};
const guest = (over: Partial<ActionInput['guests'][number]>): ActionInput['guests'][number] => ({
  id: 'g1',
  name: 'Gina Guest',
  email: 'gina@example.test',
  status: 'requested',
  created_at: daysAgo(3),
  one_on_ones_done_at: null,
  zoomSentAt: null,
  applyInviteAt: null,
  meetingEnded: false,
  ...over,
});
const keys = (d: Partial<ActionInput>) => buildActionItems({ ...quiet, ...d }).map((i) => i.key);

describe('Items that Need Immediate Action (owner, 2026-11-24)', () => {
  it('lists nothing when everything is done', () => {
    expect(buildActionItems(quiet)).toEqual([]);
  });

  it('asks for attendance, Zoom names and the Follow Up Email for the last meeting; urgent after 20 hours', () => {
    const items = buildActionItems({ ...quiet, lastAttendanceTaken: false, lastZoomToReview: 3, lastMemberRecapSent: 0 });
    expect(items.map((i) => i.key)).toEqual(['attendance', 'zoom-review', 'member-recap']);
    expect(items[0]).toMatchObject({ tone: 'red', href: '/admin/attendance?m=m1' });
    expect(items[1]!.title).toMatch(/^Match 3 Zoom names/);
    expect(items[2]!.detail).toMatch(/Take attendance first/);
    const fresh = buildActionItems({ ...quiet, lastMeeting: { id: 'm1', starts_at: hoursAgo(3), ends_at: hoursAgo(1) }, lastAttendanceTaken: false });
    expect(fresh.find((i) => i.key === 'attendance')!.tone).toBe('amber');
  });

  it('stops nagging about a meeting two weeks after it', () => {
    expect(keys({ lastMeeting: { id: 'm1', starts_at: daysAgo(16), ends_at: daysAgo(16) }, lastAttendanceTaken: false, lastMemberRecapSent: 0 })).toEqual([]);
  });

  it('flags a Management recap that did not go out after a day, and a switched-off recap', () => {
    expect(keys({ lastManagementRecapSent: 0 })).toEqual(['management-recap']);
    expect(keys({ lastManagementRecapSent: 0, lastMeeting: { id: 'm1', starts_at: hoursAgo(12), ends_at: hoursAgo(10) } })).toEqual([]);
    expect(keys({ lastManagementRecapSent: 0, managementRecapEnabled: false })).toEqual(['management-recap-off']);
  });

  it('walks each guest through the stages', () => {
    const one = (g: Partial<ActionInput['guests'][number]>, apps: ActionInput['pendingApplications'] = []) =>
      buildActionItems({ ...quiet, guests: [guest(g)], pendingApplications: apps })[0];
    expect(one({})).toMatchObject({ title: 'Accept or reject Gina Guest', tone: 'amber' });
    expect(one({ zoomSentAt: daysAgo(2) })).toBeUndefined();
    // Owner, 2026-11-25: First Zoom Done instead of "visited", and accepting no longer sends the Zoom link.
    expect(one({ zoomSentAt: daysAgo(2), meetingEnded: true })!.title).toBe('Did Gina Guest join a Zoom?');
    expect(one({ accepted: true })!.title).toBe('Send Gina Guest the Zoom link');
    expect(one({ accepted: true, zoomDismissed: true })).toBeUndefined();
    expect(one({ status: 'visited', zoomSentAt: daysAgo(9) })!.title).toBe('Send Gina Guest the application form');
    expect(one({ status: 'visited', applyInviteAt: daysAgo(1) })).toBeUndefined();
    const app = [{ id: 'p1', name: 'Gina Guest', email: 'GINA@example.test', created_at: daysAgo(1) }];
    // Owner, 2026-12-08: Background Check and interviews, then the vote by Management ("Voting" since 2026-12-09; was one-to-ones, then approve).
    expect(one({ status: 'applied' }, app)!.title).toBe('Background Check and interviews for Gina Guest');
    expect(one({ status: 'applied', one_on_ones_done_at: daysAgo(0) }, app)).toMatchObject({
      title: 'Voting for Gina Guest',
      href: '/admin/guests#guests',
    });
    expect(one({ status: 'joined' })).toBeUndefined();
  });

  it('asks to phone rejected guests and to tell guests their interview time (owner, 2026-11-25)', () => {
    const items = buildActionItems({
      ...quiet,
      calls: [
        { id: 'g1', name: 'Gina Guest', phone: '650-555-0100', why: 'rejected' },
        { id: 'g2', name: 'Hal Hopeful', phone: null, why: 'membership' },
      ],
      panelEmails: [{ id: 'p1', name: 'Ivy Interview' }],
    });
    expect(items.map((i) => i.title)).toEqual(['Call Gina Guest (650-555-0100)', 'Call Hal Hopeful', 'Tell Ivy Interview when their panel interview is']);
    expect(items[0]!.tone).toBe('red');
    expect(items[2]!.href).toBe('/admin/panel/p1');
  });

  it('lists applications that have no guest request on their own', () => {
    const items = buildActionItems({ ...quiet, pendingApplications: [{ id: 'p9', name: 'Ann Apply', email: null, created_at: daysAgo(2) }] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'Review Ann Apply’s application', href: '/admin/guests#application-p9' });
  });

  it('checks the next meeting’s Zoom link and open slots only when it is within two weeks', () => {
    const next = { id: 'm2', starts_at: inDays(5), ends_at: inDays(5), hasZoomLink: false, bookedSlots: ['education'] };
    const items = buildActionItems({ ...quiet, nextMeeting: next });
    expect(items.map((i) => i.key)).toEqual(['zoom-link', 'slots']);
    expect(items[1]!.title).toMatch(/^10-minute presentation slot is open on/);
    expect(keys({ nextMeeting: { ...next, starts_at: inDays(20) } })).toEqual([]);
  });

  it('puts urgent items first and covers absences, corrections, onboarding and failed emails', () => {
    const items = buildActionItems({
      ...quiet,
      failedEmails: 2,
      openCorrections: 1,
      onboardingOverdue: ['Nina New'],
      atAbsenceLimit: ['Al Absent'],
    });
    expect(items.map((i) => i.key)).toEqual(['absences', 'corrections', 'emails', 'onboarding']);
    expect(items.find((i) => i.key === 'emails')!.href).toBe('/admin/history#email-logs');
    expect(items.find((i) => i.key === 'corrections')!.title).toBe('1 attendance correction request to look at');
  });
});

describe('splitDone (DONE on the notifications, owner 2026-12-09)', () => {
  const item = (key: string, title: string, tone: 'red' | 'amber' | 'teal' = 'amber') => ({ key, title, detail: '', tab: 'Attendance', href: '/admin', tone });
  const items = [
    item('attendance', 'Take attendance for the Dec 7, 2026 meeting', 'red'),
    item('guest-g1', 'Send Gina Guest the Zoom link'),
    item('emails', '2 emails failed'),
  ];

  it('hides what was marked done and lists it newest first with who and when', () => {
    const { open, done } = splitDone(items, [
      { item_key: 'emails', item_title: '2 emails failed', done_by_name: 'Ana Admin', done_at: '2026-12-08T10:00:00Z' },
      { item_key: 'attendance', item_title: 'Take attendance for the Dec 7, 2026 meeting', done_by_name: 'Ben Admin', done_at: '2026-12-09T10:00:00Z' },
    ]);
    expect(open.map((i) => i.key)).toEqual(['guest-g1']);
    expect(done.map((i) => [i.key, i.doneBy, i.doneAt])).toEqual([
      ['attendance', 'Ben Admin', '2026-12-09T10:00:00Z'],
      ['emails', 'Ana Admin', '2026-12-08T10:00:00Z'],
    ]);
  });

  it('shows the task again when it comes back changed (next meeting, next step, new count)', () => {
    const { open, done } = splitDone(items, [
      { item_key: 'attendance', item_title: 'Take attendance for the Nov 30, 2026 meeting', done_by_name: 'A', done_at: '2026-12-01T10:00:00Z' },
      { item_key: 'guest-g1', item_title: 'Accept or reject Gina Guest', done_by_name: 'A', done_at: '2026-12-01T10:00:00Z' },
      { item_key: 'emails', item_title: '1 email failed', done_by_name: 'A', done_at: '2026-12-01T10:00:00Z' },
    ]);
    expect(open).toEqual(items);
    expect(done).toEqual([]);
  });
});
