'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { site } from '@/lib/content';
import { createClient } from '@/lib/supabase/server';
import { BLAST_AUDIENCES, BLAST_LIMITS, blastEmail, normalizeButtonUrl, parseEmailList } from '@/lib/email/blast';
import { BLAST_TEST_KIND, blastRecipients, retryBlastFailures, sendBlast } from '@/lib/email/blast-send';
import { deliver, siteUrl } from '@/lib/email/notify';
import type { ActionState } from '@/lib/validation';

// Admin → Email Blast (owner, 2026-12-05). Every admin (the whole Management Team) may send. The blast row is written
// with the admin's own client (RLS: admins only, sent_by = themselves); the emails go out through deliver().

const GENERIC = 'Something went wrong. Please try again.';

const schema = z.object({
  subject: z.string().trim().min(1, 'Write a subject.').max(BLAST_LIMITS.subject, `Keep the subject under ${BLAST_LIMITS.subject} characters.`),
  heading: z.string().trim().max(BLAST_LIMITS.heading, `Keep the title under ${BLAST_LIMITS.heading} characters.`),
  body: z.string().trim().min(1, 'Write your message.').max(BLAST_LIMITS.body, `Keep the message under ${BLAST_LIMITS.body} characters.`),
  buttonLabel: z.string().trim().max(BLAST_LIMITS.buttonLabel, `Keep the button text under ${BLAST_LIMITS.buttonLabel} characters.`),
  buttonUrl: z.string().trim().max(BLAST_LIMITS.buttonUrl, 'That link is too long.'),
  greeting: z.boolean(),
  audience: z.enum(BLAST_AUDIENCES, 'Choose who gets it.'),
  selectedIds: z.array(z.uuid()).max(500),
  extraEmails: z.array(z.string()),
});

type Parsed = z.infer<typeof schema>;

function readForm(formData: FormData): { ok: true; data: Parsed } | { ok: false; state: ActionState } {
  const extra = parseEmailList(String(formData.get('extraEmails') ?? ''));
  if (!extra.ok) return { ok: false, state: { status: 'error', message: extra.message, errors: { extraEmails: extra.message } } };
  const parsed = schema.safeParse({
    subject: String(formData.get('subject') ?? ''),
    heading: String(formData.get('heading') ?? ''),
    body: String(formData.get('body') ?? ''),
    buttonLabel: String(formData.get('buttonLabel') ?? ''),
    buttonUrl: String(formData.get('buttonUrl') ?? ''),
    greeting: formData.get('greeting') === 'on',
    audience: String(formData.get('audience') ?? ''),
    selectedIds: formData.getAll('selectedIds').map(String),
    extraEmails: extra.emails,
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      errors[key] ??= issue.message;
    }
    return { ok: false, state: { status: 'error', message: Object.values(errors)[0] ?? GENERIC, errors } };
  }
  const d = parsed.data;
  if (d.buttonLabel && !normalizeButtonUrl(d.buttonUrl, siteUrl())) {
    const message = 'Add a working web address for the button (for example https://www.bayareareferralpartners.com/events), or leave the button text empty.';
    return { ok: false, state: { status: 'error', message, errors: { buttonUrl: message } } };
  }
  if (d.audience === 'selected' && d.selectedIds.length === 0 && d.extraEmails.length === 0) {
    const message = 'Tick at least one member, or choose another group.';
    return { ok: false, state: { status: 'error', message, errors: { selectedIds: message } } };
  }
  return { ok: true, data: d };
}

const senderName = (p: { first_name: string; last_name: string }) => `${p.first_name} ${p.last_name}`.trim() || 'An admin';

