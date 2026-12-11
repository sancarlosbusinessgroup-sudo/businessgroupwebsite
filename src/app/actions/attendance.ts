'use server';

// Attendance (Phase D): import from Zoom, sort out the review list, and take or correct attendance by hand.
// Admins only (requireAdmin + RLS is_admin() on every table written here).

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { type ActionState } from '@/lib/validation';
import { importZoomAttendance } from '@/lib/zoom-import';

const GENERIC = 'Something went wrong. Please try again.';

function done(meetingId: string) {
  revalidatePath('/admin/attendance');
  revalidatePath('/admin/management-recap');
  revalidatePath('/present/[slug]/setup', 'page');
  revalidatePath('/admin');
  revalidatePath('/meetings');
  return meetingId;
}

export async function fetchFromZoom(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = z.uuid().safeParse(formData.get('meetingId'));
  if (!id.success) return { status: 'error', message: GENERIC };
  const r = await importZoomAttendance(await createClient(), id.data, viewer.userId);
  done(id.data);
  if (!r.ok) return { status: 'error', message: r.error };
  const parts = [`${r.participants} ${r.participants === 1 ? 'person' : 'people'} in the Zoom report`, `${r.matched} members marked present`];
  if (r.guests) parts.push(`${r.guests} invited ${r.guests === 1 ? 'guest' : 'guests'} found`);
  if (r.pending) parts.push(`${r.pending} to review below`);
  return { status: 'success', message: `${parts.join(', ')}.` };
}

const resolveSchema = z.object({
  id: z.uuid(),
  action: z.enum(['link', 'visitor', 'ignore']),
  profileId: z.union([z.uuid(), z.literal('')]).optional(),
  remember: z.string().optional(),
});

/** One person from the review list: link to a member (and remember the name), a visitor, or ignore. */
export async function resolveParticipant(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = resolveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: GENERIC };
  const { id, action, profileId, remember } = parsed.data;
  const supabase = await createClient();
  const { data: p } = await supabase.from('zoom_participants').select('id, meeting_id, key, joined_at, left_at, minutes').eq('id', id).maybeSingle();
  if (!p) return { status: 'error', message: GENERIC };

  if (action !== 'link') {
    const { error } = await supabase
      .from('zoom_participants')
      .update({ resolution: action === 'visitor' ? 'visitor' : 'ignored', matched_by: 'admin', profile_id: null, invited_by: null })
      .eq('id', id);
    if (error) return { status: 'error', message: GENERIC };
    done(p.meeting_id);
    return { status: 'success', message: action === 'visitor' ? 'Marked as a visitor.' : 'Ignored.' };
  }

  if (!profileId) return { status: 'error', message: 'Choose the member first.' };
  const { error } = await supabase
    .from('zoom_participants')
    .update({ resolution: 'member', matched_by: 'admin', profile_id: profileId, invited_by: null })
    .eq('id', id);
  if (error) return { status: 'error', message: GENERIC };
  // Several Zoom entries can belong to one member: keep the earliest join, latest leave and add the minutes.
  const { data: theirs } = await supabase
    .from('zoom_participants')
    .select('joined_at, left_at, minutes')
    .eq('meeting_id', p.meeting_id)
    .eq('profile_id', profileId)
    .eq('resolution', 'member');
  const rows = theirs ?? [p];
  const joins = rows
    .map((r) => r.joined_at)
    .filter((x): x is string => !!x)
    .sort();
  const leaves = rows
    .map((r) => r.left_at)
    .filter((x): x is string => !!x)
    .sort();
  const { data: before } = await supabase
    .from('attendance')
    .select('checked_in_at, method')
    .eq('meeting_id', p.meeting_id)
    .eq('profile_id', profileId)
    .maybeSingle();
  const { error: attErr } = await supabase.from('attendance').upsert(
    {
      meeting_id: p.meeting_id,
      profile_id: profileId,
      status: 'present',
      zoom: true,
      joined_at: joins[0] ?? null,
      left_at: leaves.at(-1) ?? null,
      minutes: Math.min(
        1440,
        rows.reduce((n, r) => n + (r.minutes ?? 0), 0),
      ),
      checked_in_at: before?.checked_in_at ?? joins[0] ?? null,
      method: before?.method ?? 'admin',
    },
    { onConflict: 'meeting_id,profile_id' },
  );
  if (attErr) return { status: 'error', message: GENERIC };
  if (remember === 'on') await supabase.from('zoom_aliases').upsert({ key: p.key, profile_id: profileId });
  await supabase
    .from('attendance_imports')
    .update({ matched: (await countPresent(p.meeting_id)) ?? 0 })
    .eq('meeting_id', p.meeting_id);
  done(p.meeting_id);
  return { status: 'success', message: remember === 'on' ? 'Linked. This Zoom name will be matched automatically next time.' : 'Linked.' };
}

