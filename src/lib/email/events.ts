// What happens (email-wise) after each member action. Called from server actions inside after(),
// so they run once the response is sent. All lookups use the service-role client.
import 'server-only';

import { applicationPdfBlocks, applicationPdfName, submittedAtLabel, type SubmittedApplication } from '../application-pdf';
import { referralStatusLabels, site } from '../content';
import { buildPdf } from '../pdf';
import { GUEST_STEPS, VETTING_LABEL, applicationDue, finalVoteTally, guestProgress, guestStepLabels, inVetting, isGuestStage } from '../guest-pipeline';
import { roleParts } from '../leadership';
import { formatMeetingDate, formatMeetingTime, formatMoney, formatShortDate } from '../dates';
import { createAdminClient } from '../supabase/admin';
import { removeFromList, upsertContact } from './brevo';
import { deliver, loadAdmins, loadOptOuts, loadRecipients, notifyMembers, siteUrl, type Recipient } from './notify';
import * as T from './templates';

const fullName = (p: { first_name: string; last_name: string }) => `${p.first_name} ${p.last_name}`;
const day = (iso: string) => formatShortDate(new Date(`${iso}T12:00:00Z`));

/** Admin changed a member's status. Approval: welcome email, onboarding row, newsletter list. */
export async function onMemberStatus(profileId: string, status: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const people = await loadRecipients([profileId]);
  const r = people.get(profileId);
  if (!r) return;
  const { data: p } = await db.from('profiles').select('business_name').eq('id', profileId).single();
  if (status === 'approved') {
    await db.from('member_onboarding').upsert({ profile_id: profileId }, { onConflict: 'profile_id', ignoreDuplicates: true });
    await deliver({
      kind: 'welcome',
      dedupeKey: profileId,
      to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId },
      email: T.welcomeEmail({ siteUrl: siteUrl(), firstName: r.firstName }),
    });
    await upsertContact({ email: r.email, firstName: r.firstName, lastName: r.lastName, business: p?.business_name });
  } else if (status === 'inactive' || status === 'declined') {
    await removeFromList(r.email);
  }
}

async function meetingWhen(meetingId: string): Promise<string | null> {
  const db = createAdminClient();
  if (!db) return null;
  const { data: m } = await db.from('meetings').select('starts_at').eq('id', meetingId).maybeSingle();
  if (!m) return null;
  const d = new Date(m.starts_at);
  return `${formatMeetingDate(d)} at ${formatMeetingTime(d)}`;
}

/** An admin assigned a presentation slot to a member (owner, 2026-10-27): the member is told. */
export async function onSlotAssigned(meetingId: string, slot: 'education' | 'presentation', profileId: string, topic: string | null): Promise<void> {
  const when = await meetingWhen(meetingId);
  if (!when) return;
  await notifyMembers([profileId], {
    kind: 'slot_assigned',
    dedupeKey: `${meetingId}:${slot}:${profileId}:${Date.now()}`,
    pref: null,
    build: (r) => T.slotAssignedEmail({ siteUrl: siteUrl(), firstName: r.firstName, slot, when, topic }),
  });
}

/** An admin revoked a member's presentation slot (owner, 2026-10-27): the member is told. */
export async function onSlotRevoked(meetingId: string, slot: 'education' | 'presentation', profileId: string): Promise<void> {
  const when = await meetingWhen(meetingId);
  if (!when) return;
  await notifyMembers([profileId], {
    kind: 'slot_revoked',
    dedupeKey: `${meetingId}:${slot}:${profileId}:${Date.now()}`,
    pref: null,
    build: (r) => T.slotRevokedEmail({ siteUrl: siteUrl(), firstName: r.firstName, slot, when }),
  });
}

