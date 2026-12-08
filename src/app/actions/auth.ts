'use server';

import type { EmailOtpType } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { noticeFor, loginNotices } from '@/lib/approval';
import { safeNext } from '@/lib/auth';
import { env } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { removeFromList } from '@/lib/email/brevo';
import { deliver, loadAdmins, safely, siteUrl } from '@/lib/email/notify';
import { onApplicationSubmitted } from '@/lib/email/events';
import { after } from 'next/server';
import { accountDeletedEmail } from '@/lib/email/templates';
import { passwordErrorMessage } from '@/lib/password-errors';
import { createClient } from '@/lib/supabase/server';
import { LEAKED_MESSAGE, isLeakedPassword } from '@/lib/leaked-passwords';
import { revalidatePath } from 'next/cache';
import { cancelEmailChange, confirmEmailChange, startEmailChange } from '@/lib/email-change';
import {
  type ActionState,
  type EmailChangeState,
  changeEmailSchema,
  changePasswordSchema,
  emailCodeSchema,
  emailOnlySchema,
  fieldErrors,
  formToObject,
  joinSchema,
  loginSchema,
  newPasswordSchema,
} from '@/lib/validation';

const callback = (next: string) => `${env.siteUrl}/auth/callback?next=${encodeURIComponent(next)}`;
const withoutSecrets = (v: Record<string, string>) => {
  const rest = { ...v };
  delete rest.password;
  delete rest.confirm;
  delete rest.code;
  return rest;
};

export async function signUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formToObject(formData);
  const parsed = joinSchema.safeParse(values);
  if (!parsed.success) {
    return { status: 'error', message: 'Please fix the highlighted fields.', errors: fieldErrors(parsed.error), values: withoutSecrets(values) };
  }
  const d = parsed.data;
  if (await isLeakedPassword(d.password)) return { status: 'error', errors: { password: LEAKED_MESSAGE }, values: withoutSecrets(values) };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: d.email,
    password: d.password,
    options: {
      emailRedirectTo: callback('/dashboard'),
      data: {
        first_name: d.firstName,
        last_name: d.lastName,
        phone: d.phone,
        business_name: d.businessName,
        category_id: String(d.categoryId),
        website: d.website ?? '',
        referral_code: d.referralCode ?? '',
        guest_meetings_attended: d.guestMeetings,
        agreed_commitments: 'true',
        application: d.application,
      },
    },
  });
  if (error) {
    const taken = /registered|exists/i.test(error.message);
    return {
      status: 'error',
      message: taken ? 'An account with this email already exists. Try logging in instead.' : 'We could not create your account. Please try again.',
      errors: taken ? { email: 'This email already has an account' } : undefined,
      values: withoutSecrets(values),
    };
  }
  // Supabase returns a user with no identities when the email is already registered (to avoid account enumeration).
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return {
      status: 'error',
      message: 'An account with this email already exists. Try logging in instead.',
      errors: { email: 'This email already has an account' },
      values: withoutSecrets(values),
    };
  }
  // Applicants are never left signed in: only approved members can log in (owner, 2026-10-24).
  if (data.session) await supabase.auth.signOut({ scope: 'local' });
  // A guest's application form came back online: the Membership Committee is told (owner, 2026-12-05). Owner,
  // 2026-12-08: that email now carries the whole application as a PDF, with the date and time it was submitted (one
  // email instead of two).
  const submittedAt = new Date();
  const app = {
    firstName: d.firstName,
    lastName: d.lastName,
    email: d.email,
    phone: d.phone,
    businessName: d.businessName,
    categoryId: d.categoryId,
    website: d.website ?? null,
    businessAddress: d.businessAddress ?? null,
    yearsInBusiness: d.yearsInBusiness,
    productService: d.productService,
    credentials: d.credentials ?? null,
    networkingGroups: d.networkingGroups ?? null,
    references: d.application.references.map((r) => ({
      name: r.name,
      business: r.business,
      businessName: r.business_name,
      email: r.email,
      phone: r.phone,
      website: r.website,
    })),
    referralCode: d.referralCode ?? null,
    guestMeetings: d.guestMeetings,
    agreed: true,
    signature: d.signature,
  };
  after(() => safely('application pdf', () => onApplicationSubmitted(app, submittedAt)));
  return { status: 'success', message: data.session ? 'signed-up' : 'confirm-email', values: { email: d.email } };
}

