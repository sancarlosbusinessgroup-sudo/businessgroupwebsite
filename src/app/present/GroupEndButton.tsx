'use client';

import { useEffect, useState, useTransition } from 'react';
import { endGroupMeeting, undoGroupMeetingEnd } from '@/app/actions/group-end';
import { formatMeetingTime } from '@/lib/dates';
import { groupEndOpen } from '@/lib/zoom';

export type GroupEnd = {
  meetingId: string;
  startsAt: string;
  endsAt: string;
  /** When the group meeting ended, if someone already pressed it. */
  endedAt: string | null;
  endedByName: string | null;
  /** The viewer may undo it: they pressed it, or they are an admin. */
  canUndo: boolean;
  /** Whether the meeting was on when the page was built (checked again every 30 seconds). */
  openAtLoad: boolean;
};

/**
 * "Group meeting ended" on the slides' bottom bar (owner, 2026-12-08): pressed when the group meeting really ends, so
 * members who stay until then aren't marked "Left early", however long Zoom stays open for the management meeting.
 * Everyone sees it; it works only while the meeting is on, not when the slides are opened later for a recap.
 */
export function GroupEndButton({ end }: { end: GroupEnd }) {
  const [endedAt, setEndedAt] = useState(end.endedAt);
  const [canUndo, setCanUndo] = useState(end.canUndo);
  const [open, setOpen] = useState(end.openAtLoad);
  const [message, setMessage] = useState('');
  const [pending, start] = useTransition();
  const meeting = { starts_at: end.startsAt, ends_at: end.endsAt };

  useEffect(() => {
    const check = () => setOpen(groupEndOpen({ starts_at: end.startsAt, ends_at: end.endsAt }, new Date()));
    check();
    const t = window.setInterval(check, 30_000);
    return () => window.clearInterval(t);
  }, [end.startsAt, end.endsAt]);
  // Another person pressed it, or it was changed on Admin → Attendance (Refresh / live updates bring the new time).
  const [seen, setSeen] = useState({ endedAt: end.endedAt, canUndo: end.canUndo });
  if (seen.endedAt !== end.endedAt || seen.canUndo !== end.canUndo) {
    setSeen({ endedAt: end.endedAt, canUndo: end.canUndo });
    setEndedAt(end.endedAt);
    setCanUndo(end.canUndo);
  }

  const press = () =>
    start(async () => {
      if (!groupEndOpen(meeting, new Date())) {
        setOpen(false);
        return;
      }
      const r = await endGroupMeeting(end.meetingId);
      setMessage(r.message);
      if (r.ok) {
        setEndedAt(r.endedAt);
        setCanUndo(true);
      }
    });
  const undo = () =>
    start(async () => {
      const r = await undoGroupMeetingEnd(end.meetingId);
      setMessage(r.message);
      if (r.ok) setEndedAt(null);
    });

  return (
    <span className="inline-flex items-center gap-2" data-group-end={endedAt ? 'ended' : open ? 'open' : 'closed'}>
      {endedAt ? (
        <>
          <span className="text-on-band-muted" title={end.endedByName ? `Pressed by ${end.endedByName}` : undefined}>
            Group meeting ended {formatMeetingTime(new Date(endedAt))}
          </span>
          {canUndo && open ? (
            <button type="button" className="btn btn-ghost-band btn-sm" onClick={undo} disabled={pending}>
              Undo
            </button>
          ) : null}
        </>
      ) : (
        <button
          type="button"
          className="btn btn-ghost-band btn-sm"
          onClick={press}
          disabled={!open || pending}
          aria-describedby="group-end-help"
          title={open ? 'Press when the group meeting ends, so people who stay until then aren’t marked “Left early”' : 'Works only while the meeting is on'}
        >
          {pending ? 'Saving…' : 'Group meeting ended'}
        </button>
      )}
      <span id="group-end-help" className="sr-only">
        {open ? 'Press when the group meeting ends, so people who stay until then are not marked Left early.' : 'Works only while the meeting is on.'}
      </span>
      <span className="sr-only" role="status">
        {message}
      </span>
    </span>
  );
}