export async function onReferralSent(referralId: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: ref } = await db
    .from('referrals')
    .select('id, from_id, to_id, contact_name, prospect_phone, prospect_email, amount, notes, status')
    .eq('id', referralId)
    .single();
  if (!ref || !ref.from_id || !ref.to_id) return;
  const { data: from } = await db.from('profiles').select('first_name, last_name').eq('id', ref.from_id).single();
  if (!from) return;
  await notifyMembers([ref.to_id], {
    kind: 'referral_received',
    dedupeKey: ref.id,
    pref: 'referrals',
    build: (r) =>
      T.referralReceivedEmail({
        siteUrl: siteUrl(),
        toFirstName: r.firstName,
        fromName: fullName(from),
        prospect: ref.contact_name,
        phone: ref.prospect_phone,
        email: ref.prospect_email,
        amount: ref.amount != null ? formatMoney(Number(ref.amount)) : null,
        notes: ref.notes,
        closed: ref.status === 'closed_deal',
      }),
  });
}

export async function onReferralUpdated(referralId: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: ref } = await db.from('referrals').select('id, from_id, to_id, contact_name, status, amount').eq('id', referralId).single();
  if (!ref || !ref.from_id || !ref.to_id) return;
  const { data: to } = await db.from('profiles').select('first_name, last_name').eq('id', ref.to_id).single();
  if (!to) return;
  const status = referralStatusLabels[ref.status] ?? ref.status;
  await notifyMembers([ref.from_id], {
    kind: 'referral_status',
    // One email per status a referral reaches (saving the amount alone does not re-send).
    dedupeKey: `${ref.id}:${ref.status}`,
    pref: 'referrals',
    build: (r) =>
      T.referralStatusEmail({
        siteUrl: siteUrl(),
        toFirstName: r.firstName,
        receiverName: fullName(to),
        prospect: ref.contact_name,
        status,
        amount: ref.amount != null ? formatMoney(Number(ref.amount)) : null,
      }),
  });
}

export async function onOneOnOneReported(id: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: o } = await db.from('one_on_ones').select('id, reporter_id, partner_id, met_on, confirmed_at').eq('id', id).single();
  if (!o || o.confirmed_at || !o.reporter_id || !o.partner_id) return;
  const { data: rep } = await db.from('profiles').select('first_name, last_name').eq('id', o.reporter_id).single();
  if (!rep) return;
  await notifyMembers([o.partner_id], {
    kind: 'one_on_one_confirm',
    dedupeKey: o.id,
    pref: 'one_on_ones',
    build: (r) => T.oneOnOneConfirmEmail({ siteUrl: siteUrl(), toFirstName: r.firstName, reporterName: fullName(rep), date: day(o.met_on) }),
  });
}

export async function onOneOnOneRequested(id: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: q } = await db.from('one_on_one_requests').select('id, requester_id, invitee_id, proposed_on, message').eq('id', id).single();
  if (!q) return;
  const { data: req } = await db.from('profiles').select('first_name, last_name, business_name').eq('id', q.requester_id).single();
  if (!req) return;
  await notifyMembers([q.invitee_id], {
    kind: 'one_on_one_request',
    dedupeKey: q.id,
    pref: 'one_on_ones',
    build: (r) =>
      T.oneOnOneRequestEmail({
        siteUrl: siteUrl(),
        toFirstName: r.firstName,
        requesterName: fullName(req),
        business: req.business_name,
        date: q.proposed_on ? day(q.proposed_on) : null,
        message: q.message,
      }),
  });
}

export async function onOneOnOneAnswered(id: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: q } = await db.from('one_on_one_requests').select('id, requester_id, invitee_id, status, reply').eq('id', id).single();
  if (!q || (q.status !== 'accepted' && q.status !== 'declined')) return;
  const { data: inv } = await db.from('profiles').select('first_name, last_name').eq('id', q.invitee_id).single();
  if (!inv) return;
  await notifyMembers([q.requester_id], {
    kind: 'one_on_one_answer',
    dedupeKey: q.id,
    pref: 'one_on_ones',
    build: (r) =>
      T.oneOnOneAnswerEmail({ siteUrl: siteUrl(), toFirstName: r.firstName, inviteeName: fullName(inv), accepted: q.status === 'accepted', message: q.reply }),
  });
}

