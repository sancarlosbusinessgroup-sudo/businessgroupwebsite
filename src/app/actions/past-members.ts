'use server';

// Admin → Members → Past members → "Add a past member" (owner, 2026-12-04).
// A past member left the group but gave a member business. They get a profile so that business can be recorded:
// always Inactive, not in the directory, no password and a placeholder email, so they can't sign in and get no emails.

import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fieldErrors, formToObject, pastMemberSchema, type ActionState } from '@/lib/validation';

const GENERIC = 'Something went wrong. Please try again.';
/** Ten years: Supabase Auth has no "forever", and a past member must never be able to sign in. */
const BAN = '87600h';

/** Placeholder login email; `.invalid` can never receive mail. */
async function placeholderEmail(first: string, last: string): Promise<string> {
  const base =
    `${first}.${last}`
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9.]+/g, '')
      .toLowerCase()
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 40) || 'past.member';
  return `${base}.${randomBytes(3).toString('hex')}@past-member.invalid`;
}

export async function addPastMember(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formToObject(formData);
  const parsed = pastMemberSchema.safeParse(values);
  if (!parsed.success) return { status: 'error', message: 'Please fix the highlighted fields.', errors: fieldErrors(parsed.error), values };
  const d = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (!user || !isAdmin) return { status: 'error', message: 'Admins only.' };

  // Already listed? (Same first and last name, any capitals.)
  const { data: same } = await supabase
    .from('profiles')
    .select('id')
    .eq('is_past_member', true)
    .ilike(
      'first_name',
      d.firstName.replace(/[%_\\]/g, (c) => `\\${c}`),
    )
    .ilike(
      'last_name',
      d.lastName.replace(/[%_\\]/g, (c) => `\\${c}`),
    )
    .limit(1);
  if (same?.length)
    return { status: 'error', message: `${d.firstName} ${d.lastName} is already a past member.`, errors: { lastName: 'Already a past member' }, values };

  const db = createAdminClient();
  if (!db) return { status: 'error', message: 'Adding past members isn’t set up on this site yet.', values };

  const created = await db.auth.admin.createUser({
    email: await placeholderEmail(d.firstName, d.lastName),
    email_confirm: true,
    ban_duration: BAN,
    app_metadata: { past_member: true },
    user_metadata: {
      first_name: d.firstName,
      last_name: d.lastName,
      ...(d.businessName ? { business_name: d.businessName } : {}),
      ...(d.phone ? { phone: d.phone } : {}),
    },
  });
  const id = created.data.user?.id;
  if (created.error || !id) return { status: 'error', message: GENERIC, values };

  // The sign-up trigger made a pending profile; make it a past member.
  const { error } = await db.from('profiles').update({ status: 'inactive', is_past_member: true, show_in_directory: false }).eq('id', id);
  if (error) {
    await db.auth.admin.deleteUser(id);
    return { status: 'error', message: GENERIC, values };
  }
  // The generated types forbid inserts (members never write the log); the service role may, like the audit triggers.
  await db.from('admin_audit_log').insert({
    actor_id: user.id,
    action: 'insert',
    table_name: 'profiles',
    row_id: id,
    subject_id: id,
    after: { first_name: d.firstName, last_name: d.lastName, business_name: d.businessName ?? null, note: 'Added as a past member' },
  } as never);

  revalidatePath('/admin/members');
  return { status: 'success', message: `${d.firstName} ${d.lastName} was added as a past member.` };
}
