import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireMember } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ToolShell } from '@/components/tools/ToolShell';
import { getToolProfile } from '@/lib/data/tools';
import { DebtWorkspace } from './DebtWorkspace';

export const metadata: Metadata = { title: 'Unpaid invoice', robots: { index: false, follow: false } };

/** One unpaid invoice in the past-due recovery kit (owner, 2026-12-10). Only its owner can open it (RLS). */
export default async function DebtPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const viewer = await requireMember(`/tools/past-due/${id}`);
  const supabase = await createClient();
  const [debtRes, stepsRes, me] = await Promise.all([
    supabase.from('member_debts').select('*').eq('id', id).maybeSingle(),
    supabase.from('member_debt_steps').select('*').eq('debt_id', id).order('done_on', { ascending: true }).order('created_at', { ascending: true }),
    getToolProfile(viewer.profile, viewer.email),
  ]);
  const debt = debtRes.data;
  if (!debt) notFound();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  return (
    <ToolShell title={debt.client_name} lead={`${debt.description}. Past-due recovery kit: private to you.`}>
      <p className="m-0 text-sm">
        <Link href="/tools/past-due">← All unpaid invoices</Link>
      </p>
      <DebtWorkspace
        debt={debt}
        steps={stepsRes.data ?? []}
        today={today}
        me={{ name: me.name, business: me.business, contact: [me.phone, me.email].filter(Boolean).join(' · ') }}
      />
    </ToolShell>
  );
}