/** The invitee sent a message about a request ("Send a message"); each message is emailed once. */
export async function onOneOnOneMessage(id: string, repliedAt: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: q } = await db.from('one_on_one_requests').select('id, requester_id, invitee_id, reply, replied_at').eq('id', id).single();
  if (!q?.reply || !q.replied_at || new Date(q.replied_at).getTime() !== new Date(repliedAt).getTime()) return;
  const { data: inv } = await db.from('profiles').select('first_name, last_name').eq('id', q.invitee_id).single();
  if (!inv) return;
  const message = q.reply;
  await notifyMembers([q.requester_id], {
    kind: 'one_on_one_message',
    dedupeKey: `${q.id}:${new Date(q.replied_at).getTime()}`,
    pref: 'one_on_ones',
    build: (r) => T.oneOnOneMessageEmail({ siteUrl: siteUrl(), toFirstName: r.firstName, inviteeName: fullName(inv), message }),
  });
}

/**
 * A visitor asked to come: thank the visitor, tell the inviting member (if any) and the admins. `byMember`: the
 * inviting member filled in the request for their guest (owner, 2026-10-30), so they get no notice about it and the
 * guest's thank-you says who invited them.
 */
export async function onGuestRequest(guestId: string, opts: { byMember?: boolean } = {}): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: g } = await db
    .from('guest_requests')
    .select('id, first_name, last_name, email, business_name, business_description, invited_by_text, referrer_id, meeting_id')
    .eq('id', guestId)
    .single();
  if (!g) return;
  let meeting: string | null = null;
  if (g.meeting_id) {
    const { data: m } = await db.from('meetings').select('starts_at').eq('id', g.meeting_id).single();
    if (m) meeting = `${formatMeetingDate(new Date(m.starts_at))} at ${formatMeetingTime(new Date(m.starts_at))}`;
  }
  const guestName = `${g.first_name} ${g.last_name}`;
  await deliver({
    kind: 'guest_thanks',
    dedupeKey: g.id,
    to: { email: g.email, name: guestName },
    email: T.guestThanksEmail({ siteUrl: siteUrl(), firstName: g.first_name, meeting, invitedBy: opts.byMember ? g.invited_by_text : null }),
  });
  let invitedBy = g.invited_by_text;
  if (g.referrer_id) {
    const { data: ref } = await db.from('profiles').select('first_name, last_name').eq('id', g.referrer_id).single();
    if (ref) invitedBy = fullName(ref);
  }
  if (g.referrer_id && !opts.byMember) {
    await notifyMembers([g.referrer_id], {
      kind: 'guest_notice_member',
      dedupeKey: g.id,
      pref: 'visitors',
      build: (r) =>
        T.guestNoticeEmail({
          siteUrl: siteUrl(),
          toFirstName: r.firstName,
          forAdmins: false,
          guestName,
          guestEmail: g.email,
          business: g.business_name,
          meeting,
        }),
    });
  }
  // Owner, 2026-12-05: guest emails go to the Membership Committee only (not every admin).
  const admins = await loadCommittee();
  const off = await loadOptOuts(
    admins.map((a) => a.id),
    'visitors',
  );
  for (const a of admins) {
    if (off.has(a.id)) continue;
    await deliver({
      kind: 'guest_notice_admin',
      dedupeKey: g.id,
      to: { email: a.email, name: `${a.firstName} ${a.lastName}`, profileId: a.id },
      email: T.guestNoticeEmail({
        siteUrl: siteUrl(),
        toFirstName: a.firstName,
        forAdmins: true,
        guestName,
        guestEmail: g.email,
        business: g.business_name,
        businessDescription: g.business_description,
        invitedBy,
        meeting,
      }),
    });
  }
}

const COMMITTEE = /^membership committee$/i;

/**
 * The Membership Committee (owner, 2026-12-05): everyone on the Management list whose role includes "Membership
 * Committee" and who has an approved account, plus anyone ticked "Gets the guest updates" on the Management list
 * (owner, 2026-12-08: Laura and Bob). If nobody is tagged, every admin (so guest emails still reach someone).
 */
