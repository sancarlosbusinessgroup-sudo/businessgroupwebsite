'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/forms';
import { Pill } from '@/components/ui';
import { idle, type ActionState } from '@/lib/validation';
import { fetchFromZoom, resolveParticipant, saveAttendance, setVisitorDetails } from '../../actions/attendance';
import { setGroupMeetingEnd } from '../../actions/group-end';
import { ScrollArea } from '@/components/ScrollArea';

function Status({ state }: { state: ActionState }) {
  if (state.status === 'success')
    return (
      <p role="status" className="text-green-ink m-0 text-sm font-semibold">
        {state.message}
      </p>
    );
  if (state.status === 'error' && state.message)
    return (
      <p role="alert" className="text-red m-0 text-sm font-semibold">
        {state.message}
      </p>
    );
  return null;
}

export function FetchZoomButton({ meetingId, disabled, again }: { meetingId: string; disabled?: boolean; again?: boolean }) {
  const [state, action] = useActionState(fetchFromZoom, idle);
  return (
    <form action={action} className="flex flex-col gap-2" aria-label="Fetch attendance from Zoom">
      <input type="hidden" name="meetingId" value={meetingId} />
      {disabled ? (
        <button type="button" className="btn btn-primary btn-sm self-start" disabled aria-disabled>
          Fetch from Zoom
        </button>
      ) : (
        <SubmitButton pendingText="Fetching from Zoom…" className="btn btn-primary btn-sm self-start">
          {again ? 'Fetch from Zoom again' : 'Fetch from Zoom'}
        </SubmitButton>
      )}
      <Status state={state} />
    </form>
  );
}

/**
 * When the group meeting really ended (owner, 2026-12-08): normally pressed on the slides ("Group meeting ended"); typed
 * here when nobody pressed it, or to correct it. "Left early" is judged against this time when it is set.
 */
export function GroupEndForm({ meetingId, value, note }: { meetingId: string; value: string; note: string | null }) {
  const [state, action] = useActionState(setGroupMeetingEnd, idle);
  return (
    <form action={action} className="flex flex-col gap-2" aria-label="When the group meeting ended">
      <input type="hidden" name="meetingId" value={meetingId} />
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor={`group-end-${meetingId}`}>
            Group meeting ended at (Pacific)
          </label>
          <input
            id={`group-end-${meetingId}`}
            name="time"
            type="time"
            className="field"
            defaultValue={value}
            aria-describedby={`group-end-note-${meetingId}`}
          />
        </div>
        <SubmitButton pendingText="Saving…" className="btn btn-outline btn-sm">
          Save time
        </SubmitButton>
        {value ? (
          <button type="submit" name="clear" value="1" className="btn btn-ghost btn-sm">
            Clear
          </button>
        ) : null}
      </div>
      <p id={`group-end-note-${meetingId}`} className="text-ink-muted m-0 text-sm">
        {note ?? 'Not set: Left early goes by the Zoom times. Press “Group meeting ended” on the slides when the group meeting ends, or type the time here.'}
      </p>
      <Status state={state} />
    </form>
  );
}

export type ReviewItem = { id: string; name: string; email: string | null; minutes: number };
export type MemberOption = { id: string; name: string };

export function ReviewRow({ item, members }: { item: ReviewItem; members: MemberOption[] }) {
  const [state, action] = useActionState(resolveParticipant, idle);
  const fid = `who-${item.id}`;
  return (
    <li className="border-line-soft flex flex-col gap-3 border-b py-4 last:border-b-0">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <strong className="text-heading">{item.name}</strong>
        {item.email ? <span className="text-ink-muted text-sm">{item.email}</span> : null}
        <span className="text-ink-muted text-sm">{item.minutes} min</span>
      </div>
      <form action={action} className="flex flex-wrap items-end gap-3" aria-label={`Sort out ${item.name}`}>
        <input type="hidden" name="id" value={item.id} />
        <div className="w-64 max-w-full">
          <label className="label" htmlFor={fid}>
            This is
          </label>
          <select id={fid} name="profileId" className="field" defaultValue="">
            <option value="">Choose a member…</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="remember" defaultChecked className="h-5 w-5" />
          Remember this Zoom name
        </label>
        <button type="submit" name="action" value="link" className="btn btn-primary btn-sm">
          Link to member
        </button>
        <button type="submit" name="action" value="visitor" className="btn btn-outline btn-sm">
          Visitor
        </button>
        <button type="submit" name="action" value="ignore" className="btn btn-outline btn-sm">
          Ignore
        </button>
      </form>
      <Status state={state} />
    </li>
  );
}

