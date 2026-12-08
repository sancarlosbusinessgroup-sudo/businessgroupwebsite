'use server';

// Admin → Member Recap choices (owner, 2026-12-08): leave out a visitor the site listed automatically, write a message
// for the bottom of the recap, and upload files (forms) it links to. Admins only (requireAdmin + RLS). No email is sent
// from here; the recap is still sent with its own button.

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { RECAP_FILE_MAX_BYTES, RECAP_FILE_TYPES, fileExtension, isVisitorKey } from '@/lib/recap-options';
import { createClient } from '@/lib/supabase/server';
import { type ActionState } from '@/lib/validation';

const GENERIC = 'Something went wrong. Please try again.';
const refresh = () => revalidatePath('/admin/recap');

/** Which visitors the recap lists (and emails): the ones ticked stay, the others are left out. */
export async function saveRecapVisitors(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const meetingId = z.uuid().safeParse(formData.get('meetingId'));
  if (!meetingId.success) return { status: 'error', message: GENERIC };
  const all = formData.getAll('all').map(String).filter(isVisitorKey);
  const shown = new Set(formData.getAll('show').map(String));
  const hidden = all.filter((k) => !shown.has(k));
  const db = await createClient();
  const { error } = await db
    .from('meeting_recap_options')
    .upsert(
      { meeting_id: meetingId.data, hidden_visitors: hidden, updated_at: new Date().toISOString(), updated_by: viewer.userId },
      { onConflict: 'meeting_id' },
    );
  if (error) return { status: 'error', message: GENERIC };
  refresh();
  return {
    status: 'success',
    message: hidden.length
      ? `Saved. ${hidden.length} ${hidden.length === 1 ? 'visitor is' : 'visitors are'} left out of the recap.`
      : 'Saved. Every visitor is in the recap.',
  };
}

const messageSchema = z.object({
  meetingId: z.uuid(),
  title: z.string().trim().max(120, 'Heading: 120 characters at most.'),
  message: z.string().trim().max(5000, 'Message: 5000 characters at most.'),
});

/** The message at the bottom of the recap and the files it links to (in the order ticked). Empty = no section. */
export async function saveRecapMessage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = messageSchema.safeParse({ meetingId: formData.get('meetingId'), title: formData.get('title') ?? '', message: formData.get('message') ?? '' });
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const fileIds = [...new Set(formData.getAll('file').map(String))].filter((x) => z.uuid().safeParse(x).success).slice(0, 20);
  const { meetingId, title, message } = parsed.data;
  const db = await createClient();
  const { error } = await db.from('meeting_recap_options').upsert(
    {
      meeting_id: meetingId,
      message_title: title || null,
      message: message || null,
      file_ids: fileIds,
      updated_at: new Date().toISOString(),
      updated_by: viewer.userId,
    },
    { onConflict: 'meeting_id' },
  );
  if (error) return { status: 'error', message: GENERIC };
  refresh();
  return {
    status: 'success',
    message: message || fileIds.length ? 'Saved. The preview below shows your message.' : 'Saved. The recap has no message of your own.',
  };
}

const fileSchema = z.object({
  path: z.string().regex(/^recap\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/),
  title: z.string().trim().min(1, 'Give the file a name.').max(120, 'Name: 120 characters at most.'),
  fileName: z.string().trim().min(1).max(200),
  size: z.coerce.number().int().min(1).max(RECAP_FILE_MAX_BYTES, 'That file is over 20 MB.'),
});

/** Records a file the admin's browser just uploaded to storage. */
export async function addRecapFile(input: { path: string; title: string; fileName: string; size: number }): Promise<ActionState> {
  const viewer = await requireAdmin();
  const parsed = fileSchema.safeParse(input);
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? GENERIC };
  const ext = fileExtension(parsed.data.path);
  const type = RECAP_FILE_TYPES[ext];
  if (!type) return { status: 'error', message: 'Use a PDF, Word, Excel, PowerPoint, JPG, PNG or text file.' };
  const db = await createClient();
  const { error } = await db.from('recap_files').insert({
    title: parsed.data.title,
    storage_path: parsed.data.path,
    file_name: parsed.data.fileName.replace(/[\\/:*?"<>|]+/g, '-'),
    content_type: type.type,
    size_bytes: parsed.data.size,
    created_by: viewer.userId,
  });
  if (error) return { status: 'error', message: GENERIC };
  refresh();
  return { status: 'success', message: `Uploaded “${parsed.data.title}”. Tick it under your message to link it in the recap.` };
}

/** Deletes an uploaded file. Links to it in recaps already sent stop working. */
export async function removeRecapFile(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return;
  const db = await createClient();
  const { data } = await db.from('recap_files').delete().eq('id', id.data).select('storage_path').maybeSingle();
  if (data?.storage_path) await db.storage.from('recap-files').remove([data.storage_path]);
  refresh();
}