export async function loadCommittee(): Promise<Recipient[]> {
  const db = createAdminClient();
  if (!db) return [];
  const { data } = await db.from('leadership').select('role, profile_id, guest_updates').not('profile_id', 'is', null);
  const ids = [
    ...new Set((data ?? []).filter((l) => l.guest_updates || roleParts(l.role ?? '').some((r) => COMMITTEE.test(r))).map((l) => l.profile_id as string)),
  ];
  if (!ids.length) return loadAdmins();
  const people = await loadRecipients(ids);
  return ids.flatMap((id) => {
    const r = people.get(id);
    return r && r.status === 'approved' ? [r] : [];
  });
}

/** The step a guest is on, for the committee's update ("Application Form", "Voting", "Membership Approval"). */
function stepNow(
  g: { pipeline_stage: string; one_on_ones_done_at: string | null; declined_at: string | null; membership_declined_at: string | null },
  votePassed = false,
) {
  if (g.declined_at) return 'Rejected';
  if (g.membership_declined_at) return 'Voting: not approved';
  if (g.pipeline_stage === 'approved') return 'Membership Approved';
  const stage = isGuestStage(g.pipeline_stage) ? g.pipeline_stage : 'review';
  // Owner, 2026-12-10: the Background Check and the Interviews run at the same time.
  if (inVetting(stage, !!g.one_on_ones_done_at)) return VETTING_LABEL;
  return guestStepLabels[GUEST_STEPS[guestProgress(stage, !!g.one_on_ones_done_at, votePassed).step]!];
}

/** Whether Management's vote approved a guest (owner, 2026-12-09): the majority of the Management list with an admin login. */
async function guestVotePassed(db: NonNullable<ReturnType<typeof createAdminClient>>, guestId: string): Promise<boolean> {
  const [{ data: leaders }, { data: votes }] = await Promise.all([
    db.from('leadership').select('profile:profiles(id, role, status)').not('profile_id', 'is', null),
    db.from('guest_final_votes').select('voter_id, vote').eq('guest_id', guestId),
  ]);
  const ids = new Set<string>();
  for (const l of leaders ?? []) {
    const p = (Array.isArray(l.profile) ? l.profile[0] : l.profile) as { id: string; role: string; status: string } | null;
    if (p && p.role === 'admin' && p.status === 'approved') ids.add(p.id);
  }
  return (
    finalVoteTally([...ids].map((id) => ({ voterId: id, name: '', vote: votes?.find((v) => v.voter_id === id)?.vote ?? null, at: null }))).result === 'approve'
  );
}

/**
 * A guest moved on a step, or something happened in one (owner, 2026-12-05): every member of the Membership Committee
 * gets an update email. `update` says what happened; `actorId` is the admin who did it (none for the daily job).
 */
export async function onGuestStep(guestId: string, update: string, actorId?: string | null): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: g } = await db
    .from('guest_requests')
    .select('id, first_name, last_name, business_name, pipeline_stage, one_on_ones_done_at, declined_at, membership_declined_at')
    .eq('id', guestId)
    .maybeSingle();
  if (!g) return;
  let by: string | null = null;
  if (actorId) {
    const { data: a } = await db.from('profiles').select('first_name, last_name').eq('id', actorId).maybeSingle();
    if (a) by = fullName(a);
  }
  const committee = await loadCommittee();
  const off = await loadOptOuts(
    committee.map((c) => c.id),
    'visitors',
  );
  const atVote = g.pipeline_stage === 'interview' && !!g.one_on_ones_done_at && !g.membership_declined_at && !g.declined_at;
  const step = stepNow(g, atVote && (await guestVotePassed(db, g.id)));
  // Every update is its own email: the same step can happen again after an Undo.
  const key = `${g.id}:${Date.now()}`;
  for (const c of committee) {
    if (off.has(c.id)) continue;
    await deliver({
      kind: 'guest_step_update',
      dedupeKey: key,
      to: { email: c.email, name: `${c.firstName} ${c.lastName}`, profileId: c.id },
      email: T.guestStepUpdateEmail({
        siteUrl: siteUrl(),
        toFirstName: c.firstName,
        guestName: `${g.first_name} ${g.last_name}`,
        business: g.business_name,
        update,
        step,
        by,
      }),
    });
  }
}

/**
 * An application was submitted online (owner, 2026-12-08): the Membership Committee (and whoever gets its guest
 * updates) gets a PDF with every question, the answers and the date and time it was submitted.
 */
