'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { deleteDebt, deleteDebtStep, recordDebtStep, saveDebtPlan, setDebtStatus, type DebtStepInput } from '@/app/actions/tools';
import { CopyButton, download } from '@/components/tools/client';
import { Pill } from '@/components/ui';
import type { Tables } from '@/lib/database.types';
import { demandLetterPdf, evidencePackPdf } from '@/lib/tools/debt-pdf';
import {
  SMALL_CLAIMS,
  addDays,
  channelLabels,
  deadlineToSue,
  finalDemandLetter,
  firmMessage,
  formatDay,
  friendlyMessage,
  ladder,
  money,
  nextAllowedContact,
  nextStep,
  owedCents,
  planOfferMessage,
  stepLabels,
  type DebtStepKind,
  type LetterInput,
} from '@/lib/tools/debts';
import { DebtForm } from '../DebtForm';

type Debt = Tables<'member_debts'>;
type Step = Tables<'member_debt_steps'>;
type Plan = { instalments: { due: string; cents: number; paid: boolean }[]; accepted_on: string | null } | null;

const centsToText = (c: number | null) => (c ? (c / 100).toFixed(2) : '');

export function DebtWorkspace({
  debt,
  steps,
  today,
  me,
}: {
  debt: Debt;
  steps: Step[];
  today: string;
  me: { name: string; business: string; contact: string };
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const plan = (debt.plan ?? null) as Plan;
  const owed = owedCents(debt);
  const next = nextStep(debt, steps, today);
  const allowed = nextAllowedContact(steps);
  const deadline = deadlineToSue(debt);
  const [planCount, setPlanCount] = useState(3);
  const [planStart, setPlanStart] = useState(addDays(today, 7));

  const letter: LetterInput = useMemo(
    () => ({
      memberName: me.name,
      business: me.business,
      memberContact: me.contact,
      clientName: debt.client_name,
      description: debt.description,
      invoiceNumber: debt.invoice_number,
      invoiceDate: debt.invoice_date,
      dueDate: debt.due_date,
      amountCents: debt.amount_cents,
      paidCents: debt.paid_cents,
      payInstructions: debt.pay_instructions,
      today,
      instalments: plan?.instalments,
    }),
    [debt, me, today, plan],
  );

  const message = (step: DebtStepKind | undefined) => {
    if (step === 'friendly') return friendlyMessage(letter);
    if (step === 'firm') return firmMessage(letter);
    if (step === 'plan_offer' && plan?.instalments.length) return planOfferMessage(letter);
    return null;
  };
  const current = next ? message(next.step) : null;

  async function act(p: Promise<{ ok: boolean; message?: string }>) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    setMsg({ ok: r.ok, text: r.message ?? '' });
    if (r.ok) router.refresh();
  }
  const record = (input: DebtStepInput) => act(recordDebtStep(debt.id, input));

  const statusPill =
    debt.status === 'paid' ? (
      <Pill tone="green">Paid</Pill>
    ) : debt.status === 'disputed' ? (
      <Pill tone="red">Disputed: reminders paused</Pill>
    ) : debt.status === 'plan' ? (
      <Pill tone="teal">On a payment plan</Pill>
    ) : debt.status === 'closed' ? (
      <Pill tone="gray">Closed</Pill>
    ) : (
      <Pill tone="amber">Open</Pill>
    );

  return (
    <div className="flex flex-col gap-6">
      <section className="card flex flex-wrap items-center gap-x-8 gap-y-3 p-6" aria-label="Summary">
        <div>
          <p className="text-ink-muted m-0 text-sm">Still owed</p>
          <p className="font-display text-heading m-0 text-3xl font-extrabold">{money(owed)}</p>
        </div>
        <div className="text-[15px]">
          <p className="m-0">
            Total {money(debt.amount_cents)} · paid {money(debt.paid_cents)}
          </p>
          <p className="m-0">Due {formatDay(debt.due_date)}</p>
        </div>
        {statusPill}
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing((x) => !x)}>
            {editing ? 'Close editing' : 'Edit details'}
          </button>
          {debt.status === 'paid' || debt.status === 'closed' ? (
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act(setDebtStatus(debt.id, 'open'))}>
              Reopen
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act(setDebtStatus(debt.id, 'paid'))}>
                Mark as paid
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act(setDebtStatus(debt.id, 'closed'))}>
                Close (write off)
              </button>
            </>
          )}
        </div>
      </section>

      {editing ? (
        <section className="card p-6" aria-label="Edit details">
          <DebtForm
            id={debt.id}
            memberName={me.name}
            initial={{
              clientName: debt.client_name,
              clientEmail: debt.client_email ?? '',
              clientPhone: debt.client_phone ?? '',
              clientAddress: debt.client_address ?? '',
              description: debt.description,
              amount: centsToText(debt.amount_cents),
              paid: centsToText(debt.paid_cents),
              invoiceNumber: debt.invoice_number ?? '',
              invoiceDate: debt.invoice_date ?? '',
              dueDate: debt.due_date,
              agreement: debt.agreement as 'written' | 'oral',
              payInstructions: debt.pay_instructions ?? '',
              notes: debt.notes ?? '',
            }}
          />
        </section>
      ) : null}

      <p role="status" aria-live="polite" className={`m-0 min-h-6 text-[15px] font-semibold ${msg?.ok ? 'text-green-ink' : 'text-red'}`}>
        {msg?.text ?? ''}
      </p>

      {debt.status === 'disputed' ? (
        <p className="bg-red-tint m-0 rounded-xl p-4 font-semibold" role="note">
          The client disputes this debt, so reminders are paused. Get advice before going further: a BARP attorney member can help, or the court’s small claims
          advisor.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="card flex flex-col gap-4 p-6" aria-labelledby="ladder-h">
          <h2 id="ladder-h" className="h3 m-0">
            The ladder
          </h2>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {ladder.map((r, i) => {
              const done = next ? i < next.index : debt.status !== 'open';
              const isNext = next?.index === i;
              return (
                <li key={i} className={`flex items-start gap-3 rounded-xl p-3 ${isNext ? 'bg-teal-tint' : ''}`}>
                  <span
                    aria-hidden="true"
                    className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-teal text-on-teal' : 'border-line border bg-white'}`}
                  >
                    {done ? '✓' : i + 1}
                  </span>
                  <span>
                    <span className="block font-bold">
                      {r.title} <span className="text-ink-muted text-sm font-normal">· {formatDay(addDays(debt.due_date, r.day))}</span>
                      {isNext ? <span className="sr-only"> (next step)</span> : done ? <span className="sr-only"> (done)</span> : null}
                    </span>
                    <span className="text-ink-soft block text-sm">{r.summary}</span>
                  </span>
                </li>
              );
            })}
          </ol>

          {next ? (
            <div className="border-line flex flex-col gap-3 rounded-xl border p-4">
              <h3 className="font-display m-0 text-lg font-bold">Next: {next.title}</h3>
              {allowed && allowed > today ? (
                <p className="text-ink-soft m-0 text-sm">The kit keeps to one reminder a week. The next one can go on {formatDay(allowed)}.</p>
              ) : null}
              {next.step === 'plan_offer' && !plan?.instalments.length ? (
                <PlanBuilder
                  count={planCount}
                  setCount={setPlanCount}
                  start={planStart}
                  setStart={setPlanStart}
                  owed={owed}
                  busy={busy}
                  onSave={() => act(saveDebtPlan(debt.id, planCount, planStart))}
                />
              ) : null}
              {current ? (
                <>
                  <p className="m-0 text-sm font-semibold">Subject: {current.subject}</p>
                  <p className="bg-teal-tint text-ink m-0 rounded-xl p-3 text-[15px] whitespace-pre-wrap">{current.body}</p>
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={current.body} label="Copy message" />
                    {debt.client_email ? (
                      <a
                        className="btn btn-outline btn-sm"
                        href={`mailto:${encodeURIComponent(debt.client_email)}?subject=${encodeURIComponent(current.subject)}&body=${encodeURIComponent(current.body)}`}
                      >
                        Open in my email
                      </a>
                    ) : null}
                    {debt.client_phone ? (
                      <a className="btn btn-outline btn-sm" href={`sms:${debt.client_phone.replace(/[^0-9+]/g, '')}?&body=${encodeURIComponent(current.body)}`}>
                        Open in my texts
                      </a>
                    ) : null}
                  </div>
                  <p className="text-ink-muted m-0 text-sm">Change the wording if you like. Then record it as sent:</p>
                  <SentButtons busy={busy} onSent={(channel) => record({ step: next.step, doneOn: today, channel })} />
                </>
              ) : null}
              {next.step === 'final_demand' ? (
                <>
                  <p className="m-0 text-[15px]">
                    A formal letter with a 10-day deadline. Send it by email <strong>and</strong> by post, and keep a copy.
                    {!debt.client_address ? ' Add the client’s mailing address under Edit details first.' : ''}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        const l = finalDemandLetter(letter);
                        download(
                          await demandLetterPdf(l.paragraphs, debt.client_address),
                          `final-demand-${debt.client_name.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`,
                        );
                      }}
                    >
                      Download the letter (PDF)
                    </button>
                  </div>
                  <SentButtons busy={busy} onSent={(channel) => record({ step: 'final_demand', doneOn: today, channel })} />
                </>
              ) : null}
            </div>
          ) : debt.status === 'open' && owed > 0 ? (
            <p className="m-0">Every step is done. See “If they still don’t pay” below.</p>
          ) : null}
        </section>

        <div className="flex flex-col gap-6">
          <RecordForm busy={busy} today={today} onRecord={record} />

          {plan?.instalments.length ? (
            <section className="card flex flex-col gap-3 p-6" aria-labelledby="plan-h">
              <h2 id="plan-h" className="h3 m-0">
                Payment plan
              </h2>
              <ol className="m-0 list-decimal pl-5">
                {plan.instalments.map((p, i) => (
                  <li key={i}>
                    {money(p.cents)} by {formatDay(p.due)}
                  </li>
                ))}
              </ol>
              {debt.status !== 'plan' ? (
                <>
                  <p className="bg-teal-tint text-ink m-0 rounded-xl p-3 text-[15px] whitespace-pre-wrap">{planOfferMessage(letter).body}</p>
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={planOfferMessage(letter).body} label="Copy offer" />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={busy}
                      onClick={() => record({ step: 'plan_accepted', doneOn: today, note: 'Client agreed to the plan' })}
                    >
                      Client accepted
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-ink-soft m-0 text-sm">Accepted. Record each payment as it arrives.</p>
              )}
            </section>
          ) : null}

          <section className="card flex flex-col gap-3 p-6" aria-labelledby="further-h">
            <h2 id="further-h" className="h3 m-0">
              If they still don’t pay
            </h2>
            <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[15px]">
              <li>
                <strong>Small claims court</strong> (California): up to {money(SMALL_CLAIMS.individualCents)} if you’re suing as yourself or a sole proprietor,
                up to {money(SMALL_CLAIMS.businessCents)} for a company. No lawyers in the courtroom; the court has small claims advisors who can help.{' '}
                <a href="https://selfhelp.courts.ca.gov/small-claims-basics" target="_blank" rel="noopener noreferrer">
                  California Courts: small claims<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
              <li>
                <strong>Deadline to file:</strong> about {formatDay(deadline)} (
                {debt.agreement === 'oral' ? '2 years for a spoken agreement' : '4 years for a written agreement'}). A guide only.
              </li>
              <li>
                <strong>Ask a BARP member:</strong> an attorney or collections professional in the group. <Link href="/members">Find one in the Directory</Link>
                .
              </li>
            </ul>
            <button
              type="button"
              className="btn btn-outline btn-sm self-start"
              onClick={async () =>
                download(
                  await evidencePackPdf({ memberName: me.name, business: me.business, today, debt, steps, deadlineToSue: deadline }),
                  `payment-record-${debt.client_name.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`,
                )
              }
            >
              Download the evidence pack (PDF)
            </button>
          </section>
        </div>
      </div>

      <section className="card flex flex-col gap-3 p-6" aria-labelledby="history-h">
        <h2 id="history-h" className="h3 m-0">
          History
        </h2>
        {steps.length ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {steps.map((s) => (
              <li key={s.id} className="border-line-soft flex flex-wrap items-baseline gap-2 border-b pb-2 last:border-0">
                <span className="w-36 flex-none font-semibold">{formatDay(s.done_on)}</span>
                <span className="min-w-0 flex-1">
                  {stepLabels[s.step as DebtStepKind] ?? s.step}
                  {s.channel ? ` (${channelLabels[s.channel as keyof typeof channelLabels]})` : ''}
                  {s.cents ? `: ${money(s.cents)}` : ''}
                  {s.note ? <span className="text-ink-soft"> · {s.note}</span> : null}
                </span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={busy}
                  onClick={() => act(deleteDebtStep(debt.id, s.id))}
                  aria-label={`Remove ${stepLabels[s.step as DebtStepKind] ?? s.step} on ${formatDay(s.done_on)}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-soft m-0">Nothing recorded yet.</p>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {confirmDelete ? (
          <>
            <span className="font-semibold">Delete this invoice and its history?</span>
            <button
              type="button"
              className="btn btn-sm bg-red text-white"
              disabled={busy}
              onClick={async () => {
                const r = await deleteDebt(debt.id);
                if (r.ok) router.push('/tools/past-due');
                else setMsg({ ok: false, text: r.message ?? '' });
              }}
            >
              Yes, delete
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmDelete(true)}>
            Delete this invoice
          </button>
        )}
      </div>
    </div>
  );
}

function SentButtons({ busy, onSent }: { busy: boolean; onSent: (channel: 'email' | 'text' | 'post' | 'phone') => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Record as sent">
      {(['email', 'text', 'post', 'phone'] as const).map((c) => (
        <button key={c} type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => onSent(c)}>
          Sent by {channelLabels[c].toLowerCase()}
        </button>
      ))}
    </div>
  );
}

function PlanBuilder({
  count,
  setCount,
  start,
  setStart,
  owed,
  busy,
  onSave,
}: {
  count: number;
  setCount: (n: number) => void;
  start: string;
  setStart: (s: string) => void;
  owed: number;
  busy: boolean;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[15px]">Split the {money(owed)} into equal monthly payments.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="plan-count">
            Payments
          </label>
          <select id="plan-count" className="field w-28" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="plan-start">
            First payment
          </label>
          <input id="plan-start" type="date" className="field" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={onSave}>
          Make the plan
        </button>
      </div>
    </div>
  );
}

function RecordForm({ busy, today, onRecord }: { busy: boolean; today: string; onRecord: (i: DebtStepInput) => void }) {
  const [step, setStep] = useState<'payment' | 'client_reply' | 'dispute' | 'note'>('payment');
  const [doneOn, setDoneOn] = useState(today);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  return (
    <form
      noValidate
      className="card flex flex-col gap-3 p-6"
      aria-labelledby="record-h"
      onSubmit={(e) => {
        e.preventDefault();
        onRecord({ step, doneOn, amount, note });
        setAmount('');
        setNote('');
      }}
    >
      <h2 id="record-h" className="h3 m-0">
        Record something
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="rec-step">
            What happened
          </label>
          <select id="rec-step" className="field" value={step} onChange={(e) => setStep(e.target.value as typeof step)}>
            <option value="payment">Payment received</option>
            <option value="client_reply">Client replied</option>
            <option value="dispute">Client disputes the debt</option>
            <option value="note">Note</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rec-date">
            Date
          </label>
          <input id="rec-date" type="date" className="field" value={doneOn} onChange={(e) => setDoneOn(e.target.value)} />
        </div>
      </div>
      {step === 'payment' ? (
        <div>
          <label className="label" htmlFor="rec-amount">
            Amount ($)
          </label>
          <input id="rec-amount" className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor="rec-note">
          Note
        </label>
        <textarea id="rec-note" className="field min-h-[80px]" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-outline self-start" disabled={busy}>
        Record it
      </button>
    </form>
  );
}
