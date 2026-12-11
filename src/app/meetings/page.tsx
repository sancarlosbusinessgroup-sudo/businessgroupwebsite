import Link from 'next/link';
import type { Metadata } from 'next';
import { DateBadge, EmptyState, Notice, Pill, StatTile } from '@/components/ui';
import { speakerFor } from '@/components/meetings';
import { requireMember } from '@/lib/auth';
import { attendanceHistory } from '@/lib/attendance';
import { absencesFor, memberSince } from '@/lib/data/attendance';
import { ABSENCE_LIMIT, attendanceFlags } from '@/lib/zoom';
import { getUpcomingMeetings } from '@/lib/data/public';
import { formatDayMonth, formatMeetingDate, formatMeetingTime, formatShortDate, inCheckInWindow, nowMs } from '@/lib/dates';
import { attendancePct } from '@/lib/stats';
import { createClient } from '@/lib/supabase/server';
import { joinMeeting, releaseSpeakerSlot } from '../actions/member';
import { ClaimSlotForm } from './ClaimSlotForm';
import { SpeakerTopicForm } from './SpeakerTopicForm';
import { PresenterMaterials, type MyMaterial } from './PresenterMaterials';
import { UploadPresentationDialog } from './UploadPresentationDialog';
import { getPresentationMaterials } from '@/lib/data/presentation-materials';
import { slotDescriptions, slotShort, slotTitles } from '@/lib/content';
import { CorrectionForm } from './CorrectionForm';
import { RsvpSelect } from './RsvpSelect';
import { rsvpValue } from '@/lib/rsvp';
import { ScrollArea } from '@/components/ScrollArea';

