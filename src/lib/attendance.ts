type Status = 'present' | 'excused' | 'absent';

/**
 * The support team (Cedrick, Shermaine, Rachanee): Super Admins hidden from the directory. They aren't BARP members,
 * so they are left out of the attendance list, counts and absence alerts (owner, 2026-12-07). Vivienne is a Super
 * Admin too but is in the directory, so she still counts.
 */
export function isSupportStaff(p: { is_owner?: boolean | null; show_in_directory?: boolean | null }) {
  return !!p.is_owner && p.show_in_directory === false;
}

type Meeting = { id: string; starts_at: string; cancelled_reason?: string | null };
type Row = { meeting_id: string; status: Status; checked_in_at: string | null; method: string };

/**
 * Past meetings (newest first) joined with attendance records; missing records count as absent.
 * Cancelled meetings (e.g. Nov 23, Thanksgiving) were never held, so they are left out (owner, 2026-12-03).
 */
export function attendanceHistory<M extends Meeting>(pastMeetings: M[], rows: Row[]) {
  const byMeeting = new Map(rows.map((r) => [r.meeting_id, r]));
  const items = pastMeetings
    .filter((m) => !m.cancelled_reason)
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
    .map((m) => {
      const r = byMeeting.get(m.id);
      return { meeting: m, status: (r?.status ?? 'absent') as Status, checkedInAt: r?.checked_in_at ?? null, method: r?.method ?? null };
    });
  let streak = 0;
  for (const i of items) {
    if (i.status === 'present') streak++;
    else if (i.status === 'excused') continue;
    else break;
  }
  return { items, streak, present: items.filter((i) => i.status === 'present').length, held: items.length };
}