/** Where to go after logging in: members with a temporary password choose their own first. */
function afterLogin(user: { app_metadata?: Record<string, unknown> } | null, next: string | undefined) {
  const target = safeNext(next);
  if (user?.app_metadata?.must_change_password !== true) return target;
  return target === '/dashboard' ? '/choose-password' : `/choose-password?next=${encodeURIComponent(target)}`;
}

export async function signInWithPassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formToObject(formData);
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) return { status: 'error', errors: fieldErrors(parsed.error), values: withoutSecrets(values) };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    const unconfirmed = /confirm/i.test(error.message);
    return {
      status: 'error',
      message: unconfirmed ? 'Please confirm your email first. Check your inbox for the link.' : 'That email and password don’t match our records.',
      values: withoutSecrets(values),
    };
  }
  // Only approved members can log in (owner, 2026-10-24).
  const { data: profile } = await supabase.from('profiles').select('status').eq('id', data.user.id).maybeSingle();
  if (profile?.status !== 'approved') {
    await supabase.auth.signOut({ scope: 'local' });
    return { status: 'error', message: loginNotices[noticeFor(profile?.status)], values: withoutSecrets(values) };
  }
  redirect(afterLogin(data.user, values.next));
}

/** After an email link signs someone in: approved members carry on; anyone else is signed out and told when they can log in. */
async function approvedOrSignedOut(supabase: Awaited<ReturnType<typeof createClient>>, type: EmailOtpType): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from('profiles').select('status').eq('id', user.id).maybeSingle();
  if (profile?.status === 'approved') return null;
  // A password reset may still be finished (the proxy lets /reset-password through); everything else signs out.
  if (type === 'recovery') return null;
  await supabase.auth.signOut({ scope: 'local' });
  return type === 'signup' && noticeFor(profile?.status) === 'pending' ? '/login?notice=confirmed' : `/login?notice=${noticeFor(profile?.status)}`;
}

export async function requestPasswordReset(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formToObject(formData);
  const parsed = emailOnlySchema.safeParse(values);
  if (!parsed.success) return { status: 'error', errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: callback('/reset-password') });
  if (error && /rate|seconds/i.test(error.message)) {
    return { status: 'error', message: 'Please wait a minute before trying again.', values };
  }
  return { status: 'success', values: { email: parsed.data.email } };
}

const CONFIRM_TYPES: EmailOtpType[] = ['recovery', 'signup', 'email', 'email_change', 'invite'];
const CONFIRM_DEFAULT_NEXT: Partial<Record<EmailOtpType, string>> = { recovery: '/reset-password', signup: '/dashboard' };

/** Runs when the member presses the button on /auth/confirm: uses the one-time token from the email link. */
export async function confirmEmailLink(formData: FormData): Promise<void> {
  const tokenHash = String(formData.get('token_hash') ?? '');
  const type = String(formData.get('type') ?? '') as EmailOtpType;
  const next = safeNext(String(formData.get('next') ?? ''), CONFIRM_DEFAULT_NEXT[type] ?? '/dashboard');
  let ok = false;
  let elsewhere: string | null = null;
  if (tokenHash && CONFIRM_TYPES.includes(type)) {
    const supabase = await createClient();
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
    if (ok) elsewhere = await approvedOrSignedOut(supabase, type);
  }
  redirect(ok ? (elsewhere ?? next) : '/login?error=link');
}

export async function updatePassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formToObject(formData);
  const parsed = newPasswordSchema.safeParse(values);
  if (!parsed.success) return { status: 'error', errors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: 'error', message: 'Your reset link has expired. Please request a new one.' };
  if (await isLeakedPassword(parsed.data.password)) return { status: 'error', errors: { password: LEAKED_MESSAGE } };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { status: 'error', message: passwordErrorMessage(error, 'We could not update your password. Please try a different one.') };
  await clearTemporaryPassword(supabase, user.id, user.app_metadata?.must_change_password === true).catch(() => undefined);
  // Not approved yet: the new password is saved, then they are signed out until approved (owner, 2026-10-24).
  const { data: profile } = await supabase.from('profiles').select('status').eq('id', user.id).maybeSingle();
  if (profile?.status !== 'approved') {
    await supabase.auth.signOut({ scope: 'local' });
    redirect(`/login?notice=${noticeFor(profile?.status)}`);
  }
  redirect('/dashboard');
}

