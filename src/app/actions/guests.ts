'use server';

// Guest steps on Admin → Guest Invites & Applications (owner, 2026-11-24; reworked 2026-11-25, board removed). Admins only
// (requireAdmin + RLS). Owner, 2026-11-25: no email goes out when a guest moves on. Each email is its own action, run
// only after the admin confirms it in a pop-up; an email not sent leaves a reminder in its step. Every step can be undone.

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { formatSlot, pacificLocalToIso } from '@/lib/dates';
import { announceNewMember, onGuestStep, onMemberStatus, sendApplicationReceived } from '@/lib/email/events';
import { deliver, loadRecipients, safely, siteUrl } from '@/lib/email/notify';
import * as T from '@/lib/email/templates';
import {
  BACKGROUND_FILE_MAX_BYTES,
  BACKGROUND_FILE_TYPES,
  BACKGROUND_ITEMS,
  GUEST_STAGES,
  isBackgroundFilePath,
  finalVoteTally,
  guestStageLabels,
  guestStepLabels,
  interviewsPassed,
  isBackgroundItem,
  previousStage,
  stageRank,
  stageStepLabel,
  type GuestStage,
} from '@/lib/guest-pipeline';
import { advanceGuest, logGuestEvent as log } from '@/lib/data/guest-steps';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { type ActionState } from '@/lib/validation';

const GENERIC = 'Something went wrong. Please try again.';

/** The Membership Committee's update email about this guest (owner, 2026-12-05), sent after the response. */
function tell(guestId: string, update: string, actorId: string) {
  after(() => safely('guest step update', () => onGuestStep(guestId, update, actorId)));
}

function refresh() {
  revalidatePath('/admin/guests');
  revalidatePath('/admin');
}

const idOf = (formData: FormData, key = 'id') => {
  const r = z.uuid().safeParse(formData.get(key));
  return r.success ? r.data : null;
};

/** Accept: the card moves to "Zoom Link". No email: the pop-up then asks whether to send the Zoom link. */
export async function acceptGuest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data, error } = await db
    .from('guest_requests')
    .update({ accepted_at: new Date().toISOString(), accepted_by: viewer.userId })
    .eq('id', id)
    .select('id');
  if (error || !data?.length) return { status: 'error', message: GENERIC };
  await advanceGuest(db, id, 'zoom_sent');
  await log(db, id, viewer.userId, 'accepted');
  tell(id, 'Accepted for a visit. Next: the Zoom link for the next meeting.', viewer.userId);
  refresh();
  return { status: 'success', message: 'Accepted.', values: { ask: 'zoom' } };
}

/** The Zoom link email isn't needed (a friend sent them the link): the reminder goes away. Or bring it back. */
export async function dismissZoomEmail(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = idOf(formData);
  if (!id) return;
  const db = await createClient();
  await db
    .from('guest_requests')
    .update({ zoom_email_dismissed_at: formData.get('undo') === '1' ? null : new Date().toISOString() })
    .eq('id', id);
  refresh();
}

const declineSchema = z.object({
  id: z.uuid(),
  note: z.string().trim().max(1000, 'Note: 1000 characters at most.').optional(),
});

/** Reject: the guest leaves the board (listed under "Declined"). No email goes out: an admin calls them. */
export async function declineGuest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = declineSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const { id, note } = parsed.data;
  const db = await createClient();
  const { data, error } = await db
    .from('guest_requests')
    .update({
      declined_at: new Date().toISOString(),
      declined_by: viewer.userId,
      decline_method: 'phone',
      decline_note: note || null,
      decline_called_at: null,
    })
    .eq('id', id)
    .select('phone');
  if (error || !data?.length) return { status: 'error', message: GENERIC };
  await log(db, id, viewer.userId, 'declined', `call them${note ? ` (${note})` : ''}`);
  tell(id, `Rejected. No email was sent to the guest: someone needs to call them.${note ? ` Note: ${note}` : ''}`, viewer.userId);
  refresh();
  const phone = data[0]?.phone;
  return { status: 'success', message: `Rejected. No email was sent: please call them${phone ? ` on ${phone}` : ''}.` };
}

/** "Called them" on a rejected guest (or undo). */
export async function markDeclineCalled(formData: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return;
  const undo = formData.get('undo') === '1';
  const db = await createClient();
  await db
    .from('guest_requests')
    .update({ decline_called_at: undo ? null : new Date().toISOString() })
    .eq('id', id);
  if (!undo) await log(db, id, viewer.userId, 'note', 'Called them about the decision');
  refresh();
}

/** Undo a reject: the card goes back on the board where it was. */
export async function reopenGuest(formData: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return;
  const db = await createClient();
  await db
    .from('guest_requests')
    .update({ declined_at: null, declined_by: null, decline_method: null, decline_note: null, decline_called_at: null })
    .eq('id', id);
  await log(db, id, viewer.userId, 'reopened');
  refresh();
}

/**
 * Undo: back to the previous column, taking back what moved the guest on (accepting, First Zoom Done, the interview
 * mark, the membership approval). A "membership not approved" is undone first, in place. No emails.
 */
export async function undoGuestStep(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data: g } = await db
    .from('guest_requests')
    .select('pipeline_stage, status, email, membership_declined_at, one_on_ones_done_at')
    .eq('id', id)
    .maybeSingle();
  if (!g) return { status: 'error', message: GENERIC };
  const now = new Date().toISOString();

  // The applicant's account (matched by email), for undoing a membership decision.
  const applicant = async () => {
    const { data } = await db
      .from('member_contacts')
      .select('profile_id')
      .ilike('email', g.email.replace(/[\\%_]/g, '\\$&'))
      .limit(1)
      .maybeSingle();
    return data?.profile_id ?? null;
  };

  if (g.membership_declined_at) {
    const pid = await applicant();
    if (pid) await db.from('profiles').update({ status: 'pending' }).eq('id', pid).eq('status', 'declined');
    await db.from('guest_requests').update({ membership_declined_at: null, membership_declined_by: null, membership_called_at: null }).eq('id', id);
    // Owner, 2026-12-08: the votes are taken back with the decision, so Management votes again.
    await db.from('guest_final_votes').delete().eq('guest_id', id);
    await log(db, id, viewer.userId, 'reopened', 'Voting decision undone (votes cleared)');
    tell(id, 'The vote “disapprove” was taken back and the votes cleared: Management votes again.', viewer.userId);
    refresh();
    return { status: 'success', message: 'Undone: the votes were cleared and Management votes again.' };
  }

  const stage = g.pipeline_stage as GuestStage;
  // Owner, 2026-12-09: the vote approved them and they wait for the Membership Approval: back to Voting. The votes are
  // taken back, so Management votes again.
  if (stage === 'interview' && g.one_on_ones_done_at && g.status !== 'joined' && (await votingResult(db, id)) === 'approve') {
    await db.from('guest_final_votes').delete().eq('guest_id', id);
    await log(db, id, viewer.userId, 'reopened', 'Voting “approve” undone (votes cleared)');
    tell(id, 'The vote “approve” was taken back and the votes cleared: Management votes again.', viewer.userId);
    refresh();
    return { status: 'success', message: 'Moved back to Voting: the votes were cleared and Management votes again.' };
  }
  // At Voting (interviews passed): back to Interviews. The interview decisions and votes are taken back.
  if (stage === 'interview' && g.one_on_ones_done_at) {
    const { error } = await db.from('guest_requests').update({ one_on_ones_done_at: null, stage_changed_at: now }).eq('id', id);
    if (error) return { status: 'error', message: GENERIC };
    await db.from('guest_interviews').update({ decision: null, decided_at: null, decided_by: null }).eq('guest_id', id);
    await db.from('guest_final_votes').delete().eq('guest_id', id);
    await log(db, id, viewer.userId, 'interview', 'Back to Interviews (decisions and votes taken back)');
    tell(id, 'Moved back from Voting to Interviews. The interview decisions and any votes were taken back.', viewer.userId);
    refresh();
    return { status: 'success', message: 'Moved back to Interviews.' };
  }
  const back = previousStage(stage);
  if (!back) return { status: 'error', message: 'Nothing to undo: this is the first step.' };
  const update: {
    pipeline_stage: GuestStage;
    stage_changed_at: string;
    accepted_at?: null;
    accepted_by?: null;
    status?: 'requested' | 'visited' | 'applied';
    one_on_ones_done_at?: null;
    background_decision?: null;
    background_decided_at?: null;
    background_decided_by?: null;
  } = { pipeline_stage: back, stage_changed_at: now };
  if (stage === 'zoom_sent') Object.assign(update, { accepted_at: null, accepted_by: null });
  if (stage === 'send_application' && g.status === 'visited') update.status = 'requested';
  // A form that came back on paper: they are waiting for it again (the stored answers are kept).
  if (stage === 'application_done' && g.status === 'applied' && !(await applicant())) update.status = 'visited';
  if (stage === 'interview') {
    update.one_on_ones_done_at = null;
    // Back to the Background Check: its decision is taken back (the ticked items and notes stay).
    Object.assign(update, { background_decision: null, background_decided_at: null, background_decided_by: null });
    // The interviewers stay chosen; their "done" marks and decisions are taken back with the step.
    await db.from('guest_interviews').update({ done_at: null, done_by: null, decision: null, decided_at: null, decided_by: null }).eq('guest_id', id);
  }
  if (stage === 'approved') {
    // Approving made them a member: their account goes back to "pending" (off the directory) until approved again.
    const pid = await applicant();
    if (pid) {
      const { error } = await db.from('profiles').update({ status: 'pending' }).eq('id', pid);
      if (error) return { status: 'error', message: GENERIC };
      revalidatePath('/members');
    }
    if (g.status === 'joined') update.status = 'applied';
    // Owner, 2026-12-09: the votes stay; they are back at the Membership Approval, waiting for Approve membership.
  }
  // The status trigger only moves cards forward, so the stage set here stays.
  const { error } = await db.from('guest_requests').update(update).eq('id', id);
  if (error) return { status: 'error', message: GENERIC };
  await log(db, id, viewer.userId, 'stage', back);
  const label = stage === 'approved' ? guestStepLabels.membership : stageStepLabel(back);
  tell(id, `Moved back to ${label}${stage === 'approved' ? ' (their membership approval was taken back; the votes stay)' : ''}.`, viewer.userId);
  refresh();
  return { status: 'success', message: `Moved back to ${label}.` };
}

