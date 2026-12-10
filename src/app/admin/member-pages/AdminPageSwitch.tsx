'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { adminSetPageOff } from '@/app/actions/tools';

/** Switches a member's page off (or back on). Asks first before switching off. */
export function AdminPageSwitch({ id, off, label }: { id: string; off: boolean; label: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async (next: boolean) => {
    setBusy(true);
    const r = await adminSetPageOff(id, next);
    setBusy(false);
    setConfirm(false);
    setMsg(r.message ?? '');
    if (r.ok) router.refresh();
  };
  return (
    <div className="flex flex-col items-start gap-1">
      {off ? (
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(false)} aria-label={`Switch on the ${label}`}>
          Switch back on
        </button>
      ) : confirm ? (
        <span className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-sm bg-red text-white" disabled={busy} onClick={() => run(true)} aria-label={`Yes, switch off the ${label}`}>
            Yes, switch off
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </span>
      ) : (
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirm(true)} aria-label={`Switch off the ${label}`}>
          Switch off
        </button>
      )}
      <span role="status" className="text-ink-muted text-sm">
        {msg}
      </span>
    </div>
  );
}
