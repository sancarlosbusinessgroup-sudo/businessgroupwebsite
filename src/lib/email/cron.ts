// The daily scheduled job (Vercel Cron → /api/cron/daily, about 7 AM Pacific).
// Every email it sends is de-duplicated in email_log, so running it twice in a day is harmless.
import 'server-only';

import { randomBytes } from 'node:crypto';
import { formatMeetingDate, formatMeetingTime, formatMoney, formatShortDate, localDateKey } from '../dates';
import { createAdminClient } from '../supabase/admin';
import { applicationRemindersDue, applicationWait, isGuestStage, type GuestStage } from '../guest-pipeline';
import { roleParts } from '../leadership';
import { onGuestStep } from './events';
import { deliver, loadAdmins, loadOptOuts, loadRecipients, siteUrl } from './notify';
import { managementRecapFor } from './management-recap';
import { recapForMeeting, recapOptions, recapShared } from './recap';
import { guestKey, zoomKey } from '../recap-options';
import * as T from './templates';

const DAY = 86_400_000;

export type DailyReport = {
  meetingReminders: number;
  presentationReminders: number;
  visitorFollowups: number;
  guestSurveys: number;
  memberFollowups: number;
  onboardingReminders: number;
  digests: number;
  meetingRecaps: number;
  managementRecaps: number;
  applicationReminders: number;
  applicationDeadlines: number;
  welcomeReminders: number;
};

function pacificWeekday(now: Date): number {
  const wd = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' }).format(now);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd);
}