// --- Forward (owner, 2026-12-05): the decision of the step a guest is on, in a pop-up, then the email option ---------

/**
 * Application Form → "It came back": the form came back on paper, as a PDF or by email (forms filled in online move on
 * by themselves). The pop-up then asks whether to email the guest that it was received.
 */
export async function markApplicationReturned(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data: g } = await db.from('guest_requests').select('status, pipeline_stage, declined_at').eq('id', id).maybeSingle();
  if (!g || g.declined_at) return { status: 'error', message: GENERIC };
  if (stageRank(g.pipeline_stage) < stageRank('send_application')) return { status: 'error', message: 'Send them the application form first.' };
  if (g.status === 'requested' || g.status === 'visited') {
    const { error } = await db.from('guest_requests').update({ status: 'applied' }).eq('id', id);
    if (error) return { status: 'error', message: GENERIC };
  }
  await advanceGuest(db, id, 'application_done');
  await log(db, id, viewer.userId, 'note', 'Application form came back');
  tell(id, 'Their application form came back. Next: the Background Check.', viewer.userId);
  refresh();
  return { status: 'success', message: 'Application form received.', values: { ask: 'received' } };
}

/** "We received your application" email to the guest, after the admin confirms it. */
export async function sendReceivedEmail(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const r = await sendApplicationReceived(id);
  if (r === 'skipped') return { status: 'error', message: 'Email is not set up yet.' };
  if (r === 'failed' || r === 'not_found') return { status: 'error', message: 'Could not send. Try again.' };
  if (r === 'sent') {
    const db = await createClient();
    await log(db, id, viewer.userId, 'note', 'Application received email sent');
  }
  refresh();
  return { status: 'success', message: r === 'duplicate' ? 'They were already told their application was received.' : 'Email sent.' };
}

/** First Zoom Done: the guest has been to a meeting (status "visited"; the card moves to "Send Application Form"). */
export async function markFirstZoomDone(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data, error } = await db.from('guest_requests').update({ status: 'visited' }).eq('id', id).eq('status', 'requested').select('id');
  if (error) return { status: 'error', message: GENERIC };
  if (data?.length) {
    await log(db, id, viewer.userId, 'note', 'First Zoom done');
    tell(id, 'They joined their first Zoom meeting. Next: the application form.', viewer.userId);
  }
  await advanceGuest(db, id, 'send_application');
  refresh();
  // The pop-up then asks whether to email the application form (never sent by itself).
  return { status: 'success', message: 'First Zoom done.', values: data?.length ? { ask: 'form' } : undefined };
}

const noteSchema = z.object({ id: z.uuid(), note: z.string().trim().min(2, 'Write a note first.').max(1000, 'Note: 1000 characters at most.') });

export async function addGuestNote(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = noteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const db = await createClient();
  const { error } = await db.from('guest_events').insert({ guest_id: parsed.data.id, actor_id: viewer.userId, kind: 'note', detail: parsed.data.note });
  if (error) return { status: 'error', message: GENERIC };
  refresh();
  return { status: 'success', message: 'Note saved.' };
}

// --- Add a guest by hand --------------------------------------------------------------------------------------------

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

const addGuestSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required.').max(60),
  lastName: z.string().trim().min(1, 'Last name is required.').max(60),
  email: z.email('Enter a valid email.').max(254),
  phone: optional(40).refine((v) => !v || v.length >= 7, 'Phone: at least 7 characters.'),
  businessName: optional(120),
  businessDescription: optional(1000),
  website: optional(300).transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v)),
  invitedById: z.union([z.uuid(), z.literal('')]).optional(),
  invitedBy: optional(120),
  stage: z.enum(['review', 'zoom_sent', 'send_application', 'application_done', 'interview']),
  note: optional(1000),
});

/**
 * Add a guest by hand (owner, 2026-11-25): someone a member brought to the Zoom without asking for an invite, placed
 * straight into the step they are at (default "Send Application Form"). No email goes out.
 */
export async function addGuestByHand(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const values = Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)]));
  const parsed = addGuestSchema.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { status: 'error', message: 'Please fix the highlighted fields.', errors, values };
  }
  const d = parsed.data;
  const admin = createAdminClient();
  if (!admin) return { status: 'error', message: 'This needs the server key. Please try again later.', values };
  const db = await createClient();
  const inviter = d.invitedById
    ? (await db.from('profiles').select('id, first_name, last_name').eq('id', d.invitedById).eq('status', 'approved').maybeSingle()).data
    : null;
  const id = crypto.randomUUID();
  // The insert trigger stores every new request as "requested" with no referrer; the rest is set just after.
  const { error } = await admin.from('guest_requests').insert({
    id,
    first_name: d.firstName,
    last_name: d.lastName,
    email: d.email,
    phone: d.phone,
    business_name: d.businessName,
    business_description: d.businessDescription,
    website: d.website,
    invited_by_text: inviter ? `${inviter.first_name} ${inviter.last_name}` : d.invitedBy,
  });
  if (error) {
    return {
      status: 'error',
      message: /too many requests for this email/i.test(error.message) ? 'This email was added three times today already.' : GENERIC,
      values,
    };
  }
  const now = new Date().toISOString();
  const pastReview = d.stage !== 'review';
  const visited = GUEST_STAGES.indexOf(d.stage) >= GUEST_STAGES.indexOf('send_application');
  await admin
    .from('guest_requests')
    .update({
      added_by: viewer.userId,
      pipeline_stage: d.stage,
      stage_changed_at: now,
      ...(visited ? { status: 'visited' as const } : {}),
      ...(pastReview ? { accepted_at: now, accepted_by: viewer.userId, zoom_email_dismissed_at: visited ? now : null } : {}),
      ...(inviter ? { referrer_id: inviter.id } : {}),
    })
    .eq('id', id);
  await log(db, id, viewer.userId, 'note', `Added by hand to ${guestStageLabels[d.stage]}${d.note ? `: ${d.note}` : ''}`);
  refresh();
  return { status: 'success', message: `${d.firstName} ${d.lastName} was added to ${guestStageLabels[d.stage]}. No email was sent.` };
}

// --- Panel interview ------------------------------------------------------------------------------------------------

const panelSchema = z
  .object({
    guestId: z.uuid(),
    panelists: z.array(z.uuid()).length(3, 'Choose three different people.'),
    times: z.array(z.string()).min(1, 'Add at least one time.').max(8, 'Eight times at most.'),
    minutes: z.coerce.number().int().min(10).max(180),
    format: z.enum(['zoom', 'phone', 'in_person']),
    location: optional(300),
    notify: z.boolean(),
  })
  .refine((v) => new Set(v.panelists).size === 3, { message: 'Choose three different people.', path: ['panelists'] });