const visitorSchema = z.object({
  id: z.uuid(),
  invitedBy: z.union([z.uuid(), z.literal('')]),
  business: z.string().trim().max(120, 'Company: 120 characters at most.'),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().pipe(z.email('Please enter a valid email.')).pipe(z.string().max(254))]),
  phone: z.string().trim().max(40, 'Phone: 40 characters at most.'),
});

/**
 * Owner 2026-11-10: a visitor who was only in the Zoom report (never filled in the guest form) gets the member who
 * invited them, and optionally their company, email and phone, so the recaps list them properly and the Follow Up Email
 * can be sent to them. Blank clears a field.
 */
export async function setVisitorDetails(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = visitorSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const { id, invitedBy, business, email, phone } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('zoom_participants')
    .update({ invited_by: invitedBy || null, visitor_business: business || null, visitor_email: email || null, visitor_phone: phone || null })
    .eq('id', id)
    .eq('resolution', 'visitor')
    .select('meeting_id')
    .maybeSingle();
  if (error || !data) return { status: 'error', message: GENERIC };
  done(data.meeting_id);
  revalidatePath('/admin/recap');
  revalidatePath('/admin/management-recap');
  return { status: 'success', message: 'Saved.' };
}

async function countPresent(meetingId: string) {
  const supabase = await createClient();
  const { count } = await supabase.from('attendance').select('profile_id', { count: 'exact', head: true }).eq('meeting_id', meetingId).eq('status', 'present');
  return count;
}

const CHOICES = ['present', 'substitute', 'excused', 'absent'] as const;
const EARLY = ['auto', 'yes', 'no', 'excused'] as const;
const LATE = ['auto', 'yes', 'no'] as const;
type Early = 'yes' | 'no' | 'excused' | null;

/**
 * Take or correct attendance by hand for one meeting: one choice per member, plus "Left early" (owner, 2026-11-24:
 * Zoom isn't always right, so admins set it by hand; "excused" = left early for an emergency, no infomercial penalty).
 */