/** Clears the "choose your own password" flag once a member has set a password of their own. */
async function clearTemporaryPassword(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, flagged: boolean) {
  if (!flagged) return;
  const admin = createAdminClient();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY is needed to clear the temporary-password flag');
  const { error } = await admin.auth.admin.updateUserById(userId, { app_metadata: { must_change_password: false } });
  if (error) throw new Error('Could not clear the temporary-password flag');
  // The session cookie still holds a token issued with the flag set, and updateUser() keeps that token. Without a
  // refresh the proxy (which reads the token) kept sending the member to /choose-password while the page (which asks
  // the Auth server) sent them away again: an empty page that no link escaped (member report, 2026-10-30).
  await supabase.auth.refreshSession().catch(() => undefined);
}

/** First login with a temporary password: the member chooses their own (owner, 2026-10-23). */
export async function chooseOwnPassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formToObject(formData);
  const parsed = newPasswordSchema.safeParse(values);
  if (!parsed.success) return { status: 'error', errors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: 'error', message: 'Please log in again.' };
  if (await isLeakedPassword(parsed.data.password)) return { status: 'error', errors: { password: LEAKED_MESSAGE } };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { status: 'error', message: passwordErrorMessage(error, 'We could not save that password. Please try a different one.') };
  try {
    await clearTemporaryPassword(supabase, user.id, user.app_metadata?.must_change_password === true);
  } catch {
    return { status: 'error', message: 'Your password was saved, but something went wrong. Please try again.' };
  }
  redirect(safeNext(values.next));
}

/** My profile → Delete my account (owner chose "Option A", 2026-10-23): the person and their personal data are deleted;
 *  referral slips and one-to-ones shared with others stay as "Former member". */
export async function deleteMyAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (String(formData.get('confirm') ?? '').trim() !== 'DELETE') return { status: 'error', errors: { confirm: 'Type DELETE in capitals to confirm' } };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: 'error', message: 'Please log in again.' };
  const admin = createAdminClient();
  if (!admin) return { status: 'error', message: 'Account deletion is not available right now. Please contact Support.' };
  const { data: me } = await admin.from('profiles').select('first_name, last_name, business_name, role, status').eq('id', user.id).maybeSingle();
  if (me?.role === 'admin' && me.status === 'approved') {
    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('status', 'approved');
    if ((count ?? 0) <= 1) return { status: 'error', message: 'You are the only admin. Make someone else an admin first, then delete your account.' };
  }
  const admins = (await loadAdmins()).filter((a) => a.id !== user.id);
  // Free any upcoming presentation slots; past ones keep the name for the meeting history.
  const { data: future } = await admin.from('meetings').select('id').gte('starts_at', new Date().toISOString());
  if (future?.length)
    await admin
      .from('meeting_speakers')
      .delete()
      .eq('profile_id', user.id)
      .in(
        'meeting_id',
        future.map((m) => m.id),
      );
  // Photos and logo they uploaded.
  const { data: files } = await admin.storage.from('profile-media').list(user.id, { limit: 100 });
  if (files?.length) await admin.storage.from('profile-media').remove(files.map((f) => `${user.id}/${f.name}`));
  if (user.email) await removeFromList(user.email).catch(() => undefined);
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { status: 'error', message: 'Your account could not be deleted. Please try again or contact Support.' };
  await supabase.auth.signOut().catch(() => undefined);
  const name = me ? `${me.first_name} ${me.last_name}` : 'A member';
  for (const a of admins)
    await deliver({
      kind: 'account_deleted',
      dedupeKey: user.id,
      to: { email: a.email, name: `${a.firstName} ${a.lastName}`, profileId: a.id },
      email: accountDeletedEmail({ siteUrl: siteUrl(), toFirstName: a.firstName, name, business: me?.business_name ?? '' }),
    });
  redirect('/?account=deleted');
}