async function panelNames(ids: string[]) {
  const db = await createClient();
  const { data } = await db.from('profiles').select('id, first_name, last_name').in('id', ids);
  const byId = new Map((data ?? []).map((p) => [p.id, `${p.first_name} ${p.last_name}`]));
  return ids.map((i) => byId.get(i) ?? 'Former member');
}

async function emailPanelists(interviewId: string, askedBy: string) {
  const db = createAdminClient();
  if (!db) return;
  const { data: iv } = await db
    .from('panel_interviews')
    .select('id, panelist_ids, guest:guest_requests(first_name, last_name, business_name), panel_interview_slots(starts_at)')
    .eq('id', interviewId)
    .maybeSingle();
  if (!iv) return;
  const guest = (Array.isArray(iv.guest) ? iv.guest[0] : iv.guest) as { first_name: string; last_name: string; business_name: string | null } | null;
  if (!guest) return;
  const people = await loadRecipients(iv.panelist_ids);
  const names = iv.panelist_ids
    .map((i) => people.get(i))
    .filter((r) => !!r)
    .map((r) => `${r!.firstName} ${r!.lastName}`);
  const times = [...(iv.panel_interview_slots ?? [])]
    .map((s) => s.starts_at)
    .sort()
    .map((t) => formatSlot(new Date(t)));
  for (const r of people.values()) {
    await deliver({
      kind: 'panel_availability',
      dedupeKey: `${iv.id}:${times.length}`,
      to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
      email: T.panelAvailabilityEmail({
        siteUrl: siteUrl(),
        toFirstName: r.firstName,
        guestName: `${guest.first_name} ${guest.last_name}`,
        guestBusiness: guest.business_name,
        askedBy,
        panel: names.filter((n) => n !== `${r.firstName} ${r.lastName}`),
        times,
        link: `${siteUrl()}/admin/panel/${iv.id}`,
      }),
    });
  }
}

/**
 * Not offered on the guest list any more (owner, 2026-12-05: the three interviews are separate, there are no panel
 * interviews); the scheduler is kept here unused.
 * Schedule Panel Interview: three people from Management and a few times that might work. Each panelist marks which
 * times they can make on the interview's page; the time that works for all three is then confirmed. Asking the panelists
 * by email is ticked in the pop-up (it goes to Management, never to the guest).
 */
export async function schedulePanel(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const raw = {
    guestId: formData.get('guestId'),
    panelists: formData.getAll('panelist').map(String).filter(Boolean),
    times: formData.getAll('time').map(String).filter(Boolean),
    minutes: formData.get('minutes') ?? 30,
    format: formData.get('format') ?? 'zoom',
    location: String(formData.get('location') ?? ''),
    notify: formData.get('notify') === 'on',
  };
  const parsed = panelSchema.safeParse(raw);
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const d = parsed.data;
  const isoTimes = [...new Set(d.times.map(pacificLocalToIso))];
  if (isoTimes.some((t) => !t)) return { status: 'error', message: 'One of the times is not a real date and time.' };
  if (isoTimes.some((t) => t! < new Date().toISOString())) return { status: 'error', message: 'Times must be in the future.' };
  const db = await createClient();
  const { data: existing } = await db.from('panel_interviews').select('id').eq('guest_id', d.guestId).maybeSingle();
  if (existing) return { status: 'error', message: 'This guest already has a panel interview. Open it to change the times.' };
  const { data: iv, error } = await db
    .from('panel_interviews')
    .insert({ guest_id: d.guestId, panelist_ids: d.panelists, duration_minutes: d.minutes, format: d.format, location: d.location, created_by: viewer.userId })
    .select('id')
    .single();
  if (error || !iv) return { status: 'error', message: GENERIC };
  const { error: slotErr } = await db
    .from('panel_interview_slots')
    .insert(isoTimes.map((t) => ({ interview_id: iv.id, starts_at: t!, added_by: viewer.userId })));
  if (slotErr) {
    await db.from('panel_interviews').delete().eq('id', iv.id);
    return { status: 'error', message: GENERIC };
  }
  await advanceGuest(db, d.guestId, 'interview');
  const names = await panelNames(d.panelists);
  await log(db, d.guestId, viewer.userId, 'interview', `Panel: ${names.join(', ')}; ${isoTimes.length} time${isoTimes.length === 1 ? '' : 's'} proposed`);
  const askedBy = `${viewer.profile.first_name} ${viewer.profile.last_name}`;
  if (d.notify) after(() => safely('panel availability', () => emailPanelists(iv.id, askedBy)));
  refresh();
  revalidatePath(`/admin/panel/${iv.id}`);
  return {
    status: 'success',
    message: d.notify ? 'Panel interview started. The three panelists were asked to mark their times.' : 'Panel interview started.',
    values: { interviewId: iv.id },
  };
}

/** A panelist marks whether they can make a proposed time. */
export async function answerPanelSlot(formData: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const slotId = idOf(formData, 'slotId');
  const answer = z.enum(['yes', 'maybe', 'no']).safeParse(formData.get('answer'));
  if (!slotId || !answer.success) return;
  const db = await createClient();
  const { data: slot } = await db.from('panel_interview_slots').select('interview_id, panel_interviews(panelist_ids)').eq('id', slotId).maybeSingle();
  const iv = (Array.isArray(slot?.panel_interviews) ? slot?.panel_interviews[0] : slot?.panel_interviews) as { panelist_ids: string[] } | null | undefined;
  if (!slot || !iv?.panelist_ids.includes(viewer.userId)) return;
  await db
    .from('panel_interview_answers')
    .upsert({ slot_id: slotId, profile_id: viewer.userId, answer: answer.data, updated_at: new Date().toISOString() }, { onConflict: 'slot_id,profile_id' });
  revalidatePath(`/admin/panel/${slot.interview_id}`);
  refresh();
}

/** Anyone on Management adds another time to choose from (for example when none works for all three). */
export async function addPanelSlot(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData, 'interviewId');
  const iso = pacificLocalToIso(String(formData.get('time') ?? ''));
  if (!id) return { status: 'error', message: GENERIC };
  if (!iso) return { status: 'error', message: 'Choose a date and time.' };
  if (iso < new Date().toISOString()) return { status: 'error', message: 'The time must be in the future.' };
  const db = await createClient();
  const { error } = await db.from('panel_interview_slots').insert({ interview_id: id, starts_at: iso, added_by: viewer.userId });
  if (error) return { status: 'error', message: /duplicate/i.test(error.message) ? 'That time is already on the list.' : GENERIC };
  revalidatePath(`/admin/panel/${id}`);
  refresh();
  return { status: 'success', message: `Added ${formatSlot(new Date(iso))}.` };
}

/** Remove a proposed time (and its answers). */
export async function removePanelSlot(formData: FormData): Promise<void> {
  await requireAdmin();
  const slotId = idOf(formData, 'slotId');
  const id = idOf(formData, 'interviewId');
  if (!slotId || !id) return;
  const db = await createClient();
  await db.from('panel_interview_slots').delete().eq('id', slotId).eq('interview_id', id);
  revalidatePath(`/admin/panel/${id}`);
  refresh();
}

/** Confirm a time: the interview is scheduled. No email yet: the pop-up then asks whether to email the guest. */
export async function confirmPanelSlot(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData, 'interviewId');
  const slotId = idOf(formData, 'slotId');
  if (!id || !slotId) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data: slot } = await db.from('panel_interview_slots').select('starts_at').eq('id', slotId).eq('interview_id', id).maybeSingle();
  if (!slot) return { status: 'error', message: GENERIC };
  const { data: iv, error } = await db
    .from('panel_interviews')
    .update({ status: 'scheduled', scheduled_at: slot.starts_at, confirmed_by: viewer.userId, guest_emailed_at: null, guest_email_dismissed_at: null })
    .eq('id', id)
    .select('guest_id')
    .single();
  if (error || !iv) return { status: 'error', message: GENERIC };
  const when = formatSlot(new Date(slot.starts_at));
  await log(db, iv.guest_id, viewer.userId, 'interview', `Set for ${when}`);
  tell(iv.guest_id, `Panel interview set for ${when} (Pacific time).`, viewer.userId);
  revalidatePath(`/admin/panel/${id}`);
  refresh();
  return { status: 'success', message: `Interview set for ${when}.`, values: { ask: 'panel_email', interviewId: id } };
}

/** Change the time: back to choosing (the answers are kept). */
export async function reopenPanelScheduling(formData: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const id = idOf(formData, 'interviewId');
  if (!id) return;
  const db = await createClient();
  const { data: iv } = await db
    .from('panel_interviews')
    .update({ status: 'scheduling', scheduled_at: null, confirmed_by: null, guest_emailed_at: null, guest_email_dismissed_at: null })
    .eq('id', id)
    .select('guest_id')
    .single();
  if (iv) await log(db, iv.guest_id, viewer.userId, 'interview', 'Time changed: choosing again');
  revalidatePath(`/admin/panel/${id}`);
  refresh();
}