/** Send the email to the admin's own address only, to see it in a real inbox first. */
export async function sendBlastTest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const form = readForm(formData);
  if (!form.ok) return form.state;
  if (!viewer.email) return { status: 'error', message: 'Your account has no email address to send the test to.' };
  const d = form.data;
  const name = senderName(viewer.profile);
  const email = blastEmail({
    siteUrl: siteUrl(),
    subject: `[Test] ${d.subject}`,
    heading: d.heading,
    body: d.body,
    buttonLabel: d.buttonLabel,
    buttonUrl: d.buttonUrl,
    greeting: d.greeting,
    senderName: name,
    firstName: viewer.profile.first_name,
  });
  const status = await deliver({
    kind: BLAST_TEST_KIND,
    dedupeKey: `${viewer.userId}:${Date.now()}`,
    to: { email: viewer.email, name, profileId: viewer.userId },
    email,
  });
  if (status === 'sent') return { status: 'success', message: `Test sent to ${viewer.email}. Only you got it.` };
  if (status === 'skipped') return { status: 'error', message: 'Email sending is switched off on this copy of the site, so nothing was sent.' };
  return { status: 'error', message: 'The test could not be sent. Please try again in a minute.' };
}

/** Record the blast, then send it to everyone in the chosen group (plus the extra addresses). */
export async function sendBlastNow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const form = readForm(formData);
  if (!form.ok) return form.state;
  const d = form.data;
  const people = await blastRecipients({ audience: d.audience, selectedIds: d.selectedIds, extraEmails: d.extraEmails });
  if (!people.length) return { status: 'error', message: 'Nobody in that group has an email address. Nothing was sent.' };

  const supabase = await createClient();
  const name = senderName(viewer.profile);
  const { data: blast, error } = await supabase
    .from('email_blasts')
    .insert({
      subject: d.subject,
      heading: d.heading || null,
      body: d.body,
      button_label: d.buttonLabel || null,
      button_url: d.buttonLabel ? normalizeButtonUrl(d.buttonUrl, siteUrl()) : null,
      greeting: d.greeting,
      audience: d.audience,
      selected_ids: d.audience === 'selected' ? d.selectedIds : [],
      extra_emails: d.extraEmails,
      recipient_count: people.length,
      sent_by: viewer.userId,
      sent_by_name: name,
    })
    .select('id, subject, heading, body, button_label, button_url, greeting, sent_by_name')
    .single();
  if (error || !blast) {
    console.error('[email blast] insert failed', error?.message);
    return { status: 'error', message: GENERIC };
  }
  // The email comes from the group (From name, sign-off, footer); replies reach the admin who sent it, under the group's name.
  const r = await sendBlast(blast, people, viewer.email ? { email: viewer.email, name: site.name } : null);
  revalidatePath('/admin/email');
  const word = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
  if (r.sent === 0 && r.skipped > 0 && r.failed === 0)
    return { status: 'error', message: 'Email sending is switched off on this copy of the site, so nothing was sent. The email is saved in Sent emails.' };
  if (r.failed)
    return {
      status: 'error',
      message: `Sent to ${word(r.sent)}. ${word(r.failed)} could not be sent: press “Try again” beside this email in Sent emails below.`,
    };
  return { status: 'success', message: `Sent to ${word(r.sent)}. It is listed under Sent emails below.` };
}

/** Sent emails → "Try again": resend a blast only to the people it failed for. */
export async function retryBlast(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return { status: 'error', message: GENERIC };
  const supabase = await createClient();
  const { data: blast } = await supabase
    .from('email_blasts')
    .select('id, subject, heading, body, button_label, button_url, greeting, sent_by_name')
    .eq('id', id.data)
    .maybeSingle();
  if (!blast) return { status: 'error', message: GENERIC };
  const r = await retryBlastFailures(blast, viewer.email ? { email: viewer.email, name: site.name } : null);
  revalidatePath('/admin/email');
  if (!r) return { status: 'error', message: GENERIC };
  if (r.failed) return { status: 'error', message: `Sent to ${r.sent}; ${r.failed} still failed. Check those addresses, or try again later.` };
  return { status: 'success', message: r.sent ? `Sent to the ${r.sent} that failed before.` : 'Nothing left to resend.' };
}
