'use client';

import { useActionState, useState } from 'react';
import { SelectField, SubmitButton, TextArea, TextField } from '@/components/forms';
import { useClientValidation } from '@/components/useClientValidation';
import { Notice } from '@/components/ui';
import { closedBusinessSchema, idle } from '@/lib/validation';
import { fileClosedBusiness } from '../actions/member';
import { withFilingNotice } from '@/components/FilingNoticeDialog';

// Opens the "counts now / waits for confirmation" pop-up after a filing (owner, 2026-11-26).
const fileClosedBusinessWithNotice = withFilingNotice(fileClosedBusiness);

type Option = { id: string; label: string };
type Direction = 'gave' | 'received';

const SIDES: readonly [Direction, string, string][] = [
  ['received', 'I received this business', 'Another member referred a client to me (or was my client themselves).'],
  ['gave', 'I gave this business', 'I referred a client to another member.'],
];

/**
 * Same fields as "Give a referral", but saved already marked closed business (owner, 2026-10-25).
 * The member first says which side they were on (owner, 2026-12-04), so the member who received the
 * business can file it too: before, it was always saved as the filer's referral, which reversed it.
 */
export function FileClosedBusinessForm({ members, today }: { members: Option[]; today: string }) {
  const [state, action] = useActionState(fileClosedBusinessWithNotice, idle);
  const { clientErrors, onSubmit } = useClientValidation(closedBusinessSchema);
  const errors = clientErrors ?? state.errors ?? {};
  const v = state.status === 'error' ? (state.values ?? {}) : {};
  const initial = v.direction === 'gave' || v.direction === 'received' ? (v.direction as Direction) : null;
  return (
    <form
      action={action}
      onSubmit={onSubmit}
      noValidate
      className="card flex min-w-0 flex-[2_1_320px] flex-col gap-3.5 p-[22px]"
      aria-labelledby="file-closed-h"
      key={state.status === 'success' ? state.message : 'form'}
    >
      <h2 id="file-closed-h" className="h3">
        File a closed business
      </h2>
      <p className="text-ink-soft m-0 text-[15px]">
        Business that was never filed as a referral? File it here, already marked <strong>Closed business</strong>. Either member can file it.
      </p>
      {state.status === 'success' ? <Notice tone="success">{state.message}</Notice> : null}
      {state.status === 'error' && state.message ? <Notice tone="error">{state.message}</Notice> : null}
      <FormFields key={`fields-${state.status}`} members={members} today={today} errors={errors} v={v} initial={initial} />
      <SubmitButton pendingText="Filing…">File closed business</SubmitButton>
    </form>
  );
}

function FormFields({
  members,
  today,
  errors,
  v,
  initial,
}: {
  members: Option[];
  today: string;
  errors: Record<string, string>;
  v: Record<string, string>;
  initial: Direction | null;
}) {
  const [side, setSide] = useState<Direction | null>(initial);
  const received = side === 'received';
  return (
    <>
      <fieldset
        className="border-line m-0 flex flex-col gap-2 rounded-xl border p-4"
        aria-describedby={errors.direction ? 'direction-error' : undefined}
        data-testid="closed-direction"
      >
        <legend className="label px-1.5">
          Which side were you on?
          <span className="text-red" aria-hidden="true">
            {' '}
            *
          </span>
        </legend>
        {SIDES.map(([value, label, hint]) => (
          <label key={value} className="flex min-h-11 items-start gap-2.5">
            <input
              type="radio"
              name="direction"
              value={value}
              checked={side === value}
              onChange={() => setSide(value)}
              className="mt-0.5 h-5 w-5 flex-none accent-[var(--teal)]"
            />
            <span>
              <strong>{label}</strong>
              <span className="text-ink-soft block text-sm">{hint}</span>
            </span>
          </label>
        ))}
        {errors.direction ? (
          <p className="error-text m-0" id="direction-error">
            {errors.direction}
          </p>
        ) : null}
      </fieldset>
      <SelectField
        name="toId"
        label={side === null ? 'Other member' : received ? 'Member who referred it to you' : 'Member you referred it to'}
        required
        defaultValue={v.toId ?? ''}
        error={errors.toId}
      >
        <option value="">Choose a member</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </SelectField>
      <TextField
        name="contactName"
        label="Client's name"
        required
        defaultValue={v.contactName}
        error={errors.contactName}
        help={received ? 'Who the business was for. If the member was your client themselves, enter their name.' : undefined}
      />
      <TextField name="prospectPhone" type="tel" label="Phone" defaultValue={v.prospectPhone} error={errors.prospectPhone} />
      <TextField name="prospectEmail" type="email" label="Email" defaultValue={v.prospectEmail} error={errors.prospectEmail} />
      <TextField
        name="amount"
        inputMode="decimal"
        label="Value of the business ($)"
        placeholder="e.g. 2,500"
        defaultValue={v.amount}
        error={errors.amount}
        help={received ? 'You can correct it later under Closed business I received.' : 'The member who received the business can correct it later.'}
      />
      <TextArea name="notes" label="Notes" defaultValue={v.notes} error={errors.notes} />
      <div className="max-w-xs">
        <TextField
          name="referredOn"
          type="date"
          label="Date the business closed"
          max={today}
          defaultValue={v.referredOn ?? today}
          error={errors.referredOn}
          help="Any past date is fine, e.g. a deal from last month."
        />
      </div>
    </>
  );
}