/** My profile → Change password. Checks the current password first. */
export async function changePassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formToObject(formData);
  const parsed = changePasswordSchema.safeParse(values);
  if (!parsed.success) return { status: 'error', errors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { status: 'error', message: 'Please log in again.' };
  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (check.error) return { status: 'error', errors: { current: 'That isn’t your current password.' } };
  if (await isLeakedPassword(parsed.data.password)) return { status: 'error', errors: { password: LEAKED_MESSAGE } };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { status: 'error', message: passwordErrorMessage(error, 'We could not change your password. Please try a different one.') };
  await clearTemporaryPassword(supabase, user.id, user.app_metadata?.must_change_password === true).catch(() => undefined);
  return { status: 'success', message: 'Your password has been changed.' };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}

/** My profile → Change email, step 1: check the password, then email a code to the new address (owner, 2026-10-27). */
export async function requestEmailChange(_prev: EmailChangeState, formData: FormData): Promise<EmailChangeState> {
  const raw = formToObject(formData);
  const parsed = changeEmailSchema.safeParse(raw);
  const values = { email: raw.email ?? '' };
  if (!parsed.success) return { status: 'error', errors: fieldErrors(parsed.error), values, step: 'start' };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { status: 'error', message: 'Please log in again.', step: 'start' };
  const newEmail = parsed.data.email.trim().toLowerCase();
  if (newEmail === user.email.toLowerCase()) return { status: 'error', errors: { email: 'That is already your login email.' }, values, step: 'start' };
  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (check.error) return { status: 'error', errors: { current: 'That isn’t your current password.' }, values, step: 'start' };
  const { data: profile } = await supabase.from('profiles').select('first_name').eq('id', user.id).maybeSingle();
  const r = await startEmailChange({ profileId: user.id, firstName: profile?.first_name ?? 'there', newEmail });
  if (!r.ok) {
    const message = {
      taken: 'Another member already uses that email.',
      too_soon: 'We just sent a code. Please wait a minute before asking for another.',
      send_failed: 'We could not send the code to that address. Please check it and try again.',
      unavailable: 'Something went wrong. Please try again.',
    }[r.reason];
    return r.reason === 'taken' ? { status: 'error', errors: { email: message }, values, step: 'start' } : { status: 'error', message, values, step: 'start' };
  }
  return { status: 'success', message: `We sent a 6-digit code to ${newEmail}.`, step: 'code', pendingEmail: newEmail };
}

/** Step 2: the code from the email. When it matches, the login email and contact email change together. */
export async function confirmEmailCode(_prev: EmailChangeState, formData: FormData): Promise<EmailChangeState> {
  const values = formToObject(formData);
  const parsed = emailCodeSchema.safeParse(values);
  const pendingEmail = values.pendingEmail || undefined;
  if (!parsed.success) return { status: 'error', errors: fieldErrors(parsed.error), step: 'code', pendingEmail };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: 'error', message: 'Please log in again.', step: 'code', pendingEmail };
  const r = await confirmEmailChange({ profileId: user.id, code: parsed.data.code });
  if (!r.ok) {
    if (r.reason === 'wrong')
      return { status: 'error', errors: { code: `That code doesn’t match. ${r.left} ${r.left === 1 ? 'try' : 'tries'} left.` }, step: 'code', pendingEmail };
    const message = {
      none: 'There is no email change waiting. Please start again.',
      expired: 'That code has expired. Please start again to get a new one.',
      locked: 'Too many wrong codes. Please start again to get a new one.',
      taken: 'Another account already uses that email.',
      unavailable: 'Something went wrong. Please try again.',
    }[r.reason];
    return { status: 'error', message, step: r.reason === 'unavailable' ? 'code' : 'start', pendingEmail };
  }
  // Refresh the session so the new email shows straight away.
  await supabase.auth.refreshSession().catch(() => undefined);
  revalidatePath('/profile');
  return { status: 'success', message: `Done. You now log in with ${r.newEmail}.`, step: 'done' };
}

/** Step 2 → "Use a different email": drop the pending code. */
export async function cancelEmailCode(): Promise<EmailChangeState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await cancelEmailChange(user.id);
  revalidatePath('/profile');
  return { status: 'idle', step: 'start' };
}
