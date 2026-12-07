// BARP Champion scoring. Pure functions: the data is loaded in lib/data/champion.ts.
// Owner, 2026-10-30: just three things score, one point each: a referral given, a one-to-one done, a meeting
// attended. (Was referral 5, closed +10, one-to-one 3, visitor 4/+10, meeting 2/substitute 1, presentation 3.)
// Owner meeting 2026-10-30: a visitor brought (a guest who attended) is worth a point too.
// Owner, 2026-12-05: a closed business (credited to the member who gave the referral) is worth a point too. Its dollar
// value never earns points and is never shown with a name (only the giver, the receiver and the Super Admins see it).
// Substitutes and presentations are still counted and shown, but earn no points.

export const CHAMPION_POINTS = {
  referral: 1,
  oneOnOne: 1,
  meeting: 1,
  visitor: 1,
  closed: 1,
} as const;

/**
 * From January 2027 (owner meeting 2026-10-30): presentations and perfect attendance score too.
 * 5-minute presentation 1 point, 10-minute presentation 2 points, every meeting of the month attended 1 point.
 */
export const CHAMPION_2027_FROM = '2027-01';
export const CHAMPION_2027_POINTS = { fiveMinute: 1, tenMinute: 2, perfectAttendance: 1 } as const;

/** Members must attend at least this share of the month's meetings (where attendance was taken) to qualify. */
export const CHAMPION_MIN_ATTENDANCE = 0.75;

export type ChampionInput = {
  members: { id: string; name: string }[];
  /** Referral slips filed in the month, by giver. */
  referrals: { from_id: string | null }[];
  /** Referrals marked closed business in the month (closed_at in the month), by giver. */
  closed: { from_id: string | null; amount: number | null }[];
  /** Confirmed one-to-ones met in the month. */
  oneOnOnes: { reporter_id: string | null; partner_id: string | null }[];
  /** Invited guests who attended a meeting in the month, by inviting member. */
  visitors: { referrer_id: string | null }[];
  /** People invited by a member who were approved as members in the month. */
  joined: { referred_by: string | null }[];
  /** Meetings in the month whose attendance was taken. */
  meetingsTaken: number;
  /** Attendance rows for those meetings. */
  attendance: { profile_id: string; status: string; substitute: boolean }[];
  /**
   * Presentations (5- or 10-minute) given at meetings in the period. `slot`: 'education' = 5-minute, 'presentation' = 10-minute;
   * `minutes`: 10 when the first slot was a 10-minute business presentation at that meeting (owner, 2026-12-07).
   * `month` ("2027-01"): the meeting's month, so lifetime totals only give presentation points from CHAMPION_2027_FROM.
   */
  presentations: { profile_id: string | null; slot?: string | null; minutes?: number; month?: string }[];
  /** "2026-10": the month being scored. Presentation and perfect-attendance points apply from CHAMPION_2027_FROM. */
  month?: string;
  /**
   * The perfect-attendance point (from 2027) is for a whole month. Per-meeting periods and lifetime totals leave it out
   * (owner 2026-11-23: the champion is now chosen at every meeting). Default: on.
   */
  perfectAttendanceBonus?: boolean;
};

export type ChampionRow = {
  id: string;
  name: string;
  points: number;
  referrals: number;
  closed: number;
  closedAmount: number;
  oneOnOnes: number;
  visitors: number;
  joined: number;
  meetings: number;
  substitutes: number;
  presentations: number;
  /** Points from presentations (5-minute 1, 10-minute 2), from January 2027. */
  presentationPoints: number;
  /** Attended every meeting of the month that had attendance taken (from January 2027 worth a point). */
  perfectAttendance: boolean;
  attendanceShare: number | null;
  eligible: boolean;
};

/**
 * A champion's points without the dollar value of their closed business (owner, 2026-12-05: dollar amounts are seen only
 * by the giver, the receiver and the Super Admins; the number of closed business counts and may be shown). Used for
 * everything stored in the public champion tables or sent to member pages.
 */
export function withoutClosedAmount<T extends Partial<ChampionRow>>(row: T): Omit<T, 'closedAmount'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { closedAmount, ...rest } = row;
  return rest;
}