export async function runDaily(now: Date = new Date()): Promise<DailyReport> {
  const report: DailyReport = {
    meetingReminders: 0,
    presentationReminders: 0,
    visitorFollowups: 0,
    guestSurveys: 0,
    memberFollowups: 0,
    onboardingReminders: 0,
    digests: 0,
    meetingRecaps: 0,
    managementRecaps: 0,
    applicationReminders: 0,
    applicationDeadlines: 0,
    welcomeReminders: 0,
  };
  const db = createAdminClient();
  if (!db) return report;
  const url = siteUrl();
  const today = localDateKey(now);
  const count = (s: string) => {
    if (s === 'sent') return 1;
    return 0;
  };

  // 1. Meeting-day reminder (regular meetings that are not cancelled).
  const { data: meetings } = await db
    .from('meetings')
    .select('id, title, starts_at, cancelled_reason, meeting_speakers(slot, display_name)')
    .eq('category', 'Networking')
    .is('cancelled_reason', null)
    .eq('hidden', false)
    .gte('starts_at', new Date(now.getTime() - DAY).toISOString())
    .lt('starts_at', new Date(now.getTime() + 2 * DAY).toISOString());
  const todays = (meetings ?? []).filter((m) => localDateKey(new Date(m.starts_at)) === today);
  if (todays.length) {
    const { data: members } = await db.from('profiles').select('id').eq('status', 'approved');
    const ids = (members ?? []).map((m) => m.id);
    const people = await loadRecipients(ids);
    const off = await loadOptOuts(ids, 'meeting_reminders');
    for (const m of todays) {
      const { data: link } = await db.from('meeting_links').select('join_url').eq('meeting_id', m.id).maybeSingle();
      const start = new Date(m.starts_at);
      const speakers = (m.meeting_speakers ?? []) as { slot: string; display_name: string }[];
      for (const r of people.values()) {
        if (off.has(r.id)) continue;
        const s = await deliver({
          kind: 'meeting_reminder',
          dedupeKey: m.id,
          to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
          email: T.meetingReminderEmail({
            siteUrl: url,
            firstName: r.firstName,
            when: `${formatMeetingDate(start)} at ${formatMeetingTime(start)} PT`,
            title: m.title,
            joinUrl: link?.join_url ?? null,
            five: speakers.find((x) => x.slot === 'education')?.display_name ?? null,
            ten: speakers.find((x) => x.slot === 'presentation')?.display_name ?? null,
          }),
        });
        report.meetingReminders += count(s);
      }
    }
  }

  // 1b. Presenter reminder, PRESENTER_REMINDER_DAYS (7, owner 2026-11-23; was 5) before each regular meeting: to the
  // member booked in the 5-minute and 10-minute slots, once per meeting and slot. The job runs once a day, so a 24-hour
  // window centred on "7 days from now" catches each meeting exactly once.
  const { data: presenterMeetings } = await db
    .from('meetings')
    .select('id, title, starts_at, meeting_speakers(slot, profile_id, topic)')
    .eq('category', 'Networking')
    .is('cancelled_reason', null)
    .eq('hidden', false)
    .gte('starts_at', new Date(now.getTime() + (T.PRESENTER_REMINDER_DAYS - 0.5) * DAY).toISOString())
    .lt('starts_at', new Date(now.getTime() + (T.PRESENTER_REMINDER_DAYS + 0.5) * DAY).toISOString());
  const presenters = (presenterMeetings ?? []).flatMap((m) =>
    ((m.meeting_speakers ?? []) as { slot: string; profile_id: string | null; topic: string | null }[])
      .filter(
        (s): s is { slot: 'education' | 'presentation'; profile_id: string; topic: string | null } =>
          !!s.profile_id && (s.slot === 'education' || s.slot === 'presentation'),
      )
      .map((s) => ({ meeting: m, slot: s.slot, profileId: s.profile_id, topic: s.topic })),
  );
  if (presenters.length) {
    const people = await loadRecipients([...new Set(presenters.map((p) => p.profileId))]);
    for (const p of presenters) {
      const r = people.get(p.profileId);
      if (!r || r.status !== 'approved') continue;
      const start = new Date(p.meeting.starts_at);
      const s = await deliver({
        kind: 'presentation_reminder',
        dedupeKey: `${p.meeting.id}:${p.slot}`,
        to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
        email: T.presentationReminderEmail({
          siteUrl: url,
          firstName: r.firstName,
          slot: p.slot,
          when: `${formatMeetingDate(start)} at ${formatMeetingTime(start)} PT`,
          title: p.meeting.title,
          topic: p.topic,
        }),
      });
      report.presentationReminders += count(s);
    }
  }

  // 2. Visitor follow-ups: guests marked "visited" for a meeting in the past week (or, with no meeting, requested in the past 2 weeks).
  const { data: recentMeetings } = await db
    .from('meetings')
    .select('id')
    .gte('starts_at', new Date(now.getTime() - 7 * DAY).toISOString())
    .lt('starts_at', new Date(now.getTime() - 2 * 3_600_000).toISOString());
  const recentIds = new Set((recentMeetings ?? []).map((m) => m.id));
  const guestFields = 'id, first_name, last_name, email, referrer_id, meeting_id, created_at';
  const [atMeeting, noMeeting] = await Promise.all([
    recentIds.size
      ? db
          .from('guest_requests')
          .select(guestFields)
          .eq('status', 'visited')
          .in('meeting_id', [...recentIds])
      : Promise.resolve({
          data: [] as {
            id: string;
            first_name: string;
            last_name: string;
            email: string;
            referrer_id: string | null;
            meeting_id: string | null;
            created_at: string;
          }[],
        }),
    db
      .from('guest_requests')
      .select(guestFields)
      .eq('status', 'visited')
      .is('meeting_id', null)
      .gte('created_at', new Date(now.getTime() - 14 * DAY).toISOString()),
  ]);
  const followGuests = [...(atMeeting.data ?? []), ...(noMeeting.data ?? [])];
  const byReferrer = new Map<string, string[]>();
  for (const g of followGuests) {
    const s = await deliver({
      kind: 'visitor_followup',
      dedupeKey: g.id,
      to: { email: g.email, name: `${g.first_name} ${g.last_name}` },
      email: T.visitorFollowupEmail({ siteUrl: url, firstName: g.first_name }),
    });
    report.visitorFollowups += count(s);
    report.guestSurveys += count(await sendGuestSurvey(g, url));
    if (s === 'sent' && g.referrer_id) byReferrer.set(g.referrer_id, [...(byReferrer.get(g.referrer_id) ?? []), `${g.first_name} ${g.last_name}`]);
  }
  if (byReferrer.size) {
    const ids = [...byReferrer.keys()];
    const people = await loadRecipients(ids);
    const off = await loadOptOuts(ids, 'visitors');
    for (const [id, guests] of byReferrer) {
      const r = people.get(id);
      if (!r || off.has(id) || r.status !== 'approved') continue;
      const s = await deliver({
        kind: 'member_followup',
        dedupeKey: `${today}`,
        to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
        email: T.memberFollowupEmail({ siteUrl: url, toFirstName: r.firstName, guests }),
      });
      report.memberFollowups += count(s);
    }
  }

  // 3. Onboarding reminder, 3 days after approval, once.
  const { data: waiting } = await db
    .from('member_onboarding')
    .select('profile_id')
    .is('completed_at', null)
    .is('reminded_at', null)
    .lte('invited_at', new Date(now.getTime() - 3 * DAY).toISOString());
  if (waiting?.length) {
    const people = await loadRecipients(waiting.map((w) => w.profile_id));
    for (const r of people.values()) {
      if (r.status !== 'approved') continue;
      const s = await deliver({
        kind: 'onboarding_reminder',
        dedupeKey: r.id,
        to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
        email: T.onboardingReminderEmail({ siteUrl: url, firstName: r.firstName }),
      });
      if (s !== 'failed') await db.from('member_onboarding').update({ reminded_at: now.toISOString() }).eq('profile_id', r.id);
      report.onboardingReminders += count(s);
    }
  }

  // 4. Weekly admin digest, Monday mornings: the 7 days before.
  if (pacificWeekday(now) === 1) {
    const from = new Date(now.getTime() - 7 * DAY);
    const fromIso = from.toISOString();
    const nowIso = now.toISOString();
    const head = { count: 'exact' as const, head: true };
    const [pending, guests, referrals, ones, closed, nextRes] = await Promise.all([
      db.from('profiles').select('id', head).eq('status', 'pending'),
      db.from('guest_requests').select('id', head).gte('created_at', fromIso).lt('created_at', nowIso),
      db.from('referrals').select('id', head).gte('created_at', fromIso).lt('created_at', nowIso),
      db.from('one_on_ones').select('id', head).gte('confirmed_at', fromIso).lt('confirmed_at', nowIso),
      db.from('referrals').select('amount').eq('status', 'closed_deal').gte('closed_at', fromIso).lt('closed_at', nowIso),
      db
        .from('meetings')
        .select('starts_at, meeting_speakers(slot)')
        .eq('category', 'Networking')
        .is('cancelled_reason', null)
        .eq('hidden', false)
        .gt('starts_at', nowIso)
        .order('starts_at')
        .limit(1)
        .maybeSingle(),
    ]);
    const closedRows = closed.data ?? [];
    const closedAmount = closedRows.reduce((a, r) => a + Number(r.amount ?? 0), 0);
    const next = nextRes.data;
    const taken = new Set(((next?.meeting_speakers ?? []) as { slot: string }[]).map((s) => s.slot));
    const open = [!taken.has('education') ? '5-minute' : null, !taken.has('presentation') ? '10-minute' : null].filter(Boolean).join(', ');
    const week = `${formatShortDate(from)} – ${formatShortDate(new Date(now.getTime() - DAY))}`;
    const admins = await loadAdmins();
    const off = await loadOptOuts(
      admins.map((a) => a.id),
      'digest',
    );
    for (const a of admins) {
      if (off.has(a.id)) continue;
      const s = await deliver({
        kind: 'admin_digest',
        dedupeKey: today,
        to: { email: a.email, name: `${a.firstName} ${a.lastName}`, profileId: a.id },
        email: T.adminDigestEmail({
          siteUrl: url,
          firstName: a.firstName,
          week,
          pending: pending.count ?? 0,
          guests: guests.count ?? 0,
          referrals: referrals.count ?? 0,
          oneOnOnes: ones.count ?? 0,
          closedDeals: closedRows.length,
          closedAmount: formatMoney(closedAmount),
          nextMeeting: next ? `${formatMeetingDate(new Date(next.starts_at))} at ${formatMeetingTime(new Date(next.starts_at))}` : null,
          openSlots: next ? open || 'None, both are booked' : null,
        }),
      });
      report.digests += count(s);
    }
  }

  // 5. The Follow Up Email is no longer sent automatically (owner, 2026-11-10): admins press Send on Admin → Follow Up Email.
  // 6. Management recap, sent by now even if attendance was never taken (with a note to take it).
  report.managementRecaps = await runManagementRecaps(now);

  // 7. Application forms (owner, 2026-12-05): a reminder every Monday until the form comes back or its 30 days are
  //    over, and one note to the Membership Committee when the 30 days end without the form.
  const forms = await runApplicationReminders(now);
  report.applicationReminders = forms.reminders;
  report.applicationDeadlines = forms.deadlines;

  // 8. New members to welcome (owner, 2026-12-08): the day before a meeting with members approved since the previous
  //    one (the meeting's welcome slide shows them), the Team Leader gets a reminder to welcome them personally.
  report.welcomeReminders = await runWelcomeReminders(now);

  return report;
}

