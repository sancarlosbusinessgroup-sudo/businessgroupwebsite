import type { Metadata } from 'next';
import { AdminNav } from '@/components/AdminNav';
import { HowThisWorks } from '@/components/HowThisWorks';
import { EmptyState, Notice } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { absencesFor, memberSince } from '@/lib/data/attendance';
import { formatMeetingDate, formatMeetingTime, isoToPacificLocal } from '@/lib/dates';
import { createClient } from '@/lib/supabase/server';
import { loadLiveAttendance } from '@/lib/data/live-attendance';
import { ABSENCE_LIMIT, attendanceFlags, parseZoomMeetingId } from '@/lib/zoom';
import { AttendanceRulesBox } from '@/components/Rules';
import { zoomConfigured } from '@/lib/zoom-api';
import { isLiveWindow } from '@/lib/zoom-live';
import { AttendanceTable, FetchZoomButton, GroupEndForm, ReviewRow, VisitorInviterRow, type AttendanceRow } from './AttendanceForms';
import { LiveAttendance } from './LiveAttendance';
import { CorrectionRequests } from '../MovedSections';

export const metadata: Metadata = { title: 'Attendance' };

const timeOf = (iso: string | null) => (iso ? formatMeetingTime(new Date(iso)) : null);

export default async function AdminAttendancePage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireAdmin();
  const { m } = await searchParams;
  const supabase = await createClient();
  const now = new Date();
  const [meetingsRes, membersRes] = await Promise.all([
    supabase
      .from('meetings')
      .select('id, title, starts_at, ends_at, cancelled_reason')
      .eq('category', 'Networking')
      // Up to an hour ahead, so the live view is ready as people start joining.
      .lte('starts_at', new Date(now.getTime() + 3_600_000).toISOString())
      .order('starts_at', { ascending: false })
      .limit(26),
    supabase
      .from('profiles')
      .select('id, first_name, last_name, approved_at, member_since, created_at')
      .eq('status', 'approved')
      .order('first_name')
      .order('last_name'),
  ]);
  if (meetingsRes.error || membersRes.error) throw new Error('Could not load attendance');
  const meetings = meetingsRes.data ?? [];
  const members = membersRes.data ?? [];
  const meeting = meetings.find((x) => x.id === m) ?? meetings.find((x) => !x.cancelled_reason) ?? meetings[0];
  const absences = await absencesFor(
    supabase,
    members.map((p) => ({ id: p.id, since: memberSince(p) })),
    now,
  );
  const alerts = members.filter((p) => absences.get(p.id)?.atLimit);
  const connected = zoomConfigured();

  let body = <EmptyState title="No meetings yet">Attendance appears here after the first meeting.</EmptyState>;
  if (meeting) {
    const live = isLiveWindow(meeting, now) && !meeting.cancelled_reason;
    const sixMonthsAgo = new Date(now.getTime() - 183 * 86400000).toISOString();
    const [impRes, partRes, attRes, linkRes, liveData, groupRes, rsvpRes, sentRes] = await Promise.all([
      supabase.from('attendance_imports').select('*').eq('meeting_id', meeting.id).maybeSingle(),
      supabase
        .from('zoom_participants')
        .select('id, name, email, minutes, resolution, invited_by, visitor_business, visitor_email, visitor_phone')
        .eq('meeting_id', meeting.id)
        .order('name'),
      supabase
        .from('attendance')
        .select('profile_id, status, substitute, zoom, joined_at, left_at, minutes, left_early, late_override, away')
        .eq('meeting_id', meeting.id),
      supabase.from('meeting_links').select('join_url').eq('meeting_id', meeting.id).maybeSingle(),
      loadLiveAttendance(supabase, meeting.id),
      // When the group meeting really ended (owner, 2026-12-08): pressed on the slides or typed below.
      supabase.from('meeting_group_ends').select('ended_at, ended_by').eq('meeting_id', meeting.id).maybeSingle(),
      // Owner, 2026-12-11: who said in their RSVP they are sending a team member or an outside substitute…
      supabase.from('rsvps').select('profile_id, sending').eq('meeting_id', meeting.id).not('sending', 'is', null),
      // …and how often each member did that in the last six months.
      supabase
        .from('rsvps')
        .select('profile_id, meetings!inner(starts_at, cancelled_reason)')
        .not('sending', 'is', null)
        .gte('meetings.starts_at', sixMonthsAgo)
        .lte('meetings.starts_at', now.toISOString())
        .is('meetings.cancelled_reason', null),
    ]);
    const rsvpSending = new Map((rsvpRes.data ?? []).map((r) => [r.profile_id, r.sending as 'team_member' | 'substitute']));
    const sentCount = new Map<string, number>();
    for (const r of sentRes.data ?? []) sentCount.set(r.profile_id, (sentCount.get(r.profile_id) ?? 0) + 1);
    const groupEnd = groupRes.data;
    const groupEndBy = groupEnd?.ended_by ? members.find((x) => x.id === groupEnd.ended_by) : undefined;
    const imp = impRes.data;
    const parts = partRes.data ?? [];
    const pending = parts.filter((p) => p.resolution === 'pending');
    const zoomVisitors = parts.filter((p) => p.resolution === 'visitor');
    const invitedGuests = parts.filter((p) => p.resolution === 'guest');
    const memberOptions = members.map((x) => ({ id: x.id, name: `${x.first_name} ${x.last_name}` }));
    const att = new Map((attRes.data ?? []).map((a) => [a.profile_id, a]));
    const hasZoomLink = !!parseZoomMeetingId(linkRes.data?.join_url);
    const rows: AttendanceRow[] = members.map((p) => {
      const a = att.get(p.id);
      const flags = attendanceFlags({ ...meeting, group_ended_at: groupEnd?.ended_at }, a, imp?.ended_at);
      const sum = absences.get(p.id);
      return {
        id: p.id,
        name: `${p.first_name} ${p.last_name}`,
        choice: !a ? 'absent' : a.substitute ? 'substitute' : a.status,
        zoom: a?.zoom ? `${timeOf(a.joined_at) ?? '?'}–${timeOf(a.left_at) ?? '?'} · ${a.minutes ?? 0} min` : null,
        late: flags.late,
        autoLate: flags.autoLate,
        lateOverride: a?.late_override === 'yes' || a?.late_override === 'no' ? a.late_override : null,
        leftEarly: flags.leftEarly,
        autoLeftEarly: flags.autoLeftEarly,
        override: a?.left_early ?? null,
        missed: sum?.missed ?? 0,
        atLimit: !!sum?.atLimit,
        away: !!a?.away,
        rsvpSending: rsvpSending.get(p.id) ?? null,
        sentSomeone: sentCount.get(p.id) ?? 0,
      };
    });
    const present = rows.filter((r) => r.choice === 'present' || r.choice === 'substitute').length;

    // Shown while the meeting is on, and afterwards until the Zoom report has been fetched.
    const showLive = !!liveData && (live || (liveData.events > 0 && !(imp?.source === 'zoom' && imp.status === 'done')));

    body = (
      <>
        {showLive ? (
          <LiveAttendance
            key={meeting.id}
            meetingId={meeting.id}
            initial={liveData}
            live={live}
            members={members.map((x) => ({ id: x.id, name: `${x.first_name} ${x.last_name}` }))}
          />
        ) : null}
        <section className="card flex flex-col gap-4 p-5" aria-labelledby="zoom-h">
          <h2 id="zoom-h" className="font-display m-0 text-xl font-extrabold">
            {formatMeetingDate(new Date(meeting.starts_at))}
            {meeting.cancelled_reason ? <span className="text-red text-base"> · Cancelled</span> : null}
          </h2>
          <p className="text-ink-muted m-0">
            {imp?.status === 'done'
              ? `Attendance taken ${imp.source === 'zoom' ? 'from Zoom' : 'by hand'} on ${formatMeetingDate(new Date(imp.imported_at))}. ${present} of ${members.length} members present${imp.source === 'zoom' ? `, ${imp.participants} people in the Zoom report` : ''}.`
              : 'Attendance has not been taken for this meeting yet. It counts toward the absence limit once it is.'}
          </p>
          {imp?.error ? <Notice tone="error">Last Zoom attempt: {imp.error}</Notice> : null}
          {!connected ? (
            <Notice tone="info">
              Zoom isn’t connected yet, so attendance is taken by hand below. Once the group’s Zoom app is set up, the site fetches the participant list
              automatically around noon on meeting days.
            </Notice>
          ) : !hasZoomLink ? (
            <Notice tone="info">This meeting has no Zoom link saved, so the site can’t tell which Zoom meeting to read.</Notice>
          ) : null}
          <FetchZoomButton meetingId={meeting.id} disabled={!connected || !hasZoomLink} again={imp?.source === 'zoom' && imp.status === 'done'} />
        </section>

        {pending.length ? (
          <section className="card flex flex-col gap-2 p-5" aria-labelledby="review-h">
            <h2 id="review-h" className="font-display m-0 text-xl font-extrabold">
              Needs review ({pending.length})
            </h2>
            <p className="text-ink-muted m-0 text-sm">
              People in the Zoom report the site couldn’t match to a member or an invited guest. Link each one to a member, mark them as a visitor (then choose
              who invited them under Visitors), or ignore them.
            </p>
            <ul className="m-0 list-none p-0">
              {pending.map((p) => (
                <ReviewRow key={p.id} item={p} members={memberOptions} />
              ))}
            </ul>
          </section>
        ) : null}

        {zoomVisitors.length || invitedGuests.length ? (
          <section className="card flex flex-col gap-2 p-5" aria-labelledby="visitors-h">
            <h2 id="visitors-h" className="font-display m-0 text-xl font-extrabold">
              Visitors ({zoomVisitors.length + invitedGuests.length})
            </h2>
            {zoomVisitors.length ? (
              <>
                <p className="text-ink-muted m-0 text-sm">
                  These visitors were in the Zoom report but didn’t sign up on the website. Choose the member who invited each one, add their company, email and
                  phone if you know them, and save. The recaps then list them and thank that member, and the Follow Up Email is sent to the email.
                </p>
                <ul className="m-0 list-none p-0">
                  {zoomVisitors.map((v) => (
                    <VisitorInviterRow
                      key={v.id}
                      item={{
                        id: v.id,
                        name: v.name,
                        invitedBy: v.invited_by,
                        business: v.visitor_business,
                        email: v.visitor_email,
                        phone: v.visitor_phone,
                        zoomEmail: v.email,
                      }}
                      members={memberOptions}
                    />
                  ))}
                </ul>
              </>
            ) : null}
            {invitedGuests.length ? (
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {invitedGuests.map((v) => (
                  <li key={v.id} className="bg-line-soft rounded-full px-3 py-1 text-sm">
                    {v.name} · invited guest (marked Visited)
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        <section className="card flex flex-col gap-3 p-5" aria-labelledby="att-h">
          <h2 id="att-h" className="font-display m-0 text-xl font-extrabold">
            Members
          </h2>
          <p className="text-ink-muted m-0 text-sm">
            Change anyone’s attendance and save. “Sent a substitute” counts as present; “Excused” still counts as a missed meeting. Late means joining Zoom
            after 8:30 AM; left early means leaving before the group meeting ended
            {groupEnd
              ? ` (${formatMeetingTime(new Date(groupEnd.ended_at))}, set below)`
              : `: 9:45 AM, or when the meeting really ended if it finished earlier${imp?.ended_at ? ` (Zoom ended at ${formatMeetingTime(new Date(imp.ended_at))})` : ''}`}
            . Zoom isn’t always right, so set <strong>Late</strong> and <strong>Left early</strong> by hand when needed: “Excused – left early” is for an
            emergency the member told us about, and doesn’t stop their 60-second infomercial at the next meeting. Anything you set here stays when Zoom is
            fetched again. <strong>Away</strong> is for a member who stayed on Zoom with their camera and microphone off for a long time: Zoom doesn’t report
            that, so it is set by hand. <strong>Sent someone</strong> counts the meetings in the last six months where their RSVP said they were sending a team
            member or an outside substitute.
          </p>
          <GroupEndForm
            key={meeting.id}
            meetingId={meeting.id}
            value={groupEnd ? isoToPacificLocal(groupEnd.ended_at).slice(11) : ''}
            note={
              groupEnd
                ? `The group meeting ended at ${formatMeetingTime(new Date(groupEnd.ended_at))}${groupEndBy ? ` (set by ${groupEndBy.first_name} ${groupEndBy.last_name})` : ''}. Members who stayed until then aren’t marked Left early, even if Zoom stayed open longer.`
                : null
            }
          />
          <AttendanceTable meetingId={meeting.id} rows={rows} limit={ABSENCE_LIMIT} />
        </section>
      </>
    );
  }

  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-6 pt-8 pb-16">
        <h1 className="font-display m-0 text-[clamp(28px,3.4vw,40px)] font-extrabold">Attendance</h1>
        <AdminNav current="/admin/attendance" />
        <HowThisWorks tab="/admin/attendance" />
        <AttendanceRulesBox />

        {alerts.length ? (
          <section aria-labelledby="alerts-h" className="border-red bg-red-tint flex flex-col gap-2 rounded-2xl border p-5">
            <h2 id="alerts-h" className="font-display text-heading m-0 text-lg font-extrabold">
              At the absence limit
            </h2>
            <p className="m-0 text-sm">Members may miss {ABSENCE_LIMIT} meetings in 6 months (Bylaws). These members have reached that:</p>
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {alerts.map((p) => (
                <li key={p.id} className="bg-surface rounded-full px-3 py-1 text-sm font-semibold">
                  {p.first_name} {p.last_name} · missed {absences.get(p.id)?.missed}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Moved here from the Overview (owner, 2026-11-24). */}
        <CorrectionRequests />

        <form action="/admin/attendance" className="card flex flex-wrap items-end gap-3 p-5" aria-label="Choose a meeting">
          <div className="min-w-0 flex-[1_1_260px]">
            <label className="label" htmlFor="m">
              Meeting
            </label>
            <select id="m" name="m" className="field" defaultValue={meeting?.id}>
              {meetings.map((x) => (
                <option key={x.id} value={x.id}>
                  {formatMeetingDate(new Date(x.starts_at))}
                  {x.cancelled_reason ? ' (cancelled)' : ''}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-outline">
            Show
          </button>
        </form>

        {body}
      </div>
    </div>
  );
}