export async function saveAttendance(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const meetingId = z.uuid().safeParse(formData.get('meetingId'));
  if (!meetingId.success) return { status: 'error', message: GENERIC };
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from('attendance')
    .select('profile_id, status, substitute, left_early, late_override, away, status_by_hand')
    .eq('meeting_id', meetingId.data);
  const had = new Map((existing ?? []).map((r) => [r.profile_id, r]));
  const early = new Map<string, Early>();
  for (const [k, v] of formData.entries()) {
    const m = k.match(/^e_([0-9a-f-]{36})$/);
    if (!m || typeof v !== 'string' || !(EARLY as readonly string[]).includes(v)) continue;
    early.set(m[1]!, v === 'auto' ? null : (v as Early));
  }
  // Owner, 2026-12-08: the Late correction, like Left early.
  const late = new Map<string, 'yes' | 'no' | null>();
  for (const [k, v] of formData.entries()) {
    const m = k.match(/^l_([0-9a-f-]{36})$/);
    if (!m || typeof v !== 'string' || !(LATE as readonly string[]).includes(v)) continue;
    late.set(m[1]!, v === 'auto' ? null : (v as 'yes' | 'no'));
  }
  // Owner, 2026-12-11: "Away" (camera and microphone off), set by hand: Zoom doesn't report it.
  const away = new Map<string, boolean>();
  for (const [k, v] of formData.entries()) {
    const m = k.match(/^a_([0-9a-f-]{36})$/);
    if (!m || (v !== 'yes' && v !== 'no')) continue;
    away.set(m[1]!, v === 'yes');
  }
  const rows: {
    meeting_id: string;
    profile_id: string;
    status: 'present' | 'excused' | 'absent';
    substitute: boolean;
    left_early: Early;
    late_override: 'yes' | 'no' | null;
    away: boolean;
    status_by_hand: boolean;
  }[] = [];
  for (const [k, v] of formData.entries()) {
    const m = k.match(/^s_([0-9a-f-]{36})$/);
    if (!m || typeof v !== 'string' || !(CHOICES as readonly string[]).includes(v)) continue;
    const profileId = m[1]!;
    const choice = v as (typeof CHOICES)[number];
    const prev = had.get(profileId);
    const status = choice === 'substitute' ? 'present' : choice;
    const substitute = choice === 'substitute';
    const leftEarly = early.has(profileId) ? early.get(profileId)! : (prev?.left_early ?? null);
    const prevLate = prev?.late_override === 'yes' || prev?.late_override === 'no' ? prev.late_override : null;
    const lateOverride = late.has(profileId) ? late.get(profileId)! : prevLate;
    const isAway = away.has(profileId) ? away.get(profileId)! : !!prev?.away;
    // Owner, 2026-12-11: a changed choice is kept when Zoom is fetched again.
    const changed = !prev || prev.status !== status || prev.substitute !== substitute;
    const byHand = changed ? true : !!prev?.status_by_hand;
    // No row and absent: nothing to store (no row already means absent).
    if (!prev && choice === 'absent' && !isAway) continue;
    if (
      prev &&
      !changed &&
      (prev.left_early ?? null) === leftEarly &&
      prevLate === lateOverride &&
      !!prev.away === isAway
    )
      continue;
    rows.push({
      meeting_id: meetingId.data,
      profile_id: profileId,
      status,
      substitute,
      left_early: leftEarly,
      late_override: lateOverride,
      away: isAway,
      status_by_hand: byHand,
    });
  }
  if (rows.length) {
    const { error } = await supabase.from('attendance').upsert(
      rows.map((r) => ({ ...r, method: 'admin' })),
      { onConflict: 'meeting_id,profile_id', ignoreDuplicates: false },
    );
    if (error) return { status: 'error', message: GENERIC };
  }
  // The meeting now counts as "attendance taken" (for the absence limit) if it didn't already.
  const { data: imp } = await supabase.from('attendance_imports').select('status').eq('meeting_id', meetingId.data).maybeSingle();
  if (!imp || imp.status !== 'done')
    await supabase.from('attendance_imports').upsert({
      meeting_id: meetingId.data,
      source: imp ? 'zoom' : 'manual',
      status: 'done',
      error: null,
      matched: (await countPresent(meetingId.data)) ?? 0,
      imported_by: viewer.userId,
      imported_at: new Date().toISOString(),
    });
  done(meetingId.data);
  return { status: 'success', message: rows.length ? `Saved ${rows.length} ${rows.length === 1 ? 'change' : 'changes'}.` : 'Saved. Nothing changed.' };
}

const liveLinkSchema = z.object({
  key: z.string().regex(/^(email|name):.{1,290}$/),
  profileId: z.uuid(),
});

/**
 * Live attendance (owner, 2026-11-10): during the meeting, link an unknown Zoom name to a member. The name is
 * remembered (zoom_aliases), so the live view and the after-meeting import both match it from now on.
 */
export async function linkLiveName(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = liveLinkSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: 'Choose the member first.' };
  const supabase = await createClient();
  const { error } = await supabase.from('zoom_aliases').upsert({ key: parsed.data.key, profile_id: parsed.data.profileId });
  if (error) return { status: 'error', message: GENERIC };
  return { status: 'success', message: 'Linked. This Zoom name will be matched automatically from now on.' };
}