export async function onApplicationSubmitted(app: Omit<SubmittedApplication, 'category'> & { categoryId: number }, submittedAt: Date): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: cat } = await db.from('categories').select('name').eq('id', app.categoryId).maybeSingle();
  const full: SubmittedApplication = { ...app, category: cat?.name ?? null };
  const bytes = await buildPdf(applicationPdfBlocks(full, submittedAt, site.name), {
    title: `Membership application: ${app.firstName} ${app.lastName}`,
    footer: `${site.name} · Membership application · Confidential`,
  });
  const attachment = { name: applicationPdfName(app, submittedAt), content: Buffer.from(bytes).toString('base64') };
  const committee = await loadCommittee();
  const name = `${app.firstName} ${app.lastName}`;
  for (const c of committee) {
    await deliver({
      kind: 'application_pdf',
      dedupeKey: `${app.email.toLowerCase()}:${submittedAt.getTime()}`,
      to: { email: c.email, name: `${c.firstName} ${c.lastName}`, profileId: c.id },
      email: T.applicationPdfEmail({
        siteUrl: siteUrl(),
        toFirstName: c.firstName,
        applicantName: name,
        business: app.businessName,
        submittedAt: submittedAtLabel(submittedAt),
      }),
      attachments: [attachment],
    });
  }
}

/**
 * "Please welcome …" to every member (owner, 2026-12-08), after an admin confirms it: the new member's business,
 * category and contact details. Once per member and recipient; the new member does not get it.
 */
export async function announceNewMember(profileId: string): Promise<{ status: 'done' | 'skipped' | 'not_approved'; sent: number; failed: number }> {
  const db = createAdminClient();
  if (!db) return { status: 'skipped', sent: 0, failed: 0 };
  const { data: p } = await db
    .from('profiles')
    .select('id, first_name, last_name, business_name, website, slug, status, categories(name), member_contacts(email, phone)')
    .eq('id', profileId)
    .maybeSingle();
  if (!p || p.status !== 'approved') return { status: 'not_approved', sent: 0, failed: 0 };
  const contact = (Array.isArray(p.member_contacts) ? p.member_contacts[0] : p.member_contacts) as { email: string | null; phone: string | null } | null;
  const category = (Array.isArray(p.categories) ? p.categories[0] : p.categories) as { name: string } | null;
  const { data: members } = await db.from('profiles').select('id').eq('status', 'approved').neq('id', profileId);
  const people = await loadRecipients((members ?? []).map((m) => m.id));
  const member = {
    name: fullName(p),
    business: p.business_name,
    category: category?.name ?? null,
    website: p.website,
    email: contact?.email ?? null,
    phone: contact?.phone ?? null,
    profileHref: p.slug ? `${siteUrl()}/members/${p.slug}` : null,
  };
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const r of people.values()) {
    const s = await deliver({
      kind: 'new_member_announcement',
      dedupeKey: profileId,
      to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
      email: T.newMemberAnnouncementEmail({ siteUrl: siteUrl(), firstName: r.firstName, member }),
    });
    if (s === 'sent') sent++;
    else if (s === 'failed') failed++;
    else if (s === 'skipped') skipped++;
  }
  return { status: skipped && !sent && !failed ? 'skipped' : 'done', sent, failed };
}

/** "We received your application" to the guest (after the admin confirms it; owner, 2026-12-05). Once per guest. */
export async function sendApplicationReceived(guestId: string): Promise<'sent' | 'skipped' | 'failed' | 'duplicate' | 'not_found'> {
  const db = createAdminClient();
  if (!db) return 'skipped';
  const { data: g } = await db.from('guest_requests').select('id, first_name, last_name, email').eq('id', guestId).maybeSingle();
  if (!g) return 'not_found';
  return deliver({
    kind: 'application_received',
    dedupeKey: g.id,
    to: { email: g.email, name: `${g.first_name} ${g.last_name}` },
    email: T.applicationReceivedEmail({ siteUrl: siteUrl(), firstName: g.first_name }),
  });
}