/** Cancel the panel interview altogether (to choose other people). The guest stays in Panel Interview. */
export async function cancelPanel(formData: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const id = idOf(formData, 'interviewId');
  if (!id) return;
  const db = await createClient();
  const { data: iv } = await db.from('panel_interviews').delete().eq('id', id).select('guest_id').maybeSingle();
  if (iv) await log(db, iv.guest_id, viewer.userId, 'interview', 'Panel interview cancelled');
  refresh();
  redirect('/admin/guests#guests');
}

/** Email the guest their interview time (after the admin confirms), and the panelists too when ticked. */
export async function sendPanelEmails(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData, 'interviewId');
  if (!id) return { status: 'error', message: GENERIC };
  const alsoPanel = formData.get('panelists') === 'on';
  const db = await createClient();
  const { data: iv } = await db
    .from('panel_interviews')
    .select('id, guest_id, panelist_ids, scheduled_at, duration_minutes, format, location, guest:guest_requests(first_name, last_name, email)')
    .eq('id', id)
    .maybeSingle();
  const guest = (Array.isArray(iv?.guest) ? iv?.guest[0] : iv?.guest) as { first_name: string; last_name: string; email: string } | null | undefined;
  if (!iv || !iv.scheduled_at || !guest) return { status: 'error', message: GENERIC };
  const when = formatSlot(new Date(iv.scheduled_at));
  const panel = await panelNames(iv.panelist_ids);
  const r = await deliver({
    kind: 'panel_interview',
    dedupeKey: `${iv.id}:${iv.scheduled_at}`,
    to: { email: guest.email, name: `${guest.first_name} ${guest.last_name}` },
    email: T.panelInterviewGuestEmail({
      siteUrl: siteUrl(),
      firstName: guest.first_name,
      when,
      minutes: iv.duration_minutes,
      format: iv.format,
      location: iv.location,
      panel,
    }),
  });
  if (r === 'skipped') return { status: 'error', message: 'Email is not set up yet.' };
  if (r === 'failed') return { status: 'error', message: 'Could not send. Try again.' };
  await db.from('panel_interviews').update({ guest_emailed_at: new Date().toISOString() }).eq('id', id);
  await log(db, iv.guest_id, viewer.userId, 'interview', `Time emailed to the guest (${when})`);
  if (alsoPanel) {
    const people = await loadRecipients(iv.panelist_ids);
    after(() =>
      safely('panel confirmed', async () => {
        for (const p of people.values()) {
          await deliver({
            kind: 'panel_confirmed',
            dedupeKey: `${iv.id}:${iv.scheduled_at}`,
            to: { email: p.email, name: `${p.firstName} ${p.lastName}`, profileId: p.id },
            email: T.panelConfirmedEmail({
              siteUrl: siteUrl(),
              toFirstName: p.firstName,
              guestName: `${guest.first_name} ${guest.last_name}`,
              when,
              minutes: iv.duration_minutes,
              format: iv.format,
              location: iv.location,
              panel,
              link: `${siteUrl()}/admin/panel/${iv.id}`,
            }),
          });
        }
      }),
    );
  }
  revalidatePath(`/admin/panel/${id}`);
  refresh();
  return {
    status: 'success',
    message: r === 'duplicate' ? 'Already emailed for this time.' : `Emailed ${guest.first_name}${alsoPanel ? ' and the panel' : ''}.`,
  };
}

/** "Not needed" for the interview-time email (told them by phone), or bring the reminder back. */
export async function dismissPanelEmail(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = idOf(formData, 'interviewId');
  if (!id) return;
  const db = await createClient();
  await db
    .from('panel_interviews')
    .update({ guest_email_dismissed_at: formData.get('undo') === '1' ? null : new Date().toISOString() })
    .eq('id', id);
  revalidatePath(`/admin/panel/${id}`);
  refresh();
}

// --- Interviews: three interviewers, each with Interview Done and Approve / Disapprove (owner, 2026-12-05) ------------

const seatOf = (formData: FormData) => {
  const r = z.coerce.number().int().min(1).max(3).safeParse(formData.get('seat'));
  return r.success ? r.data : null;
};

type Db = Awaited<ReturnType<typeof createClient>>;

async function interviewRows(db: Db, guestId: string) {
  const { data } = await db.from('guest_interviews').select('seat, interviewer_id, done_at, decision, comment').eq('guest_id', guestId);
  return data ?? [];
}

async function profileName(db: Db, id: string | null) {
  if (!id) return 'Former member';
  const { data } = await db.from('profiles').select('first_name, last_name').eq('id', id).maybeSingle();
  return data ? `${data.first_name} ${data.last_name}` : 'Former member';
}

/**
 * The guest's "interviews passed" mark follows the seats (owner, 2026-12-08): set when two interviews are done and
 * approved, cleared otherwise. Passing takes them to Voting.
 */
async function syncInterviewsDone(db: Db, guestId: string) {
  const rows = await interviewRows(db, guestId);
  const allDone = interviewsPassed(rows);
  const { data: g } = await db.from('guest_requests').select('one_on_ones_done_at').eq('id', guestId).maybeSingle();
  if (!g || !!g.one_on_ones_done_at === allDone) return allDone;
  await db
    .from('guest_requests')
    .update({ one_on_ones_done_at: allDone ? new Date().toISOString() : null })
    .eq('id', guestId);
  return allDone;
}

/** Interviewer dropdown: who holds one of the guest's three interviews (anyone on the Management list), or nobody. */
export async function setInterviewer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const guestId = idOf(formData, 'guestId');
  const seat = seatOf(formData);
  const raw = String(formData.get('interviewerId') ?? '');
  const interviewerId = raw ? idOf(formData, 'interviewerId') : null;
  if (!guestId || !seat || (raw && !interviewerId)) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data: g } = await db.from('guest_requests').select('pipeline_stage, declined_at').eq('id', guestId).maybeSingle();
  if (!g) return { status: 'error', message: GENERIC };
  if (g.declined_at || stageRank(g.pipeline_stage) < stageRank('interview'))
    return { status: 'error', message: 'Interviewers are chosen once the Background Check is approved.' };
  const rows = await interviewRows(db, guestId);
  const mine = rows.find((r) => r.seat === seat);
  if (mine?.done_at) return { status: 'error', message: 'This interview is marked done. Undo that first to change the interviewer.' };
  if ((mine?.interviewer_id ?? null) === interviewerId) return { status: 'success', message: 'Saved.' };
  if (interviewerId) {
    if (rows.some((r) => r.seat !== seat && r.interviewer_id === interviewerId))
      return { status: 'error', message: 'That person is already one of this guest’s interviewers.' };
    const { data: onList } = await db.from('leadership').select('id').eq('profile_id', interviewerId).limit(1);
    if (!onList?.length) return { status: 'error', message: 'Choose someone from the Management list.' };
  }
  const { error } = await db
    .from('guest_interviews')
    .upsert({ guest_id: guestId, seat, interviewer_id: interviewerId, decision: null, decided_at: null, decided_by: null }, { onConflict: 'guest_id,seat' });
  if (error) return { status: 'error', message: GENERIC };
  const name = interviewerId ? await profileName(db, interviewerId) : null;
  await log(db, guestId, viewer.userId, 'interview', name ? `Interviewer ${seat}: ${name}` : `Interviewer ${seat} cleared`);
  if (interviewerId) await advanceGuest(db, guestId, 'interview');
  refresh();
  return { status: 'success', message: name ? `Interviewer ${seat}: ${name}.` : `Interviewer ${seat} cleared.` };
}

/** Interview Done for one interviewer (or undo). When all three are done the guest's interviews are done. */
export async function setInterviewDone(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const guestId = idOf(formData, 'guestId');
  const seat = seatOf(formData);
  if (!guestId || !seat) return { status: 'error', message: GENERIC };
  const done = formData.get('done') === 'true';
  const db = await createClient();
  const mine = (await interviewRows(db, guestId)).find((r) => r.seat === seat);
  if (!mine?.interviewer_id && done) return { status: 'error', message: 'Choose the interviewer first.' };
  if (!mine) return { status: 'error', message: GENERIC };
  if (!done && mine.decision) return { status: 'error', message: 'Press “Change” on the decision first.' };
  const { error } = await db
    .from('guest_interviews')
    .update(done ? { done_at: new Date().toISOString(), done_by: viewer.userId } : { done_at: null, done_by: null })
    .eq('guest_id', guestId)
    .eq('seat', seat);
  if (error) return { status: 'error', message: GENERIC };
  const name = await profileName(db, mine.interviewer_id);
  await log(db, guestId, viewer.userId, 'interview', `Interview ${seat} (${name}): ${done ? 'done' : 'not done yet'}`);
  await syncInterviewsDone(db, guestId);
  tell(guestId, `Interview ${seat} with ${name}: ${done ? 'done' : 'marked as not done yet'}.`, viewer.userId);
  refresh();
  return { status: 'success', message: done ? 'Interview done. Now choose Approve or Disapprove.' : 'Marked as not done yet.' };
}