export type ZoomVisitor = {
  id: string;
  name: string;
  invitedBy: string | null;
  business: string | null;
  email: string | null;
  phone: string | null;
  zoomEmail: string | null;
};

/**
 * A visitor who was only in the Zoom report (didn't fill in the guest form): who invited them, and their company,
 * email and phone if known, for the recaps (owner, 2026-11-10).
 */
export function VisitorInviterRow({ item, members }: { item: ZoomVisitor; members: MemberOption[] }) {
  const [state, action] = useActionState(setVisitorDetails, idle);
  const f = (k: string) => `${k}-${item.id}`;
  return (
    <li className="border-line-soft flex flex-col gap-2 border-b py-4 last:border-b-0">
      <strong className="text-heading">{item.name}</strong>
      <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label={`Details for ${item.name}`}>
        <input type="hidden" name="id" value={item.id} />
        <div>
          <label className="label" htmlFor={f('inv')}>
            Invited by
          </label>
          <select key={item.invitedBy ?? ''} id={f('inv')} name="invitedBy" className="field" defaultValue={item.invitedBy ?? ''}>
            <option value="">Not known / no one</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={f('biz')}>
            Company
          </label>
          <input id={f('biz')} name="business" className="field" maxLength={120} defaultValue={item.business ?? ''} />
        </div>
        <div>
          <label className="label" htmlFor={f('email')}>
            Email
          </label>
          <input
            id={f('email')}
            name="email"
            type="email"
            className="field"
            maxLength={254}
            defaultValue={item.email ?? item.zoomEmail ?? ''}
            placeholder={item.zoomEmail ? undefined : 'Not in Zoom'}
          />
        </div>
        <div>
          <label className="label" htmlFor={f('phone')}>
            Phone
          </label>
          <input id={f('phone')} name="phone" type="tel" className="field" maxLength={40} defaultValue={item.phone ?? ''} />
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <SubmitButton pendingText="Saving…" className="btn btn-primary btn-sm">
            Save
          </SubmitButton>
          <Status state={state} />
        </div>
      </form>
    </li>
  );
}

export type AttendanceRow = {
  id: string;
  name: string;
  choice: 'present' | 'substitute' | 'excused' | 'absent';
  zoom: string | null;
  /** After the admin's correction (owner, 2026-12-08). */
  late: boolean;
  /** What Zoom says about Late, before any correction. */
  autoLate: boolean;
  /** The admin's Late correction, or null (go by Zoom). */
  lateOverride: 'yes' | 'no' | null;
  /** After the admin's correction. */
  leftEarly: 'yes' | 'no' | 'excused';
  /** What Zoom says, before any correction. */
  autoLeftEarly: boolean;
  /** The admin's correction, or null (go by Zoom). */
  override: 'yes' | 'no' | 'excused' | null;
  missed: number;
  atLimit: boolean;
  /** Owner, 2026-12-11: on Zoom but away (camera and microphone off), set by hand. */
  away: boolean;
  /** Their RSVP said they are sending someone (owner, 2026-12-11). */
  rsvpSending: 'team_member' | 'substitute' | null;
  /** How many meetings in the last six months they sent someone to (from their RSVPs). */
  sentSomeone: number;
};