/** Admin "Sync newsletter list": every approved member with an email goes into the Brevo list. */
export async function syncNewsletterList(): Promise<{ synced: number; failed: number; skipped: boolean }> {
  const db = createAdminClient();
  if (!db) return { synced: 0, failed: 0, skipped: true };
  const { data } = await db.from('profiles').select('id, business_name').eq('status', 'approved');
  const people = await loadRecipients((data ?? []).map((p) => p.id));
  let synced = 0;
  let failed = 0;
  for (const p of data ?? []) {
    const r = people.get(p.id);
    if (!r) continue;
    const res = await upsertContact({ email: r.email, firstName: r.firstName, lastName: r.lastName, business: p.business_name });
    if (res.status === 'skipped') return { synced, failed, skipped: true };
    if (res.status === 'sent') synced++;
    else failed++;
  }
  return { synced, failed, skipped: false };
}

/** Admin "Invite to apply": email a guest the link to the membership application form (at most once a day). */
export async function sendApplyInvite(guestId: string, day: string): Promise<'sent' | 'skipped' | 'failed' | 'duplicate' | 'not_found'> {
  const db = createAdminClient();
  if (!db) return 'skipped';
  const { data: g } = await db.from('guest_requests').select('id, first_name, last_name, email').eq('id', guestId).maybeSingle();
  if (!g) return 'not_found';
  const link = `${siteUrl()}/join?invite=${g.id}`;
  return deliver({
    kind: 'apply_invite',
    dedupeKey: `${g.id}:${day}`,
    to: { email: g.email, name: `${g.first_name} ${g.last_name}` },
    email: T.applyInviteEmail({ siteUrl: siteUrl(), firstName: g.first_name, link, due: formatShortDate(applicationDue(new Date())) }),
  });
}

export type ZoomLinkResult = 'sent' | 'skipped' | 'failed' | 'duplicate' | 'not_found' | 'no_meeting' | 'no_link';

/**
 * Admin "Send Zoom link" on the guest list (owner, 2026-10-24): email the guest the Zoom link for the meeting they
 * chose, or the next regular meeting if they chose none or it has passed. At most once a day per guest.
 */
export async function sendGuestZoomLink(guestId: string, day: string): Promise<ZoomLinkResult> {
  const db = createAdminClient();
  if (!db) return 'skipped';
  const { data: g } = await db.from('guest_requests').select('id, first_name, last_name, email, meeting_id').eq('id', guestId).maybeSingle();
  if (!g) return 'not_found';
  const nowIso = new Date().toISOString();
  const fields = 'id, starts_at, ends_at, cancelled_reason';
  const { data: chosen } = g.meeting_id ? await db.from('meetings').select(fields).eq('id', g.meeting_id).maybeSingle() : { data: null };
  const meeting =
    chosen && !chosen.cancelled_reason && chosen.ends_at > nowIso
      ? chosen
      : (
          await db
            .from('meetings')
            .select(fields)
            .eq('category', 'Networking')
            .is('cancelled_reason', null)
            .gt('ends_at', nowIso)
            .order('starts_at')
            .limit(1)
            .maybeSingle()
        ).data;
  if (!meeting) return 'no_meeting';
  const { data: link } = await db.from('meeting_links').select('join_url, passcode').eq('meeting_id', meeting.id).maybeSingle();
  if (!link?.join_url) return 'no_link';
  const start = new Date(meeting.starts_at);
  return deliver({
    kind: 'guest_zoom_link',
    dedupeKey: `${g.id}:${day}`,
    to: { email: g.email, name: `${g.first_name} ${g.last_name}` },
    email: T.guestZoomLinkEmail({
      siteUrl: siteUrl(),
      firstName: g.first_name,
      when: `${formatMeetingDate(start)} at ${formatMeetingTime(start)} PT`,
      joinUrl: link.join_url,
      passcode: link.passcode,
    }),
  });
}

