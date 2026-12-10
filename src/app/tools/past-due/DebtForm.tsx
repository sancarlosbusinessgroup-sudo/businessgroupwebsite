'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveDebt, type DebtInput } from '@/app/actions/tools';

type Initial = Partial<Record<keyof DebtInput, string>>;

/** Add or edit an unpaid invoice. */
export function DebtForm({ id = null, initial = {}, memberName }: { id?: string | null; initial?: Initial; memberName: string }) {
  const router = useRouter();
  const [v, setV] = useState<Record<string, string>>({ agreement: 'written', ...initial });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  const field = (k: string, label: string, props: Record<string, unknown> = {}, required = false) => (
    <div>
      <label className="label" htmlFor={`debt-${k}`}>
        {label}
        {required ? (
          <span className="text-red" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      <input
        id={`debt-${k}`}
        className="field"
        value={v[k] ?? ''}
        onChange={set(k)}
        aria-invalid={errors[k] ? true : undefined}
        aria-required={required || undefined}
        aria-describedby={errors[k] ? `debt-${k}-err` : undefined}
        {...props}
      />
      {errors[k] ? (
        <p className="error-text m-0" id={`debt-${k}-err`}>
          {errors[k]}
        </p>
      ) : null}
    </div>
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      aria-label={id ? 'Edit this invoice' : 'Add an unpaid invoice'}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await saveDebt(id, v as DebtInput);
        setBusy(false);
        setErrors(r.ok ? {} : (r.errors ?? {}));
        setMsg({ ok: r.ok, text: r.message ?? '' });
        if (r.ok) {
          if (!id && r.id) router.push(`/tools/past-due/${r.id}`);
          else router.refresh();
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {field('clientName', 'Client’s name', { maxLength: 120 }, true)}
        {field('description', 'What the work was', { maxLength: 500, placeholder: 'Bathroom tile repair, Nov 3' }, true)}
        {field('amount', 'Invoice total ($)', { inputMode: 'decimal', placeholder: '450.00' }, true)}
        {field('paid', 'Already paid ($)', { inputMode: 'decimal', placeholder: '0' })}
        {field('dueDate', 'Date it was due', { type: 'date' }, true)}
        {field('invoiceDate', 'Invoice date', { type: 'date' })}
        {field('invoiceNumber', 'Invoice number', { maxLength: 60 })}
        <div>
          <label className="label" htmlFor="debt-agreement">
            How the job was agreed
          </label>
          <select id="debt-agreement" className="field" value={v.agreement ?? 'written'} onChange={set('agreement')}>
            <option value="written">In writing (contract, quote, email or text)</option>
            <option value="oral">Spoken only</option>
          </select>
        </div>
        {field('clientEmail', 'Client’s email', { type: 'email', maxLength: 200 })}
        {field('clientPhone', 'Client’s phone', { type: 'tel', maxLength: 30 })}
      </div>
      {field('clientAddress', 'Client’s mailing address (for the final letter)', { maxLength: 300 })}
      <div>
        <label className="label" htmlFor="debt-pay">
          How the client can pay you
        </label>
        <textarea
          id="debt-pay"
          className="field"
          maxLength={600}
          value={v.payInstructions ?? ''}
          onChange={set('payInstructions')}
          placeholder={`Zelle to ${memberName.split(' ')[0]}'s phone, a check to my business name, or the link on the invoice`}
        />
      </div>
      <div>
        <label className="label" htmlFor="debt-notes">
          Private notes
        </label>
        <textarea id="debt-notes" className="field" maxLength={4000} value={v.notes ?? ''} onChange={set('notes')} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : id ? 'Save changes' : 'Add and start the ladder'}
        </button>
        <p role="status" aria-live="polite" className={`m-0 text-[15px] font-semibold ${msg?.ok ? 'text-green-ink' : 'text-red'}`}>
          {msg?.text ?? ''}
        </p>
      </div>
    </form>
  );
}