export function AttendanceTable({ meetingId, rows, limit }: { meetingId: string; rows: AttendanceRow[]; limit: number }) {
  const [state, action] = useActionState(saveAttendance, idle);
  return (
    <form action={action} aria-label="Attendance for this meeting" className="flex flex-col gap-4">
      <input type="hidden" name="meetingId" value={meetingId} />
      <ScrollArea label="Attendance table">
        <table className="w-full min-w-[1280px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-line border-b">
              <th scope="col" className="py-2 pr-3">
                Member
              </th>
              <th scope="col" className="py-2 pr-3">
                On Zoom
              </th>
              <th scope="col" className="py-2 pr-3">
                Missed (6 months)
              </th>
              <th scope="col" className="py-2 pr-3">
                Sent someone (6 months)
              </th>
              <th scope="col" className="py-2 pr-3">
                Attendance
              </th>
              <th scope="col" className="py-2 pr-3">
                Late
              </th>
              <th scope="col" className="py-2 pr-3">
                Left early
              </th>
              <th scope="col" className="py-2">
                Away
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-line-soft border-b">
                <th scope="row" className="text-heading py-2 pr-3 font-semibold">
                  {r.name}
                </th>
                <td className="text-ink-muted py-2 pr-3">
                  {r.zoom ?? '—'}
                  {r.late ? (
                    <span className="ml-2">
                      <Pill tone="amber">Late</Pill>
                    </span>
                  ) : null}
                  {r.leftEarly === 'yes' ? (
                    <span className="ml-2">
                      <Pill tone="amber">Left early</Pill>
                    </span>
                  ) : r.leftEarly === 'excused' ? (
                    <span className="ml-2">
                      <Pill tone="teal">Left early · excused</Pill>
                    </span>
                  ) : null}
                  {r.away ? (
                    <span className="ml-2">
                      <Pill tone="amber">Away</Pill>
                    </span>
                  ) : null}
                </td>
                <td className={`py-2 pr-3 tabular-nums ${r.atLimit ? 'text-red font-bold' : ''}`}>
                  {r.missed} of {limit}
                </td>
                <td className="py-2 pr-3 tabular-nums">
                  {r.sentSomeone}
                  {r.rsvpSending ? (
                    <span className="ml-2">
                      <Pill tone="teal">{r.rsvpSending === 'team_member' ? 'RSVP: sending a team member' : 'RSVP: sending a substitute'}</Pill>
                    </span>
                  ) : null}
                </td>
                <td className="py-2">
                  <label className="sr-only" htmlFor={`s-${r.id}`}>
                    Attendance for {r.name}
                  </label>
                  {/* Keyed by the stored value so the select shows it again after saving or a Zoom fetch. */}
                  <select key={r.choice} id={`s-${r.id}`} name={`s_${r.id}`} defaultValue={r.choice} className="field min-h-11 py-1">
                    <option value="present">Present</option>
                    <option value="substitute">Sent a substitute</option>
                    <option value="excused">Excused (told a leader)</option>
                    <option value="absent">Absent</option>
                  </select>
                </td>
                <td className="py-2 pr-3">
                  <label className="sr-only" htmlFor={`l-${r.id}`}>
                    Late: {r.name}
                  </label>
                  {/* Owner 2026-12-08: Management can change a member's Late status. */}
                  <select
                    key={r.lateOverride ?? 'auto'}
                    id={`l-${r.id}`}
                    name={`l_${r.id}`}
                    defaultValue={r.lateOverride ?? 'auto'}
                    className="field min-h-11 py-1"
                  >
                    <option value="auto">{r.autoLate ? 'From Zoom: late' : 'From Zoom: on time'}</option>
                    <option value="yes">Late</option>
                    <option value="no">Not late</option>
                  </select>
                </td>
                <td className="py-2">
                  <label className="sr-only" htmlFor={`e-${r.id}`}>
                    Left early: {r.name}
                  </label>
                  {/* Owner 2026-11-24: Zoom isn't always right, so admins can set this by hand. */}
                  <select key={r.override ?? 'auto'} id={`e-${r.id}`} name={`e_${r.id}`} defaultValue={r.override ?? 'auto'} className="field min-h-11 py-1">
                    <option value="auto">{r.autoLeftEarly ? 'From Zoom: left early' : 'From Zoom: stayed'}</option>
                    <option value="yes">Left early</option>
                    <option value="no">Did not leave early</option>
                    <option value="excused">Excused – left early (emergency)</option>
                  </select>
                </td>
                <td className="py-2 pl-3">
                  <label className="sr-only" htmlFor={`a-${r.id}`}>
                    Away: {r.name}
                  </label>
                  {/* Owner 2026-12-11: on Zoom but away, camera and microphone off. Zoom can't tell us this, so it is set by hand. */}
                  <select key={String(r.away)} id={`a-${r.id}`} name={`a_${r.id}`} defaultValue={r.away ? 'yes' : 'no'} className="field min-h-11 py-1">
                    <option value="no">—</option>
                    <option value="yes">Away (camera and mic off)</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Saving…" className="btn btn-primary">
          Save attendance
        </SubmitButton>
        <Status state={state} />
      </div>
    </form>
  );
}
