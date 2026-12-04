import Link from 'next/link';
import type { Metadata } from 'next';
import { AdminNav } from '@/components/AdminNav';
import { HowThisWorks } from '@/components/HowThisWorks';
import { EmptyState, Pill } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { formatMeetingDate, formatMeetingTime } from '@/lib/dates';
import { blastAudienceLabels } from '@/lib/email/blast';
import { blastDeliveryCounts, blastRecipients } from '@/lib/email/blast-send';
import { siteUrl } from '@/lib/email/notify';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { EmailBlastForm, type BlastDraft } from './EmailBlastForm';
import { RetryBlastButton } from './RetryBlastButton';

export const metadata: Metadata = { title: 'Email Blast' };
// Sending goes through every recipient (five at a time).
export const maxDuration = 60;

/**
 * Admin → Email Blast (owner, 2026-12-05): admins and the Management Team write a custom email in the site's email
 * design and send it to all members, the Management Team or picked members. Nothing goes out without a confirm.
 */
export default async function EmailBlastPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const viewer = await requireAdmin();
  const { from } = await searchParams;
  const supabase = await createClient();
  const db = createAdminClient();

  const [{ data: members }, everyone, management, { data: blasts }] = await Promise.all([
    supabase.from('profiles').select('id, first_name, last_name, role, business_name').eq('status', 'approved').order('first_name').order('last_name'),
    blastRecipients({ audience: 'members', selectedIds: [], extraEmails: [] }),
    blastRecipients({ audience: 'management', selectedIds: [], extraEmails: [] }),
    supabase
      .from('email_blasts')
      .select('id, subject, heading, body, button_label, button_url, greeting, audience, selected_ids, extra_emails, recipient_count, sent_by_name, created_at')
      .order('created_at', { ascending: false })
      .limit(25),
  ]);
  const counts = await blastDeliveryCounts((blasts ?? []).map((b) => b.id));
  const withEmail = new Set(everyone.map((p) => p.profileId));
  const pickable = (members ?? [])
    .filter((m) => withEmail.has(m.id))
    .map((m) => ({ id: m.id, name: `${m.first_name} ${m.last_name}`.trim(), business: m.business_name, admin: m.role === 'admin' }));

  const reuse = from ? (blasts ?? []).find((b) => b.id === from) : undefined;
  const initial: BlastDraft | null = reuse
    ? {
        audience: reuse.audience,
        selectedIds: reuse.selected_ids,
        extraEmails: reuse.extra_emails.join('\n'),
        subject: reuse.subject,
        heading: reuse.heading ?? '',
        body: reuse.body,
        buttonLabel: reuse.button_label ?? '',
        buttonUrl: reuse.button_url ?? '',
        greeting: reuse.greeting,
      }
    : null;

  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-6 pt-8 pb-16">
        <h1 className="font-display m-0 text-[clamp(28px,3.4vw,40px)] font-extrabold">Email Blast</h1>
        <AdminNav current="/admin/email" />
        <HowThisWorks tab="/admin/email" />

        {db ? null : (
          <p role="alert" className="text-red m-0 text-sm font-semibold">
            Email sending isn’t set up on this copy of the site.
          </p>
        )}

        <EmailBlastForm
          key={reuse?.id ?? 'new'}
          siteUrl={siteUrl()}
          senderName={`${viewer.profile.first_name} ${viewer.profile.last_name}`.trim()}
          senderFirstName={viewer.profile.first_name || 'there'}
          senderEmail={viewer.email ?? ''}
          membersCount={everyone.length}
          managementCount={management.length}
          members={pickable}
          initial={initial}
        />

        <section className="card flex flex-col gap-4 p-[22px]" aria-labelledby="sent-h">
          <div className="flex flex-col gap-1">
            <h2 id="sent-h" className="font-display m-0 text-[22px] font-extrabold">
              Sent emails
            </h2>
            <p className="text-ink-muted m-0 text-sm">The last 25 emails sent from this tab, newest first. Every admin sees this list.</p>
          </div>
          {blasts?.length ? (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {blasts.map((b) => {
                const c = counts.get(b.id) ?? { sent: 0, failed: 0 };
                const at = new Date(b.created_at);
                return (
                  <li key={b.id} className="border-line flex flex-col gap-2 rounded-[14px] border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="font-display m-0 text-[17px] font-bold break-words">{b.subject}</p>
                        <p className="text-ink-muted m-0 text-sm">
                          {formatMeetingDate(at)} at {formatMeetingTime(at)} PT · by {b.sent_by_name} · {blastAudienceLabels[b.audience]}
                          {b.extra_emails.length ? ` + ${b.extra_emails.length} extra` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill tone="green">
                          Sent {c.sent} of {b.recipient_count}
                        </Pill>
                        {c.failed ? <Pill tone="red">{c.failed} failed</Pill> : null}
                      </div>
                    </div>
                    <details className="text-sm">
                      <summary className="cursor-pointer font-semibold">Show the message</summary>
                      <pre className="mt-2 font-sans text-sm leading-relaxed whitespace-pre-wrap">{b.body}</pre>
                    </details>
                    <div className="flex flex-wrap items-center gap-3">
                      <Link href={`/admin/email?from=${b.id}#compose`} className="btn btn-outline btn-sm">
                        Use again
                      </Link>
                      {c.failed ? <RetryBlastButton id={b.id} failed={c.failed} /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No emails sent yet">Emails you send from this tab will be listed here.</EmptyState>
          )}
        </section>
      </div>
    </div>
  );
}