export const metadata: Metadata = { title: 'Meetings & attendance' };

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const viewer = await requireMember('/meetings');
  const me = viewer.profile;
  const supabase = await createClient();
  const since = new Date(Math.max(Date.parse(me.approved_at ?? me.created_at), nowMs() - 365 * 86400000)).toISOString();

  const [upcoming, rsvpRes, pastRes, attRes, spokeRes, endsRes, groupEndsRes, lastHeldRes] = await Promise.all([
    getUpcomingMeetings(80),
    supabase.from('rsvps').select('meeting_id, attending, sending').eq('profile_id', me.id),
    supabase
      .from('meetings')
      .select('id, starts_at, ends_at, cancelled_reason')
      .eq('category', 'Networking')
      // A cancelled meeting was never held: not "Absent" in the history (owner, 2026-12-03).
      .is('cancelled_reason', null)
      .lt('ends_at', new Date().toISOString())
      .gte('starts_at', since)
      .order('starts_at', { ascending: false }),
    supabase
      .from('attendance')
      .select('meeting_id, status, checked_in_at, method, zoom, substitute, joined_at, left_at, minutes, left_early, late_override')
      .eq('profile_id', me.id),
    supabase
      .from('meeting_speakers')
      .select('slot, meetings!inner(starts_at)')
      .eq('profile_id', me.id)
      .lt('meetings.starts_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1),
    // When each meeting really ended (leaving early is measured against it, owner 2026-11-24).
    supabase.from('attendance_imports').select('meeting_id, ended_at').gte('imported_at', since),
    // When the group meeting really ended, if someone pressed "Group meeting ended" (owner, 2026-12-08).
    supabase.from('meeting_group_ends').select('meeting_id, ended_at').gte('ended_at', since),
    // The last meeting that was held, for "Last meeting's slides" (owner, 2026-12-07).
    supabase
      .from('meetings')
      .select('slug, starts_at')
      .eq('category', 'Networking')
      .is('cancelled_reason', null)
      .eq('hidden', false)
      .lt('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (pastRes.error || attRes.error || rsvpRes.error) throw new Error('Could not load your meetings');

  const rsvp = new Map((rsvpRes.data ?? []).map((r) => [r.meeting_id, rsvpValue(r)]));
  const history = attendanceHistory(pastRes.data ?? [], attRes.data ?? []);
  const yearStart = `${new Date().getFullYear()}-01-01`;
  const thisYear = history.items.filter((i) => i.meeting.starts_at >= yearStart && i.status === 'present').length;
  const lastSpoke = spokeRes.data?.[0];
  const detail = new Map((attRes.data ?? []).map((a) => [a.meeting_id, a]));
  const endedAt = new Map((endsRes.data ?? []).map((r) => [r.meeting_id, r.ended_at]));
  const groupEnded = new Map((groupEndsRes.data ?? []).map((r) => [r.meeting_id, r.ended_at]));
  const lastHeld = lastHeldRes.data;
  const missed = (await absencesFor(supabase, [{ id: me.id, since: memberSince(me) }])).get(me.id);
  const now = new Date();

  // Slides the member added (or an admin added) for presentations they hold (owner, 2026-11-07).
  const afterOf = { education: 'five_minute', presentation: 'ten_minute' } as const;
  const presenting = upcoming
    .filter((m) => (['education', 'presentation'] as const).some((slot) => speakerFor(m, slot)?.profile_id === me.id))
    .map((m) => m.id);
  const [myMediaRes, myLinksRes] = presenting.length
    ? await Promise.all([
        supabase
          .from('meeting_slide_media')
          .select('id, meeting_id, kind, title, after_slide, page_count, created_by, created_at')
          .in('meeting_id', presenting)
          .in('after_slide', ['five_minute', 'ten_minute'])
          .order('created_at'),
        supabase
          .from('meeting_slide_links')
          .select('id, meeting_id, title, url, after_slide, created_by, created_at')
          .in('meeting_id', presenting)
          .in('after_slide', ['five_minute', 'ten_minute'])
          .order('created_at'),
      ])
    : [{ data: [] }, { data: [] }];
  const myMaterials = [
    ...(myMediaRes.data ?? []).map((x) => ({ ...x, url: null as string | null })),
    ...(myLinksRes.data ?? []).map((x) => ({ ...x, kind: 'link' as const, page_count: null })),
  ].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const materialsFor = (meetingId: string, slot: 'education' | 'presentation'): MyMaterial[] =>
    myMaterials
      .filter((x) => x.meeting_id === meetingId && x.after_slide === afterOf[slot])
      .map((x) => ({ id: x.id, kind: x.kind, title: x.title, afterSlide: x.after_slide, pageCount: x.page_count, url: x.url, mine: x.created_by === me.id }));

  // Admins can upload for any presenter from the "Upload presentation" pop-up (owner, 2026-11-24).
  const isAdmin = me.role === 'admin';
  const withPresenters = isAdmin
    ? upcoming
        .filter((m) => !m.cancelled_reason && m.category === 'Networking' && (['education', 'presentation'] as const).some((slot) => speakerFor(m, slot)))
        .map((m) => m.id)
    : [];
  const allMaterials = await getPresentationMaterials(supabase, withPresenters);
  const adminMaterialsFor = (meetingId: string, slot: 'education' | 'presentation') =>
    allMaterials.filter((x) => x.meetingId === meetingId && x.afterSlide === afterOf[slot]);

  /** One upcoming meeting with its RSVP, Zoom and presentation-slot controls. */
  const row = (m: (typeof upcoming)[number]) => {
    const start = new Date(m.starts_at);
    const d = formatDayMonth(start);
    const live = inCheckInWindow(start, new Date(m.ends_at), now);
    const edu = speakerFor(m, 'education');
    const main = speakerFor(m, 'presentation');
    const cancelled = m.cancelled_reason;
    return (
      <li key={m.id} className="border-line flex flex-wrap items-center gap-4 rounded-[14px] border p-4">
        <DateBadge day={d.day} month={d.month} />
        <div className="min-w-0 flex-[1_1_260px]">
          <h3 className={`font-display m-0 text-base font-bold ${cancelled ? 'line-through' : ''}`}>{m.title}</h3>
          {cancelled ? <p className="text-red m-0 text-sm font-semibold">Cancelled: {cancelled}</p> : null}
          <p className="text-ink-muted m-0 text-sm">
            {formatMeetingDate(start)} · {formatMeetingTime(start)} PT · {m.location}
          </p>
          {m.category === 'Networking' && !cancelled ? (
            <ul className="text-ink-soft m-0 mt-1 list-none p-0 text-sm">
              {[
                { k: '5-minute', slot: 'education' as const, s: edu },
                { k: '10-minute', slot: 'presentation' as const, s: main },
              ].map(({ k, slot, s }) => {
                // "Upload presentation" pop-up beside the presenter (owner, 2026-11-24): their own slot, or any slot for admins.
                const mine = !!s && s.profile_id === me.id;
                const upcomingSlot = start.getTime() > now.getTime();
                const when = formatMeetingDate(start);
                return (
                  <li key={k}>
                    {k}: {s ? s.display_name : 'open'}
                    {s?.topic ? <em> · “{s.topic}”</em> : null}
                    {s && upcomingSlot && (mine || isAdmin) ? (
                      <>
                        {' · '}
                        {mine ? (
                          <UploadPresentationDialog
                            mode="presenter"
                            meetingId={m.id}
                            slot={slot}
                            when={when}
                            presenter={s.display_name}
                            userId={me.id}
                            items={materialsFor(m.id, slot)}
                          />
                        ) : (
                          <UploadPresentationDialog
                            mode="admin"
                            meetingId={m.id}
                            slot={slot}
                            when={when}
                            presenter={s.display_name}
                            items={adminMaterialsFor(m.id, slot)}
                          />
                        )}
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        <div className={`flex flex-wrap items-center gap-2 ${cancelled ? 'hidden' : ''}`}>
          <RsvpSelect meetingId={m.id} meetingLabel={`${m.title}, ${formatMeetingDate(start)}`} value={rsvp.get(m.id) ?? ''} />
          {m.category === 'Networking'
            ? (['education', 'presentation'] as const).map((slot) => {
                const s = speakerFor(m, slot);
                if (s?.profile_id === me.id)
                  return (
                    <form key={slot} action={releaseSpeakerSlot}>
                      <input type="hidden" name="meetingId" value={m.id} />
                      <input type="hidden" name="slot" value={slot} />
                      <button type="submit" className="btn btn-outline btn-sm">
                        Release my {slotShort[slot]} slot
                      </button>
                    </form>
                  );
                return null;
              })
            : null}
          {m.is_online ? (
            <form action={joinMeeting}>
              <input type="hidden" name="meetingId" value={m.id} />
              <button type="submit" className={`btn btn-sm ${live ? 'btn-primary' : 'btn-outline'}`}>
                {live ? 'Join now & check in' : 'Open Zoom link'}
              </button>
            </form>
          ) : null}
        </div>
        {m.category === 'Networking' && !cancelled && start.getTime() > now.getTime()
          ? (['education', 'presentation'] as const)
              .filter((slot) => !speakerFor(m, slot))
              .map((slot) => <ClaimSlotForm key={slot} meetingId={m.id} slot={slot} when={formatMeetingDate(start)} />)
          : null}
        {m.category === 'Networking' && !cancelled && start.getTime() > now.getTime()
          ? (['education', 'presentation'] as const)
              .map((slot) => ({ slot, s: speakerFor(m, slot) }))
              .filter(({ s }) => s?.profile_id === me.id)
              .flatMap(({ slot, s }) => [
                <SpeakerTopicForm
                  key={`topic-${slot}`}
                  meetingId={m.id}
                  slot={slot}
                  when={formatMeetingDate(start)}
                  topic={s?.topic ?? null}
                  description={s?.topic_description ?? null}
                />,
                <PresenterMaterials
                  key={`slides-${slot}`}
                  meetingId={m.id}
                  slot={slot}
                  userId={me.id}
                  when={formatMeetingDate(start)}
                  items={materialsFor(m.id, slot)}
                />,
              ])
          : null}
      </li>
    );
  };

  // The next six meetings are open; the rest of the year is grouped by month under "Show the full year"
  // (owner, 2026-10-28: show a year ahead, every meeting with its slots).
  const yearAhead = new Date(now.getTime() + 366 * 86400000).toISOString();
  const withinYear = upcoming.filter((m) => m.starts_at < yearAhead);
  const soon = withinYear.slice(0, 6);
  const later = withinYear.slice(6);
  const monthLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'long', year: 'numeric' });
  const months: [string, typeof later][] = [];
  for (const m of later) {
    const label = monthLabel.format(new Date(m.starts_at));
    const last = months[months.length - 1];
    if (last && last[0] === label) last[1].push(m);
    else months.push([label, [m]]);
  }

  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-6 pt-8 pb-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display m-0 text-[clamp(28px,3.4vw,40px)] font-extrabold">Meetings &amp; attendance</h1>
            <p className="text-ink-muted m-0 mt-1">
              RSVP, join on Zoom, and see your attendance record. Joining from this page during a meeting checks you in.
            </p>
          </div>
          <a className="btn btn-outline btn-sm" href="/calendar.ics">
            Subscribe (Google / Outlook / iCal)
          </a>
        </div>

        {sp.error === 'join' ? <Notice tone="error">We couldn&apos;t open that meeting link. Please try again or contact an admin.</Notice> : null}

        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
          <StatTile
            label="Attendance · 12 months"
            value={attendancePct(history.present, history.held)}
            sub={`${history.present} of ${history.held} meetings`}
          />
          <StatTile label="Current streak" value={String(history.streak)} sub="meetings in a row" />
          <StatTile
            label="Missed · 6 months"
            value={`${missed?.missed ?? 0} of ${ABSENCE_LIMIT}`}
            sub={missed?.atLimit ? 'You have reached the limit' : 'allowed by the Bylaws'}
          />
          <StatTile label="Attended this year" value={String(thisYear)} sub="Monday meetings" />
          <StatTile
            label="Last spoke"
            value={lastSpoke ? formatShortDate(new Date((lastSpoke.meetings as { starts_at: string }).starts_at)).replace(/, \d{4}$/, '') : '—'}
            sub={lastSpoke ? `${slotShort[lastSpoke.slot]} presentation` : 'Claim a slot below'}
          />
        </div>

        {/* Meeting slides button with a short description (owner, 2026-12-07). */}
        <section className="card flex flex-wrap items-center justify-between gap-4 p-[22px]" aria-labelledby="slides-h">
          <div className="min-w-0 flex-[1_1_320px]">
            <h2 id="slides-h" className="font-display m-0 text-[22px] font-extrabold">
              Meeting slides
            </h2>
            <p className="text-ink-muted m-0 mt-1 text-[15px]">
              Want to review the meeting slides? Open the deck to see the agenda, who is presenting and their materials, and the latest stats and leaderboards,
              or look back at the slides from the last meeting. Move between slides with the arrow keys or the Previous and Next buttons.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link className="btn btn-primary btn-sm" href="/present/next">
              View the meeting slides
            </Link>
            {lastHeld ? (
              <Link className="btn btn-outline btn-sm" href={`/present/${lastHeld.slug}`}>
                Last meeting&apos;s slides ({formatShortDate(new Date(lastHeld.starts_at)).replace(/, \d{4}$/, '')})
              </Link>
            ) : null}
          </div>
        </section>

        <section className="card flex flex-col gap-3.5 p-[22px]" aria-labelledby="up-h">
          <h2 id="up-h" className="font-display m-0 text-[22px] font-extrabold">
            Upcoming meetings
          </h2>
          <dl className="text-ink-soft m-0 grid gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
            {(['education', 'presentation'] as const).map((slot) => (
              <div key={slot}>
                <dt className="text-teal-text inline font-bold">{slotTitles[slot]}: </dt>
                <dd className="m-0 inline">{slotDescriptions[slot]}</dd>
              </div>
            ))}
          </dl>
          {upcoming.length === 0 ? (
            <EmptyState title="No upcoming meetings scheduled" />
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3.5 p-0">{soon.map(row)}</ul>
          )}
          {later.length > 0 ? (
            <details className="group">
              <summary className="text-teal-text cursor-pointer text-[15px] font-bold">
                Show the full year ({later.length} more meeting{later.length === 1 ? '' : 's'})
              </summary>
              <div className="mt-3 flex flex-col gap-5">
                {months.map(([label, items]) => (
                  <div key={label} className="flex flex-col gap-3">
                    <h3 className="font-display text-ink-muted m-0 text-sm font-bold tracking-wide uppercase">{label}</h3>
                    <ul className="m-0 flex list-none flex-col gap-3.5 p-0">{items.map(row)}</ul>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </section>

        <section className="card flex flex-col gap-3.5 p-[22px]" aria-labelledby="hist-h">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="hist-h" className="font-display m-0 text-[22px] font-extrabold">
              My attendance history
            </h2>
            <span className="text-ink-muted text-sm">Taken from the Zoom attendance report, or when you join from this site</span>
          </div>
          {history.items.length === 0 ? (
            <EmptyState title="No past meetings yet">Your history starts with your first meeting as a member.</EmptyState>
          ) : (
            <ScrollArea label="My attendance table">
              <table className="data-table">
                <caption className="sr-only">Attendance at past meetings</caption>
                <thead>
                  <tr>
                    <th scope="col">Meeting</th>
                    <th scope="col">On Zoom</th>
                    <th scope="col">How</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {history.items.slice(0, 12).map((i) => {
                    const a = detail.get(i.meeting.id);
                    const flags = attendanceFlags({ ...i.meeting, group_ended_at: groupEnded.get(i.meeting.id) }, a, endedAt.get(i.meeting.id));
                    const sub = !!a?.substitute;
                    return (
                      <tr key={i.meeting.id}>
                        <td>{formatMeetingDate(new Date(i.meeting.starts_at))}</td>
                        <td>
                          {a?.zoom && a.joined_at
                            ? `${formatMeetingTime(new Date(a.joined_at))}–${a.left_at ? formatMeetingTime(new Date(a.left_at)) : '?'} · ${a.minutes ?? 0} min`
                            : i.checkedInAt
                              ? formatMeetingTime(new Date(i.checkedInAt))
                              : '—'}
                          {flags.late ? (
                            <span className="ml-2">
                              <Pill tone="amber">Late</Pill>
                            </span>
                          ) : null}
                          {flags.leftEarly === 'yes' ? (
                            <span className="ml-2">
                              <Pill tone="amber">Left early</Pill>
                            </span>
                          ) : flags.leftEarly === 'excused' ? (
                            <span className="ml-2">
                              <Pill tone="teal">Left early · excused</Pill>
                            </span>
                          ) : null}
                        </td>
                        <td>{a?.zoom ? 'Zoom report' : i.method === 'self' ? 'Joined from site' : i.method === 'admin' ? 'Marked by admin' : '—'}</td>
                        <td>
                          <Pill tone={sub ? 'teal' : i.status === 'present' ? 'green' : i.status === 'excused' ? 'amber' : 'red'}>
                            {sub ? 'Sent a substitute' : i.status === 'present' ? 'Present' : i.status === 'excused' ? 'Excused' : 'Absent'}
                          </Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollArea>
          )}
          <CorrectionForm meetings={history.items.slice(0, 12).map((i) => ({ id: i.meeting.id, label: formatMeetingDate(new Date(i.meeting.starts_at)) }))} />
        </section>
      </div>
    </div>
  );
}
