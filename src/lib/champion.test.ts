import { describe, expect, it } from 'vitest';
import {
  autoChampion,
  championPeriods,
  meetingDateLabel,
  monthOf,
  monthRange,
  oneOnOneDays,
  previousMonth,
  scoreChampion,
  type ChampionInput,
} from './champion';

const base: ChampionInput = {
  members: [
    { id: 'a', name: 'Ana' },
    { id: 'b', name: 'Bob' },
    { id: 'c', name: 'Cy' },
  ],
  referrals: [],
  closed: [],
  oneOnOnes: [],
  visitors: [],
  joined: [],
  meetingsTaken: 0,
  attendance: [],
  presentations: [],
};

describe('BARP Champion scoring', () => {
  it('gives one point per referral, one-to-one, meeting attended, visitor brought and closed business', () => {
    const rows = scoreChampion({
      ...base,
      referrals: [{ from_id: 'a' }, { from_id: 'a' }],
      closed: [{ from_id: 'a', amount: 1000 }],
      oneOnOnes: [{ reporter_id: 'a', partner_id: 'b' }],
      visitors: [{ referrer_id: 'b' }],
      joined: [{ referred_by: 'b' }],
      meetingsTaken: 2,
      attendance: [
        { profile_id: 'a', status: 'present', substitute: false },
        { profile_id: 'a', status: 'present', substitute: true },
        { profile_id: 'b', status: 'present', substitute: false },
        { profile_id: 'b', status: 'present', substitute: false },
      ],
      presentations: [{ profile_id: 'b' }],
    });
    // One point each for a referral, a one-to-one and a meeting attended (owner, 2026-10-30), a visitor brought
    // (owner meeting 2026-10-30, Part 3) and a closed business (owner, 2026-12-05; its dollar value earns nothing).
    // Ana: 2 referrals + 1 closed business + 1 one-to-one + 1 meeting = 5 (the substitute earns nothing)
    // Bob: 1 one-to-one + 2 meetings + 1 visitor = 4 (joined and presentation earn nothing)
    expect(rows.map((r) => [r.name, r.points])).toEqual([
      ['Ana', 5],
      ['Bob', 4],
    ]);
    expect(rows[0]).toMatchObject({
      referrals: 2,
      closed: 1,
      closedAmount: 1000,
      oneOnOnes: 1,
      meetings: 1,
      substitutes: 1,
      attendanceShare: 1,
      eligible: true,
    });
  });

  it('from January 2027 adds presentation points (5-minute 1, 10-minute 2) and 1 for perfect attendance (owner meeting 2026-10-30)', () => {
    const input: ChampionInput = {
      ...base,
      meetingsTaken: 2,
      attendance: [
        { profile_id: 'a', status: 'present', substitute: false },
        { profile_id: 'a', status: 'present', substitute: false },
        { profile_id: 'b', status: 'present', substitute: false },
        { profile_id: 'b', status: 'present', substitute: true },
      ],
      presentations: [
        { profile_id: 'a', slot: 'presentation' },
        { profile_id: 'b', slot: 'education' },
      ],
    };
    // December 2026: old rules, meetings only. Ana 2, Bob 1 (the substitute earns nothing).
    expect(scoreChampion({ ...input, month: '2026-12' }).map((r) => [r.name, r.points])).toEqual([
      ['Ana', 2],
      ['Bob', 1],
    ]);
    // January 2027: Ana 2 meetings + 10-minute (2) + perfect attendance (1) = 5; Bob 1 meeting + 5-minute (1) = 2 (a substitute isn't perfect attendance).
    const jan = scoreChampion({ ...input, month: '2027-01' });
    expect(jan.map((r) => [r.name, r.points])).toEqual([
      ['Ana', 5],
      ['Bob', 2],
    ]);
    expect(jan[0]).toMatchObject({ presentationPoints: 2, perfectAttendance: true });
    expect(jan[1]).toMatchObject({ presentationPoints: 1, perfectAttendance: false });
  });

  it('counts a one-to-one once per pair per month', () => {
    const rows = scoreChampion({
      ...base,
      oneOnOnes: [
        { reporter_id: 'a', partner_id: 'b' },
        { reporter_id: 'b', partner_id: 'a' },
        { reporter_id: 'a', partner_id: 'c' },
      ],
    });
    expect(Object.fromEntries(rows.map((r) => [r.name, r.oneOnOnes]))).toEqual({ Ana: 2, Bob: 1, Cy: 1 });
  });

  it('needs 75% attendance to qualify; the automatic pick skips anyone below', () => {
    const rows = scoreChampion({
      ...base,
      referrals: [{ from_id: 'a' }, { from_id: 'a' }, { from_id: 'a' }, { from_id: 'b' }],
      meetingsTaken: 4,
      attendance: [
        { profile_id: 'a', status: 'present', substitute: false },
        { profile_id: 'a', status: 'present', substitute: false },
        ...[1, 2, 3].map(() => ({ profile_id: 'b', status: 'present', substitute: false })),
      ],
    });
    expect(rows.find((r) => r.name === 'Ana')).toMatchObject({ attendanceShare: 0.5, eligible: false });
    expect(autoChampion(rows)?.name).toBe('Bob');
  });

  it('breaks ties on closed business, then referrals given', () => {
    // One referral each (1 point each; closed business earns no points since 2026-10-30, it only breaks ties).
    const rows = scoreChampion({
      ...base,
      referrals: [{ from_id: 'a' }, { from_id: 'b' }],
      closed: [
        { from_id: 'a', amount: 500 },
        { from_id: 'b', amount: 900 },
      ],
    });
    expect(rows.map((r) => r.name)).toEqual(['Bob', 'Ana']);
  });

  it('nobody scores → no automatic pick', () => {
    expect(autoChampion(scoreChampion(base))).toBeNull();
  });
});

