'use client';

import { useActionState } from 'react';
import { retryBlast } from '@/app/actions/email-blast';
import { SubmitButton } from '@/components/forms';
import { idle } from '@/lib/validation';

/** Sent emails → "Try again": resend a blast only to the people it could not reach. */
export function RetryBlastButton({ id, failed }: { id: string; failed: number }) {
  const [state, action] = useActionState(retryBlast, idle);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={id} />
      <SubmitButton pendingText="Sending…" className="btn btn-outline btn-sm">
        Try again for the {failed} that failed
      </SubmitButton>
      {state.message ? (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`m-0 text-sm font-semibold ${state.status === 'error' ? 'text-red' : 'text-green-ink'}`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
