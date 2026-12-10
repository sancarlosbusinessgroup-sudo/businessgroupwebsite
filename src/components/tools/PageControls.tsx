'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { deleteMyPage, setMyPageOn, type ToolResult } from '@/app/actions/tools';
import { CopyButton, QrCode, StatusLine } from './client';

/**
 * The controls every saved member page has (owner: "saved to their profile and editable"): its address with View and
 * Copy, a QR code, the on/off switch, visit counts and Delete. Used on the tool pages and in My profile → My pages.
 */
export function PageControls({
  kind,
  url,
  active,
  adminOff,
  visits,
  tapsLabel,
  qrFile,
}: {
  kind: 'links' | 'review';
  url: string;
  active: boolean;
  adminOff: boolean;
  visits: number;
  tapsLabel?: string;
  qrFile: string;
}) {
  const router = useRouter();
  const [result, setResult] = useState<ToolResult | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<ToolResult>) => {
    setBusy(true);
    const r = await fn();
    setResult(r);
    setBusy(false);
    if (r.ok) router.refresh();
  };
  const live = active && !adminOff;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`chip ${live ? 'bg-green-tint text-green-ink' : 'bg-amber-tint text-heading'}`}>
          {live ? 'On' : adminOff ? 'Switched off by an admin' : 'Off'}
        </span>
        <span className="text-ink-muted text-sm">
          {visits} visit{visits === 1 ? '' : 's'}
          {tapsLabel ? ` · ${tapsLabel}` : ''}
        </span>
      </div>
      {adminOff ? (
        <p className="text-ink-soft m-0 text-[15px]">An admin switched this page off. Use Support → Contact Us if you think that’s a mistake.</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <output className="bg-teal-tint text-ink min-w-0 flex-[1_1_240px] rounded-xl px-3 py-2 font-mono text-sm break-all">{url}</output>
        <a href={url} target="_blank" rel="noopener" className="btn btn-outline btn-sm">
          View<span className="sr-only"> (opens in a new tab)</span>
        </a>
        <CopyButton text={url} label="Copy link" />
      </div>
      <QrCode url={url} fileName={qrFile} />
      <div className="flex flex-wrap items-center gap-2">
        {!adminOff ? (
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => setMyPageOn(kind, !active))}>
            {active ? 'Switch off' : 'Switch on'}
          </button>
        ) : null}
        {confirmDelete ? (
          <>
            <span className="text-sm font-semibold">Delete this page? Its link and QR code stop working.</span>
            <button type="button" className="btn btn-sm bg-red text-white" disabled={busy} onClick={() => run(() => deleteMyPage(kind))}>
              Yes, delete
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
      </div>
      <StatusLine result={result} />
    </div>
  );
}