/** Approve or Disapprove for one interviewer, saved with the Confirm button; an empty decision takes it back ("Change"). */
export async function setInterviewDecision(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const guestId = idOf(formData, 'guestId');
  const seat = seatOf(formData);
  const parsed = z.enum(['approve', 'disapprove', '']).safeParse(String(formData.get('decision') ?? ''));
  if (!guestId || !seat || !parsed.success) return { status: 'error', message: GENERIC };
  const decision = parsed.data || null;
  const db = await createClient();
  const mine = (await interviewRows(db, guestId)).find((r) => r.seat === seat);
  if (!mine) return { status: 'error', message: decision ? 'Choose the interviewer first.' : GENERIC };
  if (decision && !mine.done_at) return { status: 'error', message: 'Press Interview Done first.' };
  const { error } = await db
    .from('guest_interviews')
    .update(decision ? { decision, decided_at: new Date().toISOString(), decided_by: viewer.userId } : { decision: null, decided_at: null, decided_by: null })
    .eq('guest_id', guestId)
    .eq('seat', seat);
  if (error) return { status: 'error', message: GENERIC };
  const name = await profileName(db, mine.interviewer_id);
  const word = decision === 'approve' ? 'Approved' : decision === 'disapprove' ? 'Disapproved' : null;
  await log(db, guestId, viewer.userId, 'interview', `Interviewer ${seat} (${name}): ${word ? word.toLowerCase() : 'decision taken back'}`);
  const { data: before } = await db.from('guest_requests').select('one_on_ones_done_at').eq('id', guestId).maybeSingle();
  const passed = await syncInterviewsDone(db, guestId);
  const nowPassed = passed && !before?.one_on_ones_done_at;
  tell(
    guestId,
    nowPassed
      ? `Interview ${seat} (${name}): ${word?.toLowerCase()}. Two interviews are done and approved. Next: Voting by Management.`
      : `Interview ${seat} (${name}): ${word ? word.toLowerCase() : 'decision taken back'}.`,
    viewer.userId,
  );
  refresh();
  return {
    status: 'success',
    message: nowPassed ? `${word} by ${name}. Two interviews approved: on to Voting.` : word ? `${word} by ${name}.` : 'Decision taken back.',
  };
}

const commentSchema = z.object({
  guestId: z.uuid(),
  seat: z.coerce.number().int().min(1).max(3),
  comment: z.string().trim().max(2000, 'Comment: 2000 characters at most.'),
});

/** The interviewer's comments on one interview (owner, 2026-12-08). Saved with its own button; no email. */
export async function setInterviewComment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = commentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const { guestId, seat, comment } = parsed.data;
  const db = await createClient();
  const mine = (await interviewRows(db, guestId)).find((r) => r.seat === seat);
  if (!mine?.interviewer_id) return { status: 'error', message: 'Choose the interviewer first.' };
  const { error } = await db
    .from('guest_interviews')
    .update({ comment: comment || null })
    .eq('guest_id', guestId)
    .eq('seat', seat);
  if (error) return { status: 'error', message: GENERIC };
  await log(db, guestId, viewer.userId, 'interview', `Interview ${seat}: comments ${comment ? 'saved' : 'cleared'}`);
  refresh();
  return { status: 'success', message: 'Comments saved.' };
}

// --- Background Check (owner, 2026-12-08) ---------------------------------------------------------------------------

async function backgroundGuest(db: Db, guestId: string) {
  const { data } = await db.from('guest_requests').select('pipeline_stage, declined_at, background_decision').eq('id', guestId).maybeSingle();
  return data;
}

const itemSchema = z.object({
  guestId: z.uuid(),
  item: z.string().refine(isBackgroundItem),
  checked: z.enum(['true', 'false']),
  note: z.string().trim().max(1000, 'Note: 1000 characters at most.').optional(),
});

/** Tick (or untick) one Background Check item, with an optional note. The admin's name and the time are saved. */
export async function setBackgroundItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = itemSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const { guestId, item, checked, note } = parsed.data;
  const db = await createClient();
  const g = await backgroundGuest(db, guestId);
  if (!g || g.declined_at) return { status: 'error', message: GENERIC };
  if (stageRank(g.pipeline_stage) < stageRank('application_done')) return { status: 'error', message: 'Their application form is not back yet.' };
  if (g.background_decision === 'approve') return { status: 'error', message: 'The Background Check is approved. Press “Change” first.' };
  const label = BACKGROUND_ITEMS.find((i) => i.key === item)!.label;
  if (checked === 'true') {
    const { error } = await db
      .from('guest_background_checks')
      .upsert(
        { guest_id: guestId, item, checked_at: new Date().toISOString(), checked_by: viewer.userId, note: note || null },
        { onConflict: 'guest_id,item' },
      );
    if (error) return { status: 'error', message: GENERIC };
    await log(db, guestId, viewer.userId, 'note', `Background Check: ${label} checked${note ? ` (${note.slice(0, 200)})` : ''}`);
  } else {
    const { error } = await db.from('guest_background_checks').delete().eq('guest_id', guestId).eq('item', item);
    if (error) return { status: 'error', message: GENERIC };
    await log(db, guestId, viewer.userId, 'note', `Background Check: ${label} unticked`);
  }
  refresh();
  return { status: 'success', message: checked === 'true' ? `${label}: checked.` : `${label}: unticked.` };
}

// --- Background Check files (owner, 2026-12-09) --------------------------------------------------------------------
// The browser uploads the file straight to the private "background-files" bucket (admins only), then calls
// addBackgroundFile to record it. A link (for example to a file in the team's Google Drive) is recorded the same way.
// Files can be added and removed at any time after the application form is back, even once the check is approved.

const fileItem = z
  .string()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || isBackgroundItem(v), 'Unknown checklist item.');

const fileSchema = z.object({
  guestId: z.uuid(),
  item: fileItem,
  path: z.string().max(300),
  fileName: z.string().trim().min(1, 'Choose a file.').max(200),
  size: z.coerce.number().int().min(1, 'That file is empty.').max(BACKGROUND_FILE_MAX_BYTES, 'That file is over 20 MB. Please use a smaller file.'),
});

const linkSchema = z.object({
  guestId: z.uuid(),
  item: fileItem,
  url: z
    .string()
    .trim()
    .max(2000, 'That link is too long.')
    .refine((v) => /^https:\/\/[^\s]+\.[^\s]+/i.test(v), 'Paste a full link starting with https://'),
  title: z.string().trim().max(200, 'Name: 200 characters at most.').optional(),
});

/** Where an attachment goes, for the guest's history: "Yelp reviews" or "Findings". */
const attachedTo = (item: string | null) => (item ? (BACKGROUND_ITEMS.find((i) => i.key === item)?.label ?? item) : 'Findings');

async function backgroundOpen(db: Db, guestId: string): Promise<string | null> {
  const g = await backgroundGuest(db, guestId);
  if (!g) return GENERIC;
  if (stageRank(g.pipeline_stage) < stageRank('application_done')) return 'Their application form is not back yet.';
  return null;
}