export function scoreChampion(input: ChampionInput): ChampionRow[] {
  const rows = new Map<string, ChampionRow>(
    input.members.map((m) => [
      m.id,
      {
        id: m.id,
        name: m.name,
        points: 0,
        referrals: 0,
        closed: 0,
        closedAmount: 0,
        oneOnOnes: 0,
        visitors: 0,
        joined: 0,
        meetings: 0,
        substitutes: 0,
        presentations: 0,
        presentationPoints: 0,
        perfectAttendance: false,
        attendanceShare: null,
        eligible: true,
      },
    ]),
  );
  const get = (id: string | null) => (id ? rows.get(id) : undefined);

  for (const r of input.referrals) {
    const row = get(r.from_id);
    if (row) row.referrals++;
  }
  for (const r of input.closed) {
    const row = get(r.from_id);
    if (row) {
      row.closed++;
      row.closedAmount += Number(r.amount ?? 0);
    }
  }
  // One-to-ones count once per pair per month, for both members.
  const pairs = new Set<string>();
  for (const o of input.oneOnOnes) {
    if (!o.reporter_id || !o.partner_id) continue;
    const key = [o.reporter_id, o.partner_id].sort().join(':');
    if (pairs.has(key)) continue;
    pairs.add(key);
    for (const id of [o.reporter_id, o.partner_id]) {
      const row = get(id);
      if (row) row.oneOnOnes++;
    }
  }
  for (const v of input.visitors) {
    const row = get(v.referrer_id);
    if (row) row.visitors++;
  }
  for (const j of input.joined) {
    const row = get(j.referred_by);
    if (row) row.joined++;
  }
  for (const a of input.attendance) {
    const row = get(a.profile_id);
    if (!row) continue;
    if (a.status === 'present' && a.substitute) row.substitutes++;
    else if (a.status === 'present') row.meetings++;
  }
  const newRules = !!input.month && input.month >= CHAMPION_2027_FROM;
  const P27 = CHAMPION_2027_POINTS;
  for (const p of input.presentations) {
    const row = get(p.profile_id);
    if (!row) continue;
    row.presentations++;
    const scored = p.month ? p.month >= CHAMPION_2027_FROM : newRules;
    if (scored) row.presentationPoints += p.minutes === 10 || p.slot === 'presentation' ? P27.tenMinute : P27.fiveMinute;
  }
  const bonus = newRules && input.perfectAttendanceBonus !== false;

  const P = CHAMPION_POINTS;
  for (const row of rows.values()) {
    row.perfectAttendance = input.meetingsTaken > 0 && row.meetings >= input.meetingsTaken;
    row.points =
      row.referrals * P.referral +
      row.oneOnOnes * P.oneOnOne +
      row.meetings * P.meeting +
      row.visitors * P.visitor +
      row.closed * P.closed +
      row.presentationPoints +
      (bonus && row.perfectAttendance ? P27.perfectAttendance : 0);
    if (input.meetingsTaken > 0) {
      row.attendanceShare = (row.meetings + row.substitutes) / input.meetingsTaken;
      row.eligible = row.attendanceShare >= CHAMPION_MIN_ATTENDANCE;
    }
  }
  // Highest points first; ties go to more closed business, then more referrals given.
  return [...rows.values()]
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points || b.closedAmount - a.closedAmount || b.referrals - a.referrals || a.name.localeCompare(b.name));
}

/** The automatic pick: the top eligible member, or null when nobody scored. */
export const autoChampion = (rows: ChampionRow[]) => rows.find((r) => r.eligible) ?? null;

/** First and last moment of a calendar month in Pacific time, as ISO strings, plus the YYYY-MM-01 key. */
export function monthRange(month: string): { key: string; from: string; to: string; label: string } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const key = `${y}-${String(m).padStart(2, '0')}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  // Pacific is UTC-7/-8; 08:00 UTC is safely past midnight Pacific on the 1st.
  return {
    key,
    from: `${key}T08:00:00Z`,
    to: `${next}T08:00:00Z`,
    label: new Date(`${key}T12:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  };
}

/** "2026-10" for a date, in Pacific time. */
export const monthOf = (d: Date) => d.toLocaleString('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'America/Los_Angeles' }).slice(0, 7);

/** The month before "2026-10" → "2026-09". */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

// --- Per-meeting periods (owner, 2026-11-23) ------------------------------------------------------------------------

/**
 * Meetings that end after this choose a champion each; earlier months keep their monthly champion. On the live site the
 * first is Dec 7, 2026 (the Nov 9 meeting ended before this, and Nov 23 was cancelled).
 */
export const MEETING_CHAMPION_FROM = '2026-11-10T00:00:00Z';

export type HeldMeeting = { id: string; starts_at: string; ends_at: string | null };

/** "2026-11-09T17:30:00.000Z" for any timestamp the database returns (it may carry a +08:00 style offset). */
export const utc = (t: string) => new Date(t).toISOString();

/** A meeting's end (UTC ISO), or 75 minutes after it starts when no end is saved. */
export const meetingEnd = (m: HeldMeeting) => (m.ends_at ? utc(m.ends_at) : new Date(new Date(m.starts_at).getTime() + 75 * 60_000).toISOString());

/** "2026-11-09" in Pacific time. */
export const pacificDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });

/** "2026-11-09" + n days. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type ChampionPeriod = {
  meetingId: string;
  /** When the previous held meeting ended (null for the first meeting). Points after this count. */
  from: string | null;
  /** When this meeting ends. Points up to here count, so reports made during the meeting count. */
  to: string;
  /** The previous held meeting's start, for "since the Nov 9 meeting". */
  previousStart: string | null;
  startsAt: string;
};

/**
 * The scoring period of each meeting: from the end of the previous held meeting to the end of this one.
 * `held`: regular meetings that were not cancelled, in any order.
 */
export function championPeriods(held: HeldMeeting[]): ChampionPeriod[] {
  const sorted = held.map((m) => ({ ...m, starts_at: utc(m.starts_at) })).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return sorted.map((m, i) => {
    const prev = i > 0 ? sorted[i - 1]! : null;
    return { meetingId: m.id, from: prev ? meetingEnd(prev) : null, to: meetingEnd(m), previousStart: prev?.starts_at ?? null, startsAt: m.starts_at };
  });
}

/**
 * One-to-ones only have a date (met_on). A period counts the days after the previous meeting's day, up to and including
 * this meeting's day: [gte, lt).
 */
export function oneOnOneDays(period: { from: string | null; to: string }): { gte: string | null; lt: string } {
  return { gte: period.from ? addDays(pacificDate(period.from), 1) : null, lt: addDays(pacificDate(period.to), 1) };
}

/** "Dec 7, 2026" */
export const meetingDateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' });
