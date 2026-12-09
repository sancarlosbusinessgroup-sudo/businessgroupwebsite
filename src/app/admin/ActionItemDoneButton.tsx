'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

/**
 * DONE / Undo for one of the Overview's "Items that Need Immediate Action" (owner, 2026-12-09). Marking it done hides
 * it from the list and the notification bell for every admin; Undo puts it back.
 */
export function ActionItemDoneButton({ itemKey, title, done }: { itemKey: string; title: string; done: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  const save = async () => {
    setFailed(false);
    const r = await fetch('/api/admin/action-items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: itemKey, title, done: !done }),
    }).catch(() => null);
    if (!r?.ok) {
      setFailed(true);
      return;
    }
    startTransition(() => router.refresh());
  };

  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void save()}
        disabled={pending}
        aria-label={`${done ? 'Undo done' : 'Mark done'}: ${title}`}
        className={done ? 'btn btn-outline btn-sm' : 'btn btn-outline btn-sm tracking-wide'}
      >
        {pending ? 'Saving…' : done ? 'Undo' : 'DONE'}
      </button>
      {failed ? (
        <span role="alert" className="text-red text-sm font-semibold">
          That didn’t save. Please try again.
        </span>
      ) : null}
    </span>
  );
}