/** Records a file the browser has just uploaded for a guest's Background Check. */
export async function addBackgroundFile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = fileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const { guestId, item, path, fileName, size } = parsed.data;
  if (!isBackgroundFilePath(path, guestId)) return { status: 'error', message: 'Use a screenshot, photo, PDF or Word file.' };
  const db = await createClient();
  const closed = await backgroundOpen(db, guestId);
  if (closed) {
    await db.storage.from('background-files').remove([path]);
    return { status: 'error', message: closed };
  }
  const ext = path.split('.').pop()!.toLowerCase();
  const { error } = await db.from('guest_background_files').insert({
    guest_id: guestId,
    item,
    title: fileName.replace(/[\\/:*?"<>|]+/g, '-'),
    storage_path: path,
    content_type: BACKGROUND_FILE_TYPES[ext],
    size_bytes: size,
    created_by: viewer.userId,
  });
  if (error) {
    await db.storage.from('background-files').remove([path]);
    return { status: 'error', message: GENERIC };
  }
  await log(db, guestId, viewer.userId, 'note', `Background Check: file added to ${attachedTo(item)} (${fileName.slice(0, 120)})`);
  refresh();
  return { status: 'success', message: `Added “${fileName}” to ${attachedTo(item)}.` };
}

/** Adds a link (for example a file in the team's Google Drive folder) to a guest's Background Check. */
export async function addBackgroundLink(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = linkSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const { guestId, item, url, title } = parsed.data;
  const db = await createClient();
  const closed = await backgroundOpen(db, guestId);
  if (closed) return { status: 'error', message: closed };
  const name = title || (/drive\.google\.com|docs\.google\.com/i.test(url) ? 'Google Drive file' : url.replace(/^https:\/\//i, '').slice(0, 200));
  const { error } = await db.from('guest_background_files').insert({ guest_id: guestId, item, title: name, url, created_by: viewer.userId });
  if (error) return { status: 'error', message: GENERIC };
  await log(db, guestId, viewer.userId, 'note', `Background Check: link added to ${attachedTo(item)} (${name.slice(0, 120)})`);
  refresh();
  return { status: 'success', message: `Added the link to ${attachedTo(item)}.` };
}

/** Removes a file (from storage too) or a link from a guest's Background Check. */
export async function removeBackgroundFile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data, error } = await db.from('guest_background_files').delete().eq('id', id).select('guest_id, item, title, storage_path').maybeSingle();
  if (error || !data) return { status: 'error', message: GENERIC };
  if (data.storage_path) await db.storage.from('background-files').remove([data.storage_path]);
  await log(db, data.guest_id, viewer.userId, 'note', `Background Check: removed “${data.title.slice(0, 120)}” from ${attachedTo(data.item)}`);
  refresh();
  return { status: 'success', message: `Removed “${data.title}”.` };
}

const notesSchema = z.object({ guestId: z.uuid(), notes: z.string().trim().max(4000, 'Findings: 4000 characters at most.') });

/** The Background Check's findings box. */
export async function saveBackgroundNotes(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = notesSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const db = await createClient();
  const { error } = await db
    .from('guest_requests')
    .update({ background_notes: parsed.data.notes || null })
    .eq('id', parsed.data.guestId);
  if (error) return { status: 'error', message: GENERIC };
  await log(db, parsed.data.guestId, viewer.userId, 'note', 'Background Check: findings saved');
  refresh();
  return { status: 'success', message: 'Findings saved.' };
}

/**
 * Background Check: Approve (every item ticked) moves the guest on to the Interviews; Disapprove keeps them here with
 * a reminder to call them. An empty decision takes it back ("Change"). The Membership Committee is told. No email to
 * the guest.
 */
export async function setBackgroundDecision(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const guestId = idOf(formData, 'guestId');
  const parsed = z.enum(['approve', 'disapprove', '']).safeParse(String(formData.get('decision') ?? ''));
  if (!guestId || !parsed.success) return { status: 'error', message: GENERIC };
  const decision = parsed.data || null;
  const db = await createClient();
  const g = await backgroundGuest(db, guestId);
  if (!g || g.declined_at) return { status: 'error', message: GENERIC };
  if (g.pipeline_stage !== 'application_done')
    return {
      status: 'error',
      message:
        stageRank(g.pipeline_stage) < stageRank('application_done')
          ? 'Their application form is not back yet.'
          : 'Use Undo to move them back to the Background Check first.',
    };
  if (decision === 'approve') {
    const { data: ticked } = await db.from('guest_background_checks').select('item').eq('guest_id', guestId);
    const missing = BACKGROUND_ITEMS.filter((i) => !(ticked ?? []).some((t) => t.item === i.key));
    if (missing.length) return { status: 'error', message: `Tick every item first. Still to check: ${missing.map((m) => m.label).join(', ')}.` };
  }
  const now = new Date().toISOString();
  const { error } = await db
    .from('guest_requests')
    .update({ background_decision: decision, background_decided_at: decision ? now : null, background_decided_by: decision ? viewer.userId : null })
    .eq('id', guestId);
  if (error) return { status: 'error', message: GENERIC };
  if (decision === 'approve') {
    await advanceGuest(db, guestId, 'interview');
    await log(db, guestId, viewer.userId, 'stage', 'interview');
    tell(guestId, 'Background Check: APPROVED. Next: the Interviews.', viewer.userId);
  } else {
    await log(db, guestId, viewer.userId, 'note', decision ? 'Background Check: not approved' : 'Background Check: decision taken back');
    if (decision) tell(guestId, 'Background Check: NOT APPROVED. No email was sent to them: someone needs to call them.', viewer.userId);
  }
  refresh();
  return {
    status: 'success',
    message:
      decision === 'approve'
        ? 'Background Check approved. Next: the Interviews.'
        : decision
          ? 'Background Check not approved. No email was sent: please call them.'
          : 'Decision taken back.',
  };
}

// --- Archive (owner, 2026-12-08) ------------------------------------------------------------------------------------

/** Put a past guest away from the guest list, or bring them back. Nothing else changes; no email. */
export async function archiveGuest(formData: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return;
  const undo = formData.get('undo') === '1';
  const db = await createClient();
  await db
    .from('guest_requests')
    .update(undo ? { archived_at: null, archived_by: null } : { archived_at: new Date().toISOString(), archived_by: viewer.userId })
    .eq('id', id);
  await log(db, id, viewer.userId, 'note', undo ? 'Brought back from the archive' : 'Archived');
  refresh();
}

// --- Membership -----------------------------------------------------------------------------------------------------

/** The guest's application account (matched by email) and its status. */
async function applicantOf(db: Awaited<ReturnType<typeof createClient>>, guestId: string) {
  const { data: g } = await db.from('guest_requests').select('email, first_name, last_name').eq('id', guestId).maybeSingle();
  if (!g) return null;
  const { data: c } = await db
    .from('member_contacts')
    .select('profile_id, profile:profiles(status)')
    .ilike('email', g.email.replace(/[\\%_]/g, '\\$&'))
    .limit(1)
    .maybeSingle();
  const p = (Array.isArray(c?.profile) ? c?.profile[0] : c?.profile) as { status: string } | null | undefined;
  return { guest: g, profileId: c?.profile_id ?? null, status: p?.status ?? null };
}

/**
 * Their application that came on paper or as a PDF (owner, 2026-12-05), as the sign-up trigger reads it, so the new
 * account gets the same application record as one filled in online.
 */
async function paperApplication(db: Db, guestId: string) {
  const { data } = await db.from('guest_applications').select('*').eq('guest_id', guestId).maybeSingle();
  return data;
}

/**
 * Makes the website account for a guest approved at the Membership Approval whose application came on paper (they have no
 * account yet). No password: the approval email asks them to choose one. Needs the server key.
 */
async function createMemberAccount(guestId: string): Promise<{ id: string } | { error: string }> {
  const admin = createAdminClient();
  if (!admin) return { error: 'This needs the server key. Please try again later.' };
  const { data: g } = await admin.from('guest_requests').select('first_name, last_name, email, phone, website, business_name').eq('id', guestId).maybeSingle();
  if (!g) return { error: GENERIC };
  const app = await paperApplication(admin as unknown as Db, guestId);
  if (!app) return { error: 'They have no application yet: send them the application form first.' };
  const website = app.website ?? g.website ?? '';
  const created = await admin.auth.admin.createUser({
    email: g.email,
    email_confirm: true,
    user_metadata: {
      first_name: g.first_name,
      last_name: g.last_name,
      business_name: g.business_name ?? '',
      phone: app.business_phone ?? g.phone ?? '',
      website: /^https?:\/\//i.test(website) ? website : website ? `https://${website}` : '',
      agreed_commitments: 'true',
      application: {
        business_phone: app.business_phone,
        business_address: app.business_address,
        years_in_business: app.years_in_business,
        product_service: app.product_service,
        credentials: app.credentials,
        networking_groups: app.networking_groups,
        references: app.references,
        signature_name: app.signature_name,
      },
    },
  });
  if (created.error && /registered|exists/i.test(created.error.message))
    return { error: 'This email already has an account on the website. Approve them from Pending applications, or ask Support.' };
  const id = created.data.user?.id;
  if (created.error || !id) return { error: GENERIC };
  return { id };
}

/**
 * Membership Approval (owner, 2026-12-05; a step of its own after Voting since 2026-12-09). Makes them a member (and,
 * for a paper application, makes their account first). No email: the pop-up then asks whether to send the "membership
 * approved" (welcome) email.
 */
async function approveMembership(viewer: { userId: string }, id: string): Promise<ActionState> {
  const db = await createClient();
  const a = await applicantOf(db, id);
  if (!a) return { status: 'error', message: GENERIC };
  let profileId = a.profileId;
  let made = false;
  if (!profileId) {
    const r = await createMemberAccount(id);
    if ('error' in r) return { status: 'error', message: r.error };
    profileId = r.id;
    made = true;
  }
  const { data, error } = await db.from('profiles').update({ status: 'approved' }).eq('id', profileId).select('id');
  if (error && /category is full/.test(error.message))
    return { status: 'error', message: 'Their category is full. Raise its seats under “Category seats”, or ask them to pick another category.' };
  if (error || !data?.length) return { status: 'error', message: GENERIC };
  await db.from('guest_requests').update({ membership_declined_at: null, membership_declined_by: null, membership_called_at: null }).eq('id', id);
  await log(db, id, viewer.userId, 'note', made ? 'Membership approved (member account made from their paper application)' : 'Membership approved');
  tell(id, 'Membership APPROVED. They are now a member. Next: the welcome (“membership approved”) email to them.', viewer.userId);
  // Onboarding row and the members' newsletter list (not an email to them); the email waits for the confirm.
  const admin = createAdminClient();
  if (admin) await admin.from('member_onboarding').upsert({ profile_id: profileId }, { onConflict: 'profile_id', ignoreDuplicates: true });
  revalidatePath('/members');
  refresh();
  return { status: 'success', message: 'Membership approved. They are now a member.', values: { ask: 'welcome' } };
}

/**
 * Membership Approval (owner, 2026-12-09): after the vote approves a guest, someone presses Approve membership. It
 * makes them a member, then the pop-up asks about the welcome email.
 */
export async function approveVotedMembership(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data: g } = await db
    .from('guest_requests')
    .select('pipeline_stage, status, declined_at, one_on_ones_done_at, membership_declined_at')
    .eq('id', id)
    .maybeSingle();
  if (!g || g.declined_at) return { status: 'error', message: GENERIC };
  if (g.status === 'joined' || g.pipeline_stage === 'approved') return { status: 'error', message: 'They are already a member.' };
  if (g.pipeline_stage !== 'interview' || !g.one_on_ones_done_at || g.membership_declined_at || (await votingResult(db, id)) !== 'approve')
    return { status: 'error', message: 'Membership Approval opens once the vote has approved them.' };
  return approveMembership(viewer, id);
}