/** The Team Leader's "welcome the new members tomorrow" reminder. Once per meeting. */
export async function runWelcomeReminders(now: Date = new Date()): Promise<number> {
  const db = createAdminClient();
  if (!db) return 0;
  const tomorrow = localDateKey(new Date(now.getTime() + DAY));
  const { data: soon } = await db
    .from('meetings')
    .select('id, slug, starts_at')
    .eq('category', 'Networking')
    .is('cancelled_reason', null)
    .eq('hidden', false)
    .gte('starts_at', new Date(now.getTime()).toISOString())
    .lt('starts_at', new Date(now.getTime() + 2 * DAY).toISOString())
    .order('starts_at');
  const meetings = (soon ?? []).filter((m) => localDateKey(new Date(m.starts_at)) === tomorrow);
  if (!meetings.length) return 0;
  const { data: leaders } = await db.from('leadership').select('role, profile_id').not('profile_id', 'is', null);
  const leaderIds = [
    ...new Set((leaders ?? []).filter((l) => roleParts(l.role ?? '').some((r) => /^team leader$/i.test(r))).map((l) => l.profile_id as string)),
  ];
  if (!leaderIds.length) return 0;
  const people = await loadRecipients(leaderIds);
  let sent = 0;
  for (const m of meetings) {
    // Same window as the meeting's welcome slide: approved since the previous meeting started.
    const { data: prev } = await db
      .from('meetings')
      .select('starts_at')
      .eq('category', 'Networking')
      .lt('starts_at', m.starts_at)
      .order('starts_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const from = prev?.starts_at ?? new Date(Date.parse(m.starts_at) - 14 * DAY).toISOString();
    const { data: fresh } = await db
      .from('profiles')
      .select('first_name, last_name, business_name, categories(name)')
      .eq('status', 'approved')
      .eq('is_past_member', false)
      .gte('approved_at', from)
      .lte('approved_at', m.starts_at)
      .order('first_name');
    if (!fresh?.length) continue;
    const members = fresh.map((p) => {
      const cat = (Array.isArray(p.categories) ? p.categories[0] : p.categories) as { name: string } | null;
      return { name: `${p.first_name} ${p.last_name}`, business: p.business_name, category: cat?.name ?? null };
    });
    const start = new Date(m.starts_at);
    for (const r of people.values()) {
      if (r.status !== 'approved') continue;
      const s = await deliver({
        kind: 'welcome_new_members_reminder',
        dedupeKey: m.id,
        to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
        email: T.welcomeNewMembersReminderEmail({
          siteUrl: siteUrl(),
          firstName: r.firstName,
          when: `${formatMeetingDate(start)} at ${formatMeetingTime(start)} PT`,
          members,
          slidesHref: `${siteUrl()}/present/${m.slug}`,
        }),
      });
      if (s === 'sent') sent++;
    }
  }
  return sent;
}

const DEADLINE_NOTE = 'Application form deadline passed (30 days); the Membership Committee was emailed';

/** Monday application-form reminders and the committee's "30 days are over" note. Safe to run twice a day. */
export async function runApplicationReminders(now: Date = new Date()): Promise<{ reminders: number; deadlines: number }> {
  const out = { reminders: 0, deadlines: 0 };
  const db = createAdminClient();
  if (!db) return out;
  const { data: guests } = await db
    .from('guest_requests')
    .select('id, first_name, last_name, email, status, pipeline_stage, declined_at')
    .eq('status', 'visited')
    .eq('pipeline_stage', 'send_application')
    .is('declined_at', null)
    .limit(500);
  if (!guests?.length) return out;
  // The latest application form email each one was sent (sending it again starts the 30 days again).
  const { data: invites } = await db
    .from('email_log')
    .select('dedupe_key, created_at')
    .eq('kind', 'apply_invite')
    .eq('status', 'sent')
    .order('created_at')
    .limit(2000);
  const lastSent = new Map<string, string>();
  for (const r of invites ?? []) lastSent.set(r.dedupe_key.split(':')[0]!, r.created_at);
  const rows = guests.map((g) => ({
    ...g,
    stage: (isGuestStage(g.pipeline_stage) ? g.pipeline_stage : 'review') as GuestStage,
    declined: !!g.declined_at,
  }));
  const url = siteUrl();
  const today = localDateKey(now);

  for (const g of applicationRemindersDue(rows, lastSent, now)) {
    const s = await deliver({
      kind: 'apply_reminder',
      dedupeKey: `${g.id}:${today}`,
      to: { email: g.email, name: `${g.first_name} ${g.last_name}` },
      email: T.applyReminderEmail({ siteUrl: url, firstName: g.first_name, link: `${url}/join?invite=${g.id}`, due: formatShortDate(g.due) }),
    });
    if (s === 'sent') out.reminders++;
  }

  for (const g of rows) {
    const sentAt = lastSent.get(g.id) ?? null;
    const w = applicationWait(g, sentAt, now);
    if (!w?.overdue || !sentAt) continue;
    // Once per form sent: a line in the guest's history (naming that email's day) marks that the committee was told.
    const note = `${DEADLINE_NOTE} (form emailed ${formatShortDate(new Date(sentAt))})`;
    const { data: told } = await db.from('guest_events').select('id').eq('guest_id', g.id).eq('kind', 'note').eq('detail', note).limit(1);
    if (told?.length) continue;
    const { error } = await db.from('guest_events').insert({ guest_id: g.id, actor_id: null, kind: 'note', detail: note });
    if (error) continue;
    await onGuestStep(
      g.id,
      `The 30 days to send back the application form ended on ${formatShortDate(w.due)}, and it has not come back. Call them, send the form again (that starts a new 30 days), or reject.`,
    );
    out.deadlines++;
  }
  return out;
}

export type RecapSendResult = { members: number; visitors: number; extra: number; already: number; failed: number };

/**
 * The Follow Up Email, sent only when an admin presses Send on Admin → Follow Up Email (owner, 2026-11-10: no automatic
 * send, so it is always checked first). Goes to every approved member (except those who turned the recap off), to the
 * meeting's visitors who left an email, and to any extra addresses the admin typed. Once per address per meeting
 * (email_log), so pressing Send again only reaches addresses that haven't had it yet.
 */
export async function sendMemberRecap(meetingId: string, extraEmails: string[] = [], now: Date = new Date()): Promise<RecapSendResult | null> {
  const db = createAdminClient();
  if (!db) return null;
  const { data: m } = await db
    .from('meetings')
    .select('id, slug, title, starts_at, meeting_speakers(slot, display_name, business, topic, topic_description)')
    .eq('id', meetingId)
    .maybeSingle();
  if (!m) return null;
  const url = siteUrl();
  const [shared, { data: members }] = await Promise.all([recapShared(db, now), db.from('profiles').select('id').eq('status', 'approved')]);
  const content = await recapForMeeting(db, m, shared);
  const ids = (members ?? []).map((x) => x.id);
  const people = await loadRecipients(ids);
  const off = await loadOptOuts(ids, 'meeting_recaps');
  const visitors = await recapVisitorRecipients(db, m.id);

  const result: RecapSendResult = { members: 0, visitors: 0, extra: 0, already: 0, failed: 0 };
  const seen = new Set<string>();
  const send = async (group: 'members' | 'visitors' | 'extra', to: { email: string; name?: string; profileId?: string | null }, firstName: string) => {
    const key = to.email.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    const s = await deliver({ kind: 'meeting_recap', dedupeKey: m.id, to, email: T.meetingRecapEmail({ siteUrl: url, firstName, ...content }) });
    if (s === 'sent') result[group] += 1;
    else if (s === 'duplicate') result.already += 1;
    else if (s === 'failed') result.failed += 1;
  };
  for (const r of people.values()) {
    if (off.has(r.id)) continue;
    await send('members', { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id }, r.firstName);
  }
  for (const v of visitors) await send('visitors', { email: v.email, name: v.name }, v.firstName);
  for (const e of extraEmails) await send('extra', { email: e }, '');
  return result;
}

/** The meeting's visitors who left an email: guests marked Visited (or further) at it, and Zoom-only visitors with a Zoom email. */
export async function recapVisitorRecipients(db: NonNullable<ReturnType<typeof createAdminClient>>, meetingId: string) {
  // Owner, 2026-12-08: visitors an admin left out of the recap don't get it either.
  const [{ data: guests }, { data: zoom }, opts] = await Promise.all([
    db.from('guest_requests').select('id, first_name, last_name, email').eq('meeting_id', meetingId).in('status', ['visited', 'applied', 'joined']),
    db.from('zoom_participants').select('id, name, email, visitor_email').eq('meeting_id', meetingId).eq('resolution', 'visitor'),
    recapOptions(db, meetingId),
  ]);
  return [
    ...(guests ?? [])
      .filter((g) => g.email && !opts.hidden.has(guestKey(g.id)))
      .map((g) => ({ email: g.email as string, name: `${g.first_name} ${g.last_name}`, firstName: g.first_name })),
    ...(zoom ?? [])
      .filter((z) => !opts.hidden.has(zoomKey(z.id)))
      .filter((z) => z.visitor_email || z.email)
      .map((z) => ({ email: (z.visitor_email || z.email) as string, name: z.name, firstName: z.name.split(/\s+/)[0] ?? '' })),
  ];
}

/** The admin on/off switch for the Management recap. A missing row or column counts as on. */
export async function managementRecapsEnabled(db: NonNullable<ReturnType<typeof createAdminClient>>): Promise<boolean> {
  const { data } = await db.from('email_settings').select('*').eq('id', 1).maybeSingle();
  return (data as { management_recaps_enabled?: boolean } | null)?.management_recaps_enabled !== false;
}

/**
 * Management recap (owner, 2026-10-30): the attendance and notes for every admin after a regular meeting. Sent by the
 * after-meeting job once the meeting's attendance has been taken (Zoom import or by hand); if it still hasn't been
 * taken 20 hours after the meeting ended (the next morning's daily job), it goes out anyway with a note to take it.
 * Meetings that ended in the past 36 hours, once per admin per meeting.
 */
export async function runManagementRecaps(now: Date = new Date()): Promise<number> {
  const db = createAdminClient();
  if (!db) return 0;
  if (!(await managementRecapsEnabled(db))) return 0;
  const url = siteUrl();
  const { data: ended } = await db
    .from('meetings')
    .select('id, title, starts_at, ends_at')
    .eq('category', 'Networking')
    .is('cancelled_reason', null)
    .eq('hidden', false)
    .lte('ends_at', now.toISOString())
    .gte('ends_at', new Date(now.getTime() - 36 * 3_600_000).toISOString())
    .order('starts_at');
  if (!ended?.length) return 0;
  const admins = await loadAdmins();
  if (!admins.length) return 0;
  let sent = 0;
  for (const m of ended) {
    const { data: imp } = await db.from('attendance_imports').select('status').eq('meeting_id', m.id).maybeSingle();
    const waitedLongEnough = now.getTime() - new Date(m.ends_at).getTime() >= 20 * 3_600_000;
    if (imp?.status !== 'done' && !waitedLongEnough) continue;
    const content = await managementRecapFor(db, m, now);
    for (const a of admins) {
      const s = await deliver({
        kind: 'management_recap',
        dedupeKey: m.id,
        to: { email: a.email, name: `${a.firstName} ${a.lastName}`, profileId: a.id },
        email: T.managementRecapEmail({ siteUrl: url, firstName: a.firstName, ...content }),
      });
      if (s === 'sent') sent += 1;
    }
  }
  return sent;
}

/**
 * Guest follow-up survey (owner meeting 2026-10-30): one per guest, a separate email on top of the visitor follow-up.
 * The survey row (with its random link token) is created once; the email is de-duplicated per guest in email_log.
 */
export async function sendGuestSurvey(g: { id: string; first_name: string; last_name: string; email: string }, url: string) {
  const db = createAdminClient();
  if (!db) return 'skipped' as const;
  await db.from('guest_surveys').upsert({ guest_id: g.id, token: randomBytes(24).toString('base64url') }, { onConflict: 'guest_id', ignoreDuplicates: true });
  const { data: survey } = await db.from('guest_surveys').select('token, answered_at').eq('guest_id', g.id).maybeSingle();
  if (!survey || survey.answered_at) return 'skipped' as const;
  return deliver({
    kind: 'guest_survey',
    dedupeKey: g.id,
    to: { email: g.email, name: `${g.first_name} ${g.last_name}` },
    email: T.guestSurveyEmail({ siteUrl: url, firstName: g.first_name, link: `${url}/guest-survey/${survey.token}` }),
  });
}