describe('months', () => {
  it('month range, label, previous month and month of a date (Pacific)', () => {
    expect(monthRange('2026-12')).toEqual({ key: '2026-12-01', from: '2026-12-01T08:00:00Z', to: '2027-01-01T08:00:00Z', label: 'December 2026' });
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(previousMonth('2026-10')).toBe('2026-09');
    expect(monthOf(new Date('2026-11-01T05:00:00Z'))).toBe('2026-10');
  });
});

describe('per-meeting champion (owner, 2026-11-23)', () => {
  const nov9 = { id: 'm1', starts_at: '2026-11-09T16:15:00Z', ends_at: '2026-11-09T17:30:00Z' };
  const dec7 = { id: 'm2', starts_at: '2026-12-07T16:15:00Z', ends_at: '2026-12-07T17:30:00Z' };
  const jan4 = { id: 'm3', starts_at: '2027-01-04T16:15:00Z', ends_at: null };

  it('each meeting scores from the end of the previous held meeting to its own end (so reports during it count)', () => {
    // The database may return times with an offset (+08:00 locally): everything comes back as UTC ISO.
    const dec7Offset = { ...dec7, starts_at: '2026-12-08T00:15:00+08:00', ends_at: '2026-12-08T01:30:00+08:00' };
    const periods = championPeriods([jan4, nov9, dec7Offset]);
    expect(periods.map((p) => p.meetingId)).toEqual(['m1', 'm2', 'm3']);
    expect(periods[0]).toMatchObject({ from: null, to: '2026-11-09T17:30:00.000Z', previousStart: null });
    expect(periods[1]).toMatchObject({ from: '2026-11-09T17:30:00.000Z', to: '2026-12-07T17:30:00.000Z', previousStart: '2026-11-09T16:15:00.000Z' });
    // No end saved: 75 minutes after the start.
    expect(periods[2]).toMatchObject({ from: '2026-12-07T17:30:00.000Z', to: '2027-01-04T17:30:00.000Z', startsAt: '2027-01-04T16:15:00.000Z' });
  });

  it('one-to-ones count from the day after the previous meeting to the meeting day itself', () => {
    expect(oneOnOneDays({ from: '2026-11-09T17:30:00Z', to: '2026-12-07T17:30:00Z' })).toEqual({ gte: '2026-11-10', lt: '2026-12-08' });
    expect(oneOnOneDays({ from: null, to: '2026-12-07T17:30:00Z' })).toEqual({ gte: null, lt: '2026-12-08' });
    expect(meetingDateLabel('2026-12-07T16:15:00Z')).toBe('Dec 7, 2026');
  });

  it('no perfect-attendance point per meeting or lifetime; presentations score by their own month', () => {
    const rows = scoreChampion({
      ...base,
      meetingsTaken: 1,
      attendance: [{ profile_id: 'a', status: 'present', substitute: false }],
      presentations: [
        { profile_id: 'a', slot: 'presentation', month: '2027-01' },
        { profile_id: 'b', slot: 'presentation', month: '2026-12' },
      ],
      month: '2027-01',
      perfectAttendanceBonus: false,
    });
    // Ana: meeting 1 + 10-minute presentation 2 = 3 (no perfect-attendance point). Bob's December talk earns nothing.
    expect(rows.find((r) => r.id === 'a')).toMatchObject({ points: 3, perfectAttendance: true, eligible: true });
    expect(rows.find((r) => r.id === 'b')).toBeUndefined();
  });
});

describe('withoutClosedAmount (owner, 2026-12-05)', () => {
  it('drops the dollar value of closed business and keeps the count', async () => {
    const { withoutClosedAmount } = await import('./champion');
    expect(withoutClosedAmount({ points: 20, referrals: 2, closed: 1, closedAmount: 43750 })).toEqual({ points: 20, referrals: 2, closed: 1 });
    expect(withoutClosedAmount({})).toEqual({});
  });
});
