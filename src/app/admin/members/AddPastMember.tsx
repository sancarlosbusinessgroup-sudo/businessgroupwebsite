'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { SubmitButton, TextField } from '@/components/forms';
import { useClientValidation } from '@/components/useClientValidation';
import { Notice } from '@/components/ui';
import { idle, pastMemberSchema } from '@/lib/validation';
import { addPastMember } from '../../actions/past-members';

/** Admin → Members → Past members: "Add a past member" button and its form (owner, 2026-12-04). */
export function AddPastMember() {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(addPastMember, idle);
  const { clientErrors, onSubmit } = useClientValidation(pastMemberSchema);
  const errors = clientErrors ?? state.errors ?? {};
  const v = state.status === 'error' && state.values ? state.values : null;
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the form after each one added, ready for the next.
  useEffect(() => {
    if (state.status === 'success') formRef.current?.reset();
  }, [state]);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <button
          type="button"
          className="btn btn-primary"
          aria-expanded={open}
          aria-controls="add-past-member"
          onClick={() => {
            setOpen((o) => !o);
            if (!open) setTimeout(() => document.getElementById('f-firstName')?.focus(), 0);
          }}
        >
          Add a past member
        </button>
      </div>
      {open ? (
        <form
          ref={formRef}
          id="add-past-member"
          action={action}
          onSubmit={onSubmit}
          noValidate
          className="card flex flex-col gap-4 p-5"
          aria-labelledby="add-past-member-h"
        >
          <h2 id="add-past-member-h" className="h3 m-0">
            Add a past member
          </h2>
          <p className="text-ink-muted m-0 text-sm">
            For someone who left the group but gave a member business. They won&apos;t be in the members directory, can&apos;t sign in and get no emails.
          </p>
          {state.status === 'success' ? <Notice tone="success">{state.message}</Notice> : null}
          {state.status === 'error' && state.message ? <Notice tone="error">{state.message}</Notice> : null}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TextField name="firstName" label="First name" required defaultValue={v?.firstName ?? ''} error={errors.firstName} />
            <TextField name="lastName" label="Last name" required defaultValue={v?.lastName ?? ''} error={errors.lastName} />
            <TextField name="businessName" label="Business name" defaultValue={v?.businessName ?? ''} error={errors.businessName} help="Optional" />
            <TextField name="phone" label="Phone" type="tel" defaultValue={v?.phone ?? ''} error={errors.phone} help="Optional" />
          </div>
          <div className="flex flex-wrap gap-3">
            <SubmitButton pendingText="Adding…">Add past member</SubmitButton>
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