/** Send the "membership approved" (welcome) email after the admin confirms. It also adds them to the newsletter list. */
export async function sendWelcomeEmail(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const a = await applicantOf(db, id);
  if (!a?.profileId || a.status !== 'approved') return { status: 'error', message: 'Approve their membership first.' };
  const people = await loadRecipients([a.profileId]);
  const r = people.get(a.profileId);
  if (!r) return { status: 'error', message: GENERIC };
  // A paper application means the site made their account at the vote: they choose a password first.
  const newAccount = !!(await paperApplication(db, id)) && !(await hasSignedIn(a.profileId));
  const sent = await deliver({
    kind: 'welcome',
    dedupeKey: a.profileId,
    to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
    email: T.welcomeEmail({ siteUrl: siteUrl(), firstName: r.firstName, newAccount }),
  });
  if (sent === 'skipped') return { status: 'error', message: 'Email is not set up yet.' };
  if (sent === 'failed') return { status: 'error', message: 'Could not send. Try again.' };
  const pid = a.profileId;
  after(() => safely('member status', () => onMemberStatus(pid, 'approved')));
  await log(db, id, viewer.userId, 'note', 'Membership approved email sent');
  if (sent === 'sent') tell(id, 'The “membership approved” email was sent to them.', viewer.userId);
  refresh();
  return {
    status: 'success',
    message: sent === 'duplicate' ? 'The membership approved email was already sent.' : 'Membership approved email sent.',
    values: { ask: 'announce', profileId: a.profileId },
  };
}

/** Whether a member has ever logged in (an account made at the Membership Approval has not). */
async function hasSignedIn(profileId: string): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return true;
  const { data } = await admin.auth.admin.getUserById(profileId);
  return !!data.user?.last_sign_in_at;
}

/** "Not needed" for the welcome email, or bring the reminder back. */
export async function dismissWelcomeEmail(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = idOf(formData);
  if (!id) return;
  const db = await createClient();
  await db
    .from('guest_requests')
    .update({ welcome_email_dismissed_at: formData.get('undo') === '1' ? null : new Date().toISOString() })
    .eq('id', id);
  refresh();
}

/** Voting: Disapprove by majority. No email goes out; a reminder to call them shows with their phone number. */
async function declineMembership(viewer: { userId: string }, id: string): Promise<ActionState> {
  const db = await createClient();
  const a = await applicantOf(db, id);
  if (a?.profileId && a.status === 'pending') {
    await db.from('profiles').update({ status: 'declined' }).eq('id', a.profileId);
    const pid = a.profileId;
    after(() => safely('member status', () => onMemberStatus(pid, 'declined')));
  }
  const { data, error } = await db
    .from('guest_requests')
    .update({ membership_declined_at: new Date().toISOString(), membership_declined_by: viewer.userId, membership_called_at: null })
    .eq('id', id)
    .select('phone');
  if (error || !data?.length) return { status: 'error', message: GENERIC };
  await log(db, id, viewer.userId, 'declined', 'Voting: disapproved by majority. Call them');
  const phone = data[0]?.phone;
  tell(
    id,
    `Voting: DISAPPROVED by the majority of Management. No email was sent to them: someone needs to call them${phone ? ` on ${phone}` : ''}.`,
    viewer.userId,
  );
  refresh();
  return { status: 'success', message: `Your vote decided it: disapproved. No email was sent: please call them${phone ? ` on ${phone}` : ''}.` };
}

/** Everyone who votes in Voting (owner, 2026-12-08): the people on the Management list with an admin login. */
async function loadVoters(db: Db): Promise<{ id: string; name: string }[]> {
  const { data } = await db
    .from('leadership')
    .select('sort_order, profile:profiles(id, first_name, last_name, role, status)')
    .not('profile_id', 'is', null)
    .order('sort_order');
  const out: { id: string; name: string }[] = [];
  for (const l of data ?? []) {
    const p = (Array.isArray(l.profile) ? l.profile[0] : l.profile) as {
      id: string;
      first_name: string;
      last_name: string;
      role: string;
      status: string;
    } | null;
    if (p && p.role === 'admin' && p.status === 'approved' && !out.some((x) => x.id === p.id)) out.push({ id: p.id, name: `${p.first_name} ${p.last_name}` });
  }
  return out;
}

/** The result of a guest's vote so far ('approve', 'disapprove' or null), counted over today's Management list. */
async function votingResult(db: Db, id: string): Promise<'approve' | 'disapprove' | null> {
  const [voters, { data: rows }] = await Promise.all([loadVoters(db), db.from('guest_final_votes').select('voter_id, vote').eq('guest_id', id)]);
  return finalVoteTally(voters.map((v) => ({ voterId: v.id, name: v.name, vote: rows?.find((r) => r.voter_id === v.id)?.vote ?? null, at: null }))).result;
}

/**
 * Voting (owner, 2026-12-08; "Final Vote" until 2026-12-09): the admin casts (or changes, or takes back) their own vote.
 * Only people on the Management list vote, and nobody can skip it. The vote that gives one side a majority of everyone
 * who can vote decides: Approve moves them on to the Membership Approval (owner, 2026-12-09: someone then presses
 * Approve membership), Disapprove leaves a reminder to call them.
 */
