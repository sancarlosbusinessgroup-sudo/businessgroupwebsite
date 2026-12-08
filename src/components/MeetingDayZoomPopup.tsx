'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { joinMeeting } from '@/app/actions/member';

// Owner, 2026-12-08: on a meeting day, a pop-up with the Zoom link greets members each time they come to the website.
// "Each time" = once per visit (browser tab session), so it doesn't pop up again on every page they open. Not on the
// meeting slides, which are shown full screen during the meeting.

const seenKey = (meetingId: string) => `barp-zoom-popup-${meetingId}`;

export function MeetingDayZoomPopup({ meetingId, title, when, live }: { meetingId: string; title: string; when: string; live: boolean }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (pathname?.startsWith('/present')) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(seenKey(meetingId)) === '1';
      sessionStorage.setItem(seenKey(meetingId), '1');
    } catch {
      // Storage blocked (private mode): show it once per page load instead.
    }
    // Shown after the page has drawn, so it never blocks the first paint.
    if (!seen) {
      const t = window.setTimeout(() => setOpen(true), 400);
      return () => window.clearTimeout(t);
    }
  }, [meetingId, pathname]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="zoom-popup-title"
      onClose={() => setOpen(false)}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="bg-canvas text-ink m-auto w-[min(460px,calc(100%-32px))] max-w-none rounded-[20px] border-0 p-0 backdrop:bg-black/60"
    >
      {open ? (
        <div className="flex flex-col gap-3 p-6">
          <p className="eyebrow m-0">{live ? 'Happening now' : 'Meeting today'}</p>
          <h2 id="zoom-popup-title" className="font-display m-0 text-[24px] font-extrabold">
            {title}
          </h2>
          <p className="m-0 text-[17px]">{when}</p>
          <p className="text-ink-muted m-0 text-sm">Joining from here checks you in during the meeting.</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <form action={joinMeeting}>
              <input type="hidden" name="meetingId" value={meetingId} />
              <button type="submit" className="btn btn-primary">
                {live ? 'Join now on Zoom' : 'Open the Zoom link'}
              </button>
            </form>
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
