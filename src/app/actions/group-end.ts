'use server';

// "Group meeting ended" (owner, 2026-12-08). Zoom often stays open after the group meeting for the management meeting, or
// the meeting finishes early, so "Left early" is judged against the time the group meeting really ended. Anyone running
// the slides presses the button on the slides' bottom bar while the meeting is on; an admin can also type the time on
// Admin → Attendance.

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin, requireMember } from '@/lib/auth';
import { formatMeetingTime, isoToPacificLocal, pacificLocalToIso } from '@/lib/dates';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { type ActionState } from '@/lib/validation';
import { groupEndOpen } from '@/lib/zoom';

const GENERIC = 'Something went wrong. Please try again.';

export type GroupEndResult = { ok: true; endedAt: string | null; message: string } | { ok: false; message: string };

function done() {
  revalidatePath('/present/[slug]', 'page');
  revalidatePath('/admin/attendance');
  revalidatePath('/admin/management-recap');
  revalidatePath('/admin/report-cards');
  revalidatePath('/admin');
  revalidatePath('/meetings');
}

async function loadMeeting(meetingId: string) {
  // Meetings are readable by everyone, so the signed-in client is enough here.
  const db = await createClient();
  const { data } = await db.from('meetings').select('id, starts_at, ends_at, cancelled_reason').eq('id', meetingId).maybeSingle();
  return data;
}

/** Pressed on the slides: records now as the time the group meeting ended. Only while the meeting is on. */
export async function endGroupMeeting(meetingId: string): Promise<GroupEndResult> {
  const viewer = await requireMember('/meetings');
  const id = z.uuid().safeParse(meetingId);
  if (!id.success) return { ok: false, message: GENERIC };
  const meeting = await loadMeeting(id.data);
  if (!meeting || meeting.cancelled_reason) return { ok: false, message: GENERIC };
  const now = new Date();
  if (!groupEndOpen(meeting, now)) return { ok: false, message: 'This works only while the meeting is on.' };
  // Members can't write this table themselves: the server key writes it once the checks above passed.
  const admin = createAdminClient();
  if (!admin) return { ok: false, message: GENERIC };
  const { data: existing } = await admin.from('meeting_group_ends').select('ended_at').eq('meeting_id', id.data).maybeSingle();
  if (existing)
    return { ok: true, endedAt: existing.ended_at, message: `Already recorded: the group meeting ended at ${formatMeetingTime(new Date(existing.ended_at))}.` };
  const endedAt = now.toISOString();
  const { error } = await admin.from('meeting_group_ends').insert({ meeting_id: id.data, ended_at: endedAt, ended_by: viewer.userId });
  if (error) return { ok: false, message: GENERIC };
  done();
  return { ok: true, endedAt, message: `Group meeting ended at ${formatMeetingTime(now)}.` };
}

/** Undo on the slides: whoever pressed it, or an admin, while the meeting is still on. */
export async function undoGroupMeetingEnd(meetingId: string): Promise<GroupEndResult> {
  const viewer = await requireMember('/meetings');
  const id = z.uuid().safeParse(meetingId);
  if (!id.success) return { ok: false, message: GENERIC };
  const meeting = await loadMeeting(id.data);
  if (!meeting) return { ok: false, message: GENERIC };
  const isAdmin = viewer.profile.role === 'admin';
  if (!isAdmin && !groupEndOpen(meeting, new Date())) return { ok: false, message: 'The meeting is over. An admin can change the time on Admin → Attendance.' };
  const admin = createAdminClient();
  if (!admin) return { ok: false, message: GENERIC };
  const { data: existing } = await admin.from('meeting_group_ends').select('ended_by').eq('meeting_id', id.data).maybeSingle();
  if (!existing) return { ok: true, endedAt: null, message: 'Undone.' };
  if (!isAdmin && existing.ended_by !== viewer.userId) return { ok: false, message: 'Only the person who pressed it, or an admin, can undo it.' };
  const { error } = await admin.from('meeting_group_ends').delete().eq('meeting_id', id.data);
  if (error) return { ok: false, message: GENERIC };
  done();
  return { ok: true, endedAt: null, message: 'Undone. Press it again when the group meeting ends.' };
}

/** Admin → Attendance: type the time the group meeting ended (Pacific), or clear it to go by Zoom again. */
export async function setGroupMeetingEnd(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = z.uuid().safeParse(formData.get('meetingId'));
  if (!id.success) return { status: 'error', message: GENERIC };
  const meeting = await loadMeeting(id.data);
  if (!meeting) return { status: 'error', message: GENERIC };
  const supabase = await createClient();
  const raw = String(formData.get('time') ?? '').trim();
  if (!raw || formData.get('clear')) {
    const { error } = await supabase.from('meeting_group_ends').delete().eq('meeting_id', id.data);
    if (error) return { status: 'error', message: GENERIC };
    done();
    return { status: 'success', message: 'Cleared. Left early goes by the Zoom times again.' };
  }
  if (!/^\d{2}:\d{2}$/.test(raw)) return { status: 'error', message: 'Enter a time, like 9:30 AM.', errors: { time: 'Enter a time.' } };
  const day = isoToPacificLocal(meeting.starts_at).slice(0, 10);
  const endedAt = pacificLocalToIso(`${day}T${raw}`);
  if (!endedAt) return { status: 'error', message: 'Enter a time, like 9:30 AM.', errors: { time: 'Enter a time.' } };
  if (Date.parse(endedAt) <= Date.parse(meeting.starts_at))
    return { status: 'error', message: 'That is before the meeting started.', errors: { time: 'After the start, please.' } };
  const { error } = await supabase
    .from('meeting_group_ends')
    .upsert({ meeting_id: id.data, ended_at: endedAt, ended_by: viewer.userId, updated_at: new Date().toISOString() }, { onConflict: 'meeting_id' });
  if (error) return { status: 'error', message: GENERIC };
  done();
  return { status: 'success', message: `Saved: the group meeting ended at ${formatMeetingTime(new Date(endedAt))}.` };
}
