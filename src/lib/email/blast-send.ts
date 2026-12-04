// Admin → Email Blast: who gets a blast, and sending it (owner, 2026-12-05). Server-only: uses the service role to read
// members' private email addresses. Each person gets a given blast once (email_log, kind 'email_blast').
import 'server-only';

import { createAdminClient } from '../supabase/admin';
import { blastEmail, type BlastAudience } from './blast';
import { RETRY_MARK, deliver, inRetryScope, loadRecipients, siteUrl } from './notify';
import type { Tables } from '../database.types';

export const BLAST_KIND = 'email_blast';
export const BLAST_TEST_KIND = 'email_blast_test';

export type BlastPerson = { email: string; name: string | null; firstName: string | null; profileId: string | null };

/** Everyone a blast would go to: the members in the audience (never past members), then any extra addresses. */
export async function blastRecipients(o: { audience: BlastAudience; selectedIds: string[]; extraEmails: string[] }): Promise<BlastPerson[]> {
  const db = createAdminClient();
  if (!db) return [];
  let ids: string[] = [];
  if (o.audience === 'members' || o.audience === 'management') {
    let q = db.from('profiles').select('id').eq('status', 'approved');
    if (o.audience === 'management') q = q.eq('role', 'admin');
    const { data } = await q;
    ids = (data ?? []).map((r) => r.id);
  } else if (o.selectedIds.length) {
    const { data } = await db.from('profiles').select('id').eq('status', 'approved').in('id', o.selectedIds);
    ids = (data ?? []).map((r) => r.id);
  }
  const people = [...(await loadRecipients(ids)).values()]
    .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`))
    .map((r): BlastPerson => ({ email: r.email, name: `${r.firstName} ${r.lastName}`.trim(), firstName: r.firstName, profileId: r.id }));
  const seen = new Set(people.map((p) => p.email.toLowerCase()));
  for (const e of o.extraEmails) {
    const email = e.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    people.push({ email, name: null, firstName: null, profileId: null });
  }
  return people;
}

/** Run `fn` over the list, a few at a time, so a 40-person blast finishes well inside the page's time limit. */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

export type BlastResult = { sent: number; failed: number; skipped: number; already: number };

type BlastRow = Pick<Tables<'email_blasts'>, 'id' | 'subject' | 'heading' | 'body' | 'button_label' | 'button_url' | 'greeting' | 'sent_by_name'>;

function build(blast: BlastRow, person: Pick<BlastPerson, 'firstName' | 'profileId'>) {
  return blastEmail({
    siteUrl: siteUrl(),
    subject: blast.subject,
    heading: blast.heading,
    body: blast.body,
    buttonLabel: blast.button_label,
    buttonUrl: blast.button_url,
    greeting: blast.greeting,
    senderName: blast.sent_by_name,
    firstName: person.firstName,
    member: !!person.profileId,
  });
}

/** Send a saved blast to everyone on the list. Someone who already had this blast is skipped (counted in `already`). */
export async function sendBlast(blast: BlastRow, people: BlastPerson[], replyTo: { email: string; name: string } | null): Promise<BlastResult> {
  const r: BlastResult = { sent: 0, failed: 0, skipped: 0, already: 0 };
  await eachLimited(people, 5, async (p) => {
    const status = await deliver({
      kind: BLAST_KIND,
      dedupeKey: blast.id,
      to: { email: p.email, name: p.name ?? undefined, profileId: p.profileId },
      email: build(blast, p),
      replyTo: replyTo ?? undefined,
    });
    if (status === 'sent') r.sent++;
    else if (status === 'failed') r.failed++;
    else if (status === 'duplicate') r.already++;
    else r.skipped++;
  });
  return r;
}

/** Send a blast again only to the people it failed for (an admin pressed "Try again"). */
export async function retryBlastFailures(blast: BlastRow, replyTo: { email: string; name: string } | null): Promise<BlastResult | null> {
  const db = createAdminClient();
  if (!db) return null;
  const { data: rows } = await db
    .from('email_log')
    .select('id, recipient, profile_id')
    .eq('kind', BLAST_KIND)
    .eq('dedupe_key', blast.id)
    .eq('status', 'failed');
  if (!rows?.length) return { sent: 0, failed: 0, skipped: 0, already: 0 };
  await db
    .from('email_log')
    .update({ error: RETRY_MARK })
    .in(
      'id',
      rows.map((x) => x.id),
    );
  const members = await loadRecipients(rows.map((x) => x.profile_id).filter((x): x is string => !!x));
  const people: BlastPerson[] = rows.map((x) => {
    const m = x.profile_id ? members.get(x.profile_id) : undefined;
    return { email: x.recipient, name: m ? `${m.firstName} ${m.lastName}` : null, firstName: m?.firstName ?? null, profileId: x.profile_id };
  });
  return inRetryScope(() => sendBlast(blast, people, replyTo));
}

/** Sent / failed counts per blast, from email_log. */
export async function blastDeliveryCounts(ids: string[]): Promise<Map<string, { sent: number; failed: number }>> {
  const out = new Map<string, { sent: number; failed: number }>();
  const db = createAdminClient();
  if (!db || !ids.length) return out;
  const { data } = await db.from('email_log').select('dedupe_key, status').eq('kind', BLAST_KIND).in('dedupe_key', ids);
  for (const row of data ?? []) {
    const c = out.get(row.dedupe_key) ?? { sent: 0, failed: 0 };
    if (row.status === 'sent') c.sent++;
    else if (row.status === 'failed') c.failed++;
    out.set(row.dedupe_key, c);
  }
  return out;
}