/** Admin declined a guest's visit and chose to send the email (owner, 2026-11-24). Once per guest. */
export async function sendGuestDeclined(guestId: string): Promise<'sent' | 'skipped' | 'failed' | 'duplicate' | 'not_found'> {
  const db = createAdminClient();
  if (!db) return 'skipped';
  const { data: g } = await db.from('guest_requests').select('id, first_name, last_name, email').eq('id', guestId).maybeSingle();
  if (!g) return 'not_found';
  return deliver({
    kind: 'guest_declined',
    dedupeKey: g.id,
    to: { email: g.email, name: `${g.first_name} ${g.last_name}` },
    email: T.guestDeclinedEmail({ siteUrl: siteUrl(), firstName: g.first_name }),
  });
}

/** Gallery photo uploaded with tags (owner, 2026-11-24): each tagged member (not the uploader) is asked to approve. */
export async function onGalleryTagged(photoId: string): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { data: photo } = await db.from('gallery_photos').select('id, caption, uploaded_by').eq('id', photoId).maybeSingle();
  if (!photo?.uploaded_by) return;
  const [{ data: up }, { data: tags }] = await Promise.all([
    db.from('profiles').select('first_name, last_name').eq('id', photo.uploaded_by).maybeSingle(),
    db.from('gallery_tags').select('profile_id').eq('photo_id', photoId).eq('status', 'pending'),
  ]);
  if (!up) return;
  await notifyMembers(
    (tags ?? []).map((t) => t.profile_id).filter((id) => id !== photo.uploaded_by),
    {
      kind: 'gallery_tag',
      dedupeKey: photoId,
      pref: null,
      build: (r) => T.galleryTagEmail({ siteUrl: siteUrl(), toFirstName: r.firstName, uploaderName: fullName(up), caption: photo.caption }),
    },
  );
}

/** A tagged member answered (owner, 2026-11-24): tell the uploader once the photo is live, or that someone said no. */
export async function onGalleryTagAnswered(photoId: string, answeredBy: string, approved: boolean): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const [{ data: photo }, { data: tags }] = await Promise.all([
    db.from('gallery_photos').select('id, caption, uploaded_by').eq('id', photoId).maybeSingle(),
    db.from('gallery_tags').select('profile_id, status').eq('photo_id', photoId),
  ]);
  if (!photo?.uploaded_by || photo.uploaded_by === answeredBy) return;
  const live = (tags ?? []).every((t) => t.status === 'approved');
  if (approved && !live) return;
  const { data: who } = approved ? { data: null } : await db.from('profiles').select('first_name, last_name').eq('id', answeredBy).maybeSingle();
  await notifyMembers([photo.uploaded_by], {
    kind: live ? 'gallery_live' : 'gallery_declined',
    dedupeKey: live ? photoId : `${photoId}:${answeredBy}`,
    pref: null,
    build: (r) =>
      T.galleryTagOutcomeEmail({ siteUrl: siteUrl(), toFirstName: r.firstName, caption: photo.caption, live, declinedBy: who ? fullName(who) : null }),
  });
}

/** A presenter added their own slide material (owner, 2026-11-07): every admin gets one email per item. */
export async function onPresenterMaterial(o: {
  materialId: string;
  meetingId: string;
  slot: 'education' | 'presentation';
  profileId: string;
  what: string;
  title: string | null;
}): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const [{ data: m }, people, admins] = await Promise.all([
    db.from('meetings').select('slug, starts_at').eq('id', o.meetingId).maybeSingle(),
    loadRecipients([o.profileId]),
    loadAdmins(),
  ]);
  const presenter = people.get(o.profileId);
  if (!m || !presenter) return;
  const d = new Date(m.starts_at);
  const when = `${formatMeetingDate(d)} at ${formatMeetingTime(d)}`;
  for (const a of admins) {
    if (a.id === o.profileId) continue; // an admin presenting doesn't need to hear about their own upload
    await deliver({
      kind: 'presenter_material',
      dedupeKey: o.materialId,
      to: { email: a.email, name: `${a.firstName} ${a.lastName}`, profileId: a.id },
      email: T.presenterMaterialEmail({
        siteUrl: siteUrl(),
        toFirstName: a.firstName,
        presenter: `${presenter.firstName} ${presenter.lastName}`,
        slot: o.slot,
        when,
        what: o.what,
        title: o.title,
        setupUrl: `${siteUrl()}/present/${m.slug}/setup`,
      }),
    });
  }
}
