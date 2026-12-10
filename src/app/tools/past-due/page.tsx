import type { Metadata } from 'next';
import Link from 'next/link';
import { requireMember } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ToolShell } from '@/components/tools/ToolShell';
import { Pill } from '@/components/ui';
import { formatDay, money, nextStep, owedCents } from '@/lib/tools/debts';
import { DebtForm } from './DebtForm';

export const metadata: Metadata = { title: 'Past-due recovery kit', robots: { index: false, follow: false } };

const statusPill = {
  open: ['amber', 'Open'],
  plan: ['teal', 'On a payment plan'],
  paid: ['green', 'Paid'],
  disputed: ['red', 'Disputed: paused'],
  closed: ['gray', 'Closed'],
} as const;

/** Tools → Past-due recovery kit (owner, 2026-12-10, tool 34). Private to the member. */
export default async function PastDuePage() {
  const viewer = await requireMember('/tools/past-due');
  const supabase = await createClient();
  const [debtsRes, stepsRes] = await Promise.all([
    supabase.from('member_debts').select('*').order('due_date', { ascending: true }),
    supabase.from('member_debt_steps').select('debt_id, step, done_on'),
  ]);
  const debts = debtsRes.data ?? [];
  const steps = stepsRes.data ?? [];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  const open = debts.filter((d) => d.status === 'open' || d.status === 'plan' || d.status === 'disputed');
  const owed = open.reduce((a, d) => a + owedCents(d), 0);

  return (
    <ToolShell
      title="Past-due recovery kit"
      lead="For clients who haven’t paid. A step-by-step ladder from a friendly reminder to a final written demand, a payment plan, and an evidence pack if it goes further."
    >
      <p className="bg-amber-tint m-0 max-w-[860px] rounded-xl p-4 text-[15px]" role="note">
        <strong>Private to you.</strong> Nobody else, admins included, can see these clients or amounts. <strong>Not legal advice:</strong> the wording is calm
        and factual on purpose. If a client disputes the debt, stop and get advice. Collection laws in California apply to businesses collecting their own debts
        too.
      </p>

      <section className="card flex flex-col gap-4 p-6" aria-labelledby="pd-list-h">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="pd-list-h" className="h3 m-0">
            Your unpaid invoices
          </h2>
          {open.length ? (
            <span className="text-ink-soft">
              {open.length} open · {money(owed)} outstanding
            </span>
          ) : null}
        </div>
        {debts.length ? (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {debts.map((d) => {
              const next = nextStep(
                d,
                steps.filter((s) => s.debt_id === d.id),
                today,
              );
              const [tone, label] = statusPill[d.status as keyof typeof statusPill] ?? statusPill.open;
              return (
                <li key={d.id}>
                  <Link
                    href={`/tools/past-due/${d.id}`}
                    className="border-line hover:border-teal flex flex-wrap items-center gap-3 rounded-xl border p-4 no-underline"
                  >
                    <span className="min-w-0 flex-[1_1_240px]">
                      <span className="text-heading block font-bold">{d.client_name}</span>
                      <span className="text-ink-soft block text-sm">
                        {d.description} · due {formatDay(d.due_date)}
                      </span>
                    </span>
                    <span className="font-display text-heading text-lg font-extrabold">{money(owedCents(d))}</span>
                    <Pill tone={tone}>{label}</Pill>
                    {next ? (
                      <span className={`w-full text-sm font-semibold ${next.overdue ? 'text-red' : 'text-ink-soft'}`}>
                        Next: {next.title} ({next.due <= today ? 'now' : formatDay(next.due)})
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-ink-soft m-0">Nothing here yet. Add an unpaid invoice below to start its reminder ladder.</p>
        )}
      </section>

      <section className="card flex flex-col gap-4 p-6" aria-labelledby="pd-add-h">
        <h2 id="pd-add-h" className="h3 m-0">
          Add an unpaid invoice
        </h2>
        <DebtForm memberName={`${viewer.profile.first_name} ${viewer.profile.last_name}`} />
      </section>

      <section className="card flex flex-col gap-3 p-6" aria-labelledby="pd-prevent-h">
        <h2 id="pd-prevent-h" className="h3 m-0">
          Get paid without chasing next time
        </h2>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5">
          <li>
            Agree the job, price and due date in writing (an email reply counts). California gives you 4 years to sue on a written agreement, 2 on a spoken one.
          </li>
          <li>Take a deposit for larger jobs.</li>
          <li>Put the due date, how to pay and any late fee on the quote, before work starts.</li>
          <li>Send the invoice the day the work is done, with a link or details to pay.</li>
        </ul>
      </section>
    </ToolShell>
  );
}
