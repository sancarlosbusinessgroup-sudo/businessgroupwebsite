'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { RSVP_VALUES, rsvpLabels, type RsvpValue } from '@/lib/rsvp';
import { setRsvp } from '../actions/member';

/**
 * RSVP as a dropdown. Choosing an answer saves it straight away. Owner, 2026-12-11: a member who can't come can say
 * they are sending a team member or an outside substitute; an outside substitute still needs the Zoom link, so the
 * Invite A Guest form is linked.
 */
export function RsvpSelect({ meetingId, meetingLabel, value }: { meetingId: string; meetingLabel: string; value: RsvpValue | '' }) {
  const form = useRef<HTMLFormElement>(null);
  const tone =
    value === 'yes'
      ? 'border-green bg-green-tint text-green-ink'
      : value === 'team_member' || value === 'substitute'
        ? 'border-teal text-teal-text'
        : value === 'no'
          ? 'text-ink-muted'
          : 'text-heading';
  return (
    <form ref={form} action={setRsvp} className="m-0 flex flex-wrap items-center gap-2">
      <input type="hidden" name="meetingId" value={meetingId} />
      <label htmlFor={`rsvp-${meetingId}`} className="sr-only">
        RSVP for {meetingLabel}
      </label>
      <select
        id={`rsvp-${meetingId}`}
        name="answer"
        defaultValue={value}
        key={value}
        onChange={() => form.current?.requestSubmit()}
        className={`field !min-h-[40px] w-auto !rounded-full !py-0 pr-9 text-[15px] font-semibold ${tone}`}
      >
        <option value="">RSVP</option>
        {RSVP_VALUES.map((v) => (
          <option key={v} value={v}>
            {rsvpLabels[v]}
          </option>
        ))}
      </select>
      {value === 'substitute' ? (
        <Link href="/invite-guest" className="text-sm font-semibold">
          Send your substitute the Zoom link<span className="sr-only"> (Invite A Guest)</span>
        </Link>
      ) : null}
      <noscript>
        <button type="submit" className="btn btn-sm border-line-strong text-heading ml-2">
          Save
        </button>
      </noscript>
    </form>
  );
}