export async function castFinalVote(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  const parsed = z.enum(['approve', 'disapprove', '']).safeParse(String(formData.get('vote') ?? ''));
  if (!id || !parsed.success) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data: g } = await db
    .from('guest_requests')
    .select('pipeline_stage, status, declined_at, one_on_ones_done_at, membership_declined_at')
    .eq('id', id)
    .maybeSingle();
  if (!g || g.declined_at) return { status: 'error', message: GENERIC };
  if (g.pipeline_stage !== 'interview' || !g.one_on_ones_done_at)
    return { status: 'error', message: 'Voting opens once two interviews are done and approved.' };
  if (g.membership_declined_at || g.status === 'joined') return { status: 'error', message: 'The vote is already decided.' };
  const voters = await loadVoters(db);
  if (!voters.some((v) => v.id === viewer.userId)) return { status: 'error', message: 'Only the people on the Management list vote.' };
  const tallyNow = async () => {
    const { data: rows } = await db.from('guest_final_votes').select('voter_id, vote').eq('guest_id', id);
    return finalVoteTally(voters.map((v) => ({ voterId: v.id, name: v.name, vote: rows?.find((r) => r.voter_id === v.id)?.vote ?? null, at: null })));
  };
  // Owner, 2026-12-09: an approved vote is decided; it waits for the Membership Approval (Undo opens the vote again).
  if ((await tallyNow()).result === 'approve') return { status: 'error', message: 'The vote is already decided: approved.' };
  const vote = parsed.data || null;
  const { error } = vote
    ? await db
        .from('guest_final_votes')
        .upsert({ guest_id: id, voter_id: viewer.userId, vote, voted_at: new Date().toISOString() }, { onConflict: 'guest_id,voter_id' })
    : await db.from('guest_final_votes').delete().eq('guest_id', id).eq('voter_id', viewer.userId);
  if (error) return { status: 'error', message: GENERIC };
  await log(db, id, viewer.userId, 'note', vote ? `Voting: voted to ${vote}` : 'Voting: vote taken back');
  const t = await tallyNow();
  if (vote && t.result === 'approve') {
    await log(db, id, viewer.userId, 'note', 'Voting: approved by majority. Next: Membership Approval');
    tell(id, 'Voting: APPROVED by the majority of Management. Next: the Membership Approval (Approve membership, then the welcome email).', viewer.userId);
    refresh();
    return { status: 'success', message: 'Your vote decided it: approved. Next: press Approve membership in the Membership Approval column.' };
  }
  if (vote && t.result === 'disapprove') return declineMembership(viewer, id);
  const where = `${t.approve} approve, ${t.disapprove} disapprove, ${t.waiting} still to vote (${t.needed} of ${voters.length} decide)`;
  tell(id, `Voting: a vote was ${vote ? 'cast' : 'taken back'}. So far ${where}.`, viewer.userId);
  refresh();
  return {
    status: 'success',
    message: vote ? `Your vote is saved. So far: ${where}.${t.tied ? ' It is a tie.' : ''}` : `Your vote was taken back. So far: ${where}.`,
  };
}

/**
 * "Send Voting Invitation to All Management" (owner, 2026-12-09): once a guest is up for the vote, an admin confirms in
 * a pop-up and everyone on the Management list who votes gets an email asking them to vote. It can be sent again (as a
 * reminder); each send is its own email.
 */
export async function sendVotingInvitation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data: g } = await db
    .from('guest_requests')
    .select('first_name, last_name, business_name, pipeline_stage, status, declined_at, one_on_ones_done_at, membership_declined_at')
    .eq('id', id)
    .maybeSingle();
  if (!g || g.declined_at) return { status: 'error', message: GENERIC };
  if (g.pipeline_stage !== 'interview' || !g.one_on_ones_done_at)
    return { status: 'error', message: 'Voting opens once two interviews are done and approved.' };
  if (g.membership_declined_at || g.status === 'joined' || (await votingResult(db, id))) return { status: 'error', message: 'The vote is already decided.' };
  const voters = await loadVoters(db);
  if (!voters.length) return { status: 'error', message: 'Nobody on the Management list has an admin login yet.' };
  const people = await loadRecipients(voters.map((v) => v.id));
  const { data: me } = await db.from('profiles').select('first_name, last_name').eq('id', viewer.userId).maybeSingle();
  const guestName = `${g.first_name} ${g.last_name}`;
  const key = `${id}:${Date.now()}`;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const v of voters) {
    const r = people.get(v.id);
    if (!r) {
      failed++;
      continue;
    }
    const out = await deliver({
      kind: 'voting_invitation',
      dedupeKey: key,
      to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
      email: T.votingInvitationEmail({
        siteUrl: siteUrl(),
        toFirstName: r.firstName,
        guestName,
        business: g.business_name,
        by: me ? `${me.first_name} ${me.last_name}` : null,
        voters: voters.length,
      }),
    });
    if (out === 'sent' || out === 'duplicate') sent++;
    else if (out === 'skipped') skipped++;
    else failed++;
  }
  if (!sent && skipped) return { status: 'error', message: 'Email is not set up yet.' };
  if (!sent) return { status: 'error', message: 'Could not send. Try again.' };
  await log(db, id, viewer.userId, 'note', `Voting invitation sent to Management (${sent} of ${voters.length})`);
  tell(id, `The voting invitation was emailed to all of Management (${sent} of ${voters.length}).`, viewer.userId);
  refresh();
  return {
    status: 'success',
    message: failed
      ? `Voting invitation sent to ${sent} of ${voters.length}. ${failed} could not be sent: try again later.`
      : `Voting invitation sent to all ${sent} of Management.`,
  };
}

// --- New member announcement (owner, 2026-12-08) ---------------------------------------------------------------------

/** Email every member to welcome a new member, after the admin confirms. Once per new member. */
export async function sendMemberAnnouncement(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const profileId = idOf(formData, 'profileId');
  const guestId = idOf(formData);
  const db = await createClient();
  const pid = profileId ?? (guestId ? (await applicantOf(db, guestId))?.profileId : null);
  if (!pid) return { status: 'error', message: 'Approve their membership first.' };
  const r = await announceNewMember(pid);
  if (r.status === 'not_approved') return { status: 'error', message: 'Approve their membership first.' };
  if (r.status === 'skipped') return { status: 'error', message: 'Email is not set up yet.' };
  if (guestId) {
    await log(db, guestId, viewer.userId, 'note', `New member announcement sent to ${r.sent} members`);
    if (r.sent) tell(guestId, `All members were emailed to welcome them (${r.sent} emails).`, viewer.userId);
  }
  refresh();
  return {
    status: 'success',
    message: r.sent
      ? `Emailed ${r.sent} members.${r.failed ? ` ${r.failed} could not be sent; see Emails.` : ''}`
      : 'Every member was already emailed about them.',
  };
}

/** "Not needed" for the announcement, or bring the reminder back. */
export async function dismissAnnouncement(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = idOf(formData);
  if (!id) return;
  const db = await createClient();
  await db
    .from('guest_requests')
    .update({ announce_dismissed_at: formData.get('undo') === '1' ? null : new Date().toISOString() })
    .eq('id', id);
  refresh();
}

/** "Called them" about the membership decision (or undo). */
export async function markMembershipCalled(formData: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const id = idOf(formData);
  if (!id) return;
  const undo = formData.get('undo') === '1';
  const db = await createClient();
  await db
    .from('guest_requests')
    .update({ membership_called_at: undo ? null : new Date().toISOString() })
    .eq('id', id);
  if (!undo) await log(db, id, viewer.userId, 'note', 'Called them about the membership decision');
  refresh();
}

// --- Pending applications (owner, 2026-11-25: "Approve" asks before the welcome email too) ---------------------------

/** Approve an application from the Pending applications list. No email: the pop-up then asks about the welcome email. */
export async function approveApplicant(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(formData, 'profileId');
  if (!id) return { status: 'error', message: GENERIC };
  const db = await createClient();
  const { data, error } = await db.from('profiles').update({ status: 'approved' }).eq('id', id).eq('status', 'pending').select('id');
  if (error && /category is full/.test(error.message))
    return { status: 'error', message: 'Their category is full. Raise its seats under “Category seats”, or ask them to pick another category.' };
  if (error || !data?.length) return { status: 'error', message: GENERIC };
  const admin = createAdminClient();
  if (admin) await admin.from('member_onboarding').upsert({ profile_id: id }, { onConflict: 'profile_id', ignoreDuplicates: true });
  revalidatePath('/members');
  refresh();
  return { status: 'success', message: 'Membership approved.', values: { ask: 'welcome', profileId: id } };
}

/** Send the welcome email to an approved member (after the admin confirms); also adds them to the newsletter list. */
export async function sendMemberWelcome(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(formData, 'profileId');
  if (!id) return { status: 'error', message: GENERIC };
  const people = await loadRecipients([id]);
  const r = people.get(id);
  if (!r || r.status !== 'approved') return { status: 'error', message: 'Approve their membership first.' };
  const sent = await deliver({
    kind: 'welcome',
    dedupeKey: id,
    to: { email: r.email, name: `${r.firstName} ${r.lastName}`, profileId: r.id },
    email: T.welcomeEmail({ siteUrl: siteUrl(), firstName: r.firstName }),
  });
  if (sent === 'skipped') return { status: 'error', message: 'Email is not set up yet.' };
  if (sent === 'failed') return { status: 'error', message: 'Could not send. Try again.' };
  after(() => safely('member status', () => onMemberStatus(id, 'approved')));
  refresh();
  return {
    status: 'success',
    message: sent === 'duplicate' ? 'The welcome email was already sent.' : 'Welcome email sent.',
    values: { ask: 'announce', profileId: id },
  };
}
