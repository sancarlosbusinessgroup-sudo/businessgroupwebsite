'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { inviteToApply, sendZoomLink } from '@/app/actions/admin';
import {
  acceptGuest,
  approveApplicant,
  approveVotedMembership,
  archiveGuest,
  castFinalVote,
  confirmPanelSlot,
  declineGuest,
  dismissAnnouncement,
  dismissWelcomeEmail,
  dismissZoomEmail,
  markDeclineCalled,
  markApplicationReturned,
  markFirstZoomDone,
  saveBackgroundNotes,
  sendMemberAnnouncement,
  sendReceivedEmail,
  sendVotingInvitation,
  setBackgroundDecision,
  setBackgroundItem,
  setInterviewComment,
  markMembershipCalled,
  reopenGuest,
  sendPanelEmails,
  sendMemberWelcome,
  sendWelcomeEmail,
  setInterviewDecision,
  setInterviewDone,
  setInterviewer,
  undoGuestStep,
} from '@/app/actions/guests';
import { Pill } from '@/components/ui';
import {
  BACKGROUND_ITEMS,
  GUEST_STEPS,
  INTERVIEWS_TO_PASS,
  backgroundLinks,
  backgroundTally,
  finalVoteTally,
  guestProgress,
  guestReminders,
  inVetting,
  stageStepLabel,
  VETTING_LABEL,
  vettingOf,
  guestStepLabels,
  interviewDecisionLabels,
  interviewTally,
  previousStage,
  stageRank,
  stepState,
  votePassed,
  type FinalVote,
  type GuestFlow,
  type GuestStep,
  type InterviewDecision,
  type InterviewSeat,
} from '@/lib/guest-pipeline';
import { INTERVIEW_GUIDELINES_PATH } from '@/lib/content';
import { idle, type ActionState } from '@/lib/validation';

// Guest steps (owner, 2026-11-25) on the guest invite requests list: one cell per step with its
// buttons, state and reminders. No email is sent without a confirm in a pop-up, and every step can be undone.

export type GuestCardData = GuestFlow & {
  id: string;
  email: string;
  /** The admin who sent the latest Zoom link email ("Link sent Dec 3, 2026 by Laura Biche"); null when not recorded. */
  zoomSentBy: string | null;
  /** Their pending membership application, for "See application". */
  applicantId: string | null;
  /** Their application that came on paper or as a PDF (owner, 2026-12-05), shown under "See application". */
  application: ApplicationView | null;
  /** For the Background Check's links (owner, 2026-12-08). */
  business?: string | null;
  website?: string | null;
};

/** The answers of a membership application, as shown to admins. */
export type ApplicationView = {
  appliedOn: string;
  rows: { k: string; v: string | null }[];
  references: {
    name?: string;
    business?: string | null;
    business_name?: string | null;
    email?: string | null;
    phone?: string | null;
    website?: string | null;
  }[];
  signed: string;
};

export type PanelistOption = { id: string; name: string; role: string };

/** One row of the guest invite requests list. */
export type GuestRow = GuestCardData & {
  business: string | null;
  website: string | null;
  about: string | null;
  invitedBy: string | null;
  requestedOn: string;
  changedAt: string;
  signedIn: boolean;
  addedByHand: boolean;
};

type Ask =
  | { kind: 'zoom' | 'form'; g: GuestCardData }
  /** `profileId`: approved from Pending applications (no guest card). */
  | { kind: 'welcome'; g: { id: string; name: string }; profileId?: string }
  /** The "please welcome" email to all members (owner, 2026-12-08); `guestId` when it comes from the guest list. */
  | { kind: 'announce'; g: { id: string; name: string }; profileId?: string; guestId?: string }
  | { kind: 'panel_email'; g: { id: string; name: string }; interviewId: string }
  | { kind: 'reject' | 'undo' | 'received' | 'vote' | 'forward' | 'background' | 'interviews' | 'approve_membership' | 'voting_invite'; g: GuestCardData };

type Ctx = {
  ask: (a: Ask) => void;
  /**
   * Runs an action that returns a message; the result is shown at the bottom of the screen. `keep`: the pop-up stays
   * open (Background Check, Interviews, Voting are worked in their pop-up).
   */
  run: (
    g: { id: string; name: string },
    fn: (p: ActionState, fd: FormData) => Promise<ActionState>,
    fd: FormData,
    o?: { keep?: boolean },
  ) => Promise<ActionState>;
  pending: boolean;
  /** Everyone on the Management list, for the Interviewer dropdowns (owner, 2026-12-05). */
  interviewers: PanelistOption[];
  /** The signed-in admin (owner, 2026-12-08: each votes for themselves in Voting). */
  meId: string;
  /** Voting (owner, 2026-12-11): whether the signed-in admin votes or subs, the subs' names, and this month's Background Check lead. */
  voting: VotingInfo;
  /** The latest data of a guest, so an open pop-up shows each change as it is saved. */
  fresh: (g: GuestCardData) => GuestCardData;
};

export type VotingInfo = { me: 'voter' | 'sub' | null; subs: string[]; bgLead: string | null };
const NO_VOTING: VotingInfo = { me: null, subs: [], bgLead: null };

const GuestStepsContext = createContext<Ctx | null>(null);

function useSteps(): Ctx {
  const c = useContext(GuestStepsContext);
  if (!c) throw new Error('GuestStepsProvider missing');
  return c;
}

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

/** One pop-up for the whole page, so it survives a card moving to another column. */
export function GuestStepsProvider({
  interviewers = [],
  nextMeeting,
  meId = '',
  guests = [],
  voting = NO_VOTING,
  children,
}: {
  interviewers?: PanelistOption[];
  nextMeeting: string | null;
  meId?: string;
  guests?: GuestCardData[];
  voting?: VotingInfo;
  children: ReactNode;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState<Ask | null>(null);
  const [notice, setNotice] = useState<ActionState & { who?: string }>(idle);
  const [pending, startTransition] = useTransition();
  const fresh = (g: GuestCardData) => guests.find((x) => x.id === g.id) ?? g;

  const run: Ctx['run'] = (g, fn, fd, o) =>
    new Promise((resolve) => {
      startTransition(async () => {
        const r = await fn(idle, fd);
        setNotice({ ...r, who: g.name });
        router.refresh();
        // A step that has an email after it asks about the email next (never sends it by itself).
        const next = r.status === 'success' ? r.values?.ask : undefined;
        if (next === 'welcome') setAsking({ kind: 'welcome', g, profileId: r.values?.profileId });
        else if (next === 'announce') setAsking({ kind: 'announce', g, profileId: r.values?.profileId, guestId: 'stage' in g ? g.id : undefined });
        else if ((next === 'zoom' || next === 'form' || next === 'received' || next === 'vote') && 'stage' in g)
          setAsking({ kind: next, g: g as GuestCardData });
        else if (next === 'panel_email' && r.values?.interviewId) setAsking({ kind: 'panel_email', g, interviewId: r.values.interviewId });
        else if (!o?.keep) setAsking(null);
        resolve(r);
      });
    });

  return (
    <GuestStepsContext.Provider value={{ ask: setAsking, run, pending, interviewers, meId, voting, fresh }}>
      {children}
      {/* Keyed so each question starts with an empty note and the panelists box ticked. */}
      <AskDialog key={asking ? `${asking.kind}:${asking.g.id}` : 'none'} asking={asking} close={() => setAsking(null)} nextMeeting={nextMeeting} />
      {notice.status !== 'idle' && notice.message ? (
        <div
          role={notice.status === 'error' ? 'alert' : 'status'}
          className={`fixed right-4 bottom-4 z-50 flex max-w-[min(520px,calc(100vw-32px))] items-start gap-3 rounded-xl border-2 p-3 text-sm font-semibold shadow-lg ${
            notice.status === 'error' ? 'border-red bg-red-tint text-red' : 'border-teal bg-surface text-green-ink'
          }`}
        >
          <span className="min-w-0 flex-1">
            {notice.who ? `${notice.who}: ` : ''}
            {notice.message}
          </span>
          <button type="button" className="text-ink-muted cursor-pointer border-0 bg-transparent p-0 text-sm underline" onClick={() => setNotice(idle)}>
            Close
          </button>
        </div>
      ) : null}
    </GuestStepsContext.Provider>
  );
}

function Modal({ open, close, title, children, wide = false }: { open: boolean; close: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="guest-step-dialog-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className={`bg-canvas text-ink m-auto max-h-[calc(100dvh-32px)] ${wide ? 'w-[min(760px,calc(100%-32px))]' : 'w-[min(560px,calc(100%-32px))]'} max-w-none overflow-y-auto rounded-[20px] border-0 p-0 backdrop:bg-black/60`}
    >
      {open ? (
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <h2 id="guest-step-dialog-title" className="font-display m-0 text-[22px] font-extrabold">
            {title}
          </h2>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

function AskDialog({ asking, close, nextMeeting }: { asking: Ask | null; close: () => void; nextMeeting: string | null }) {
  const { run, pending, voting } = useSteps();
  const [note, setNote] = useState('');
  const [alsoPanel, setAlsoPanel] = useState(true);
  if (!asking)
    return (
      <Modal open={false} close={close} title="">
        {null}
      </Modal>
    );
  const g = asking.g;
  const first = g.name.split(' ')[0];
  const later = (
    <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
      Not now
    </button>
  );
  const actions = (children: ReactNode) => <div className="flex flex-wrap gap-2">{children}</div>;
  const reminder = (step: string) => <p className="text-ink-muted m-0 text-sm">Not now leaves a reminder in the {step} step, so you can send it later.</p>;

  switch (asking.kind) {
    case 'zoom':
      return (
        <Modal open close={close} title={`Send the Zoom link email to ${first}?`}>
          <p className="m-0">
            {g.name} gets the Zoom link for {nextMeeting ? `the ${nextMeeting} meeting` : 'the next meeting'} by email.
          </p>
          {reminder('Zoom Link')}
          {actions(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(g, sendZoomLink, form({ id: g.id })).then(close)}>
                {pending ? 'Sending…' : 'Send email'}
              </button>
              {later}
            </>,
          )}
        </Modal>
      );
    case 'form':
      return (
        <Modal open close={close} title={`Email the application form to ${first}?`}>
          <p className="m-0">{g.name} gets a link to the membership application form, already filled in with their name and email.</p>
          {reminder('Application Form')}
          {actions(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(g, inviteToApply, form({ id: g.id })).then(close)}>
                {pending ? 'Sending…' : 'Send email'}
              </button>
              {later}
            </>,
          )}
        </Modal>
      );
    case 'welcome':
      return (
        <Modal open close={close} title={`Email ${first} that their membership is approved?`}>
          <p className="m-0">
            {g.name} gets the “membership approved” email with the link to set up their profile (and to choose a password if their application came on paper),
            and joins the members’ newsletter list.
          </p>
          {reminder('Membership Approval')}
          {actions(
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending}
                onClick={() =>
                  void (asking.profileId ? run(g, sendMemberWelcome, form({ profileId: asking.profileId })) : run(g, sendWelcomeEmail, form({ id: g.id })))
                }
              >
                {pending ? 'Sending…' : 'Send email'}
              </button>
              {later}
            </>,
          )}
        </Modal>
      );
    case 'panel_email':
      return (
        <Modal open close={close} title={`Email ${first} the interview time?`}>
          <p className="m-0">{g.name} gets the date, time, how long it takes, how it happens and who is on the panel.</p>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={alsoPanel} onChange={(e) => setAlsoPanel(e.target.checked)} />
            Also email the three panelists the confirmed time
          </label>
          {reminder('Interviews')}
          {actions(
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending}
                onClick={() => run(g, sendPanelEmails, form({ interviewId: asking.interviewId, ...(alsoPanel ? { panelists: 'on' } : {}) })).then(close)}
              >
                {pending ? 'Sending…' : 'Send email'}
              </button>
              {later}
            </>,
          )}
        </Modal>
      );
    case 'announce':
      return (
        <Modal open close={close} title={`Email all members to welcome ${first}?`}>
          <p className="m-0">
            Every member gets a “Please welcome {g.name}!” email with their business, category, email, phone and website, asking them to welcome {first} at the
            next meeting. The next meeting’s slides welcome them too, and the Team Leader gets a reminder the day before.
          </p>
          {asking.guestId ? reminder('Membership Approval') : null}
          {actions(
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending}
                onClick={() =>
                  run(
                    g,
                    sendMemberAnnouncement,
                    form({ ...(asking.guestId ? { id: asking.guestId } : {}), ...(asking.profileId ? { profileId: asking.profileId } : {}) }),
                  ).then(close)
                }
              >
                {pending ? 'Sending…' : 'Email all members'}
              </button>
              {later}
            </>,
          )}
        </Modal>
      );
    case 'background':
      return <BackgroundDialog g={asking.g} close={close} />;
    case 'interviews':
      return <InterviewsDialog g={asking.g} close={close} />;
    case 'reject': {
      const membership = false;
      return (
        <Modal open close={close} title={`Reject ${first}?`}>
          <p className="m-0">
            <strong>No email is sent.</strong> {asking.g.phone ? `Their phone number (${asking.g.phone}) stays here` : 'A reminder stays here'} with a reminder
            to call them.
          </p>
          <div>
            <label className="label" htmlFor="reject-note">
              Note (only admins see it)
            </label>
            <textarea
              id="reject-note"
              className="field min-h-[72px]"
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why"
            />
          </div>
          {actions(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(g, declineGuest, form({ id: g.id, note })).then(close)}>
                {pending ? 'Saving…' : membership ? 'Disapprove' : 'Reject'}
              </button>
              <button type="button" className="btn btn-outline" onClick={close}>
                Cancel
              </button>
            </>,
          )}
        </Modal>
      );
    }
    case 'undo':
      return (
        <Modal open close={close} title={`Undo: take back ${first}’s membership approval?`}>
          <p className="m-0">
            Their account goes back to pending, so they leave the members’ directory until they are approved again. They move back to the Membership Approval,
            waiting for Approve membership (the votes stay). No email is sent.
          </p>
          {actions(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(g, undoGuestStep, form({ id: g.id })).then(close)}>
                Undo approval
              </button>
              <button type="button" className="btn btn-outline" onClick={close}>
                Cancel
              </button>
            </>,
          )}
        </Modal>
      );
    case 'received':
      return (
        <Modal open close={close} title={`Email ${first} that their application was received?`}>
          <p className="m-0">{g.name} gets a short thank-you saying their application arrived and that interviews come next.</p>
          {actions(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(g, sendReceivedEmail, form({ id: g.id })).then(close)}>
                {pending ? 'Sending…' : 'Send email'}
              </button>
              <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
                Not now
              </button>
            </>,
          )}
        </Modal>
      );
    case 'vote':
      return <VoteDialog g={asking.g} close={close} />;
    // Owner, 2026-12-09: the formal approval after the vote; the welcome email pop-up follows.
    case 'approve_membership':
      return (
        <Modal open close={close} title={`Approve ${first}’s membership?`}>
          <p className="m-0">
            The vote approved {g.name}. Approving makes them a member
            {asking.g.paperApplication ? ' (their application came on paper, so the website makes their member account)' : ''}. Nothing is emailed yet: the next
            pop-up asks about the welcome email.
          </p>
          {actions(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(g, approveVotedMembership, form({ id: g.id }))}>
                {pending ? 'Approving…' : 'Approve membership'}
              </button>
              <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
                Cancel
              </button>
            </>,
          )}
        </Modal>
      );
    // Owner, 2026-12-09: "Send Voting Invitation"; to the Membership Committee's voters since 2026-12-11.
    case 'voting_invite': {
      const n = asking.g.votes.length;
      return (
        <Modal open close={close} title="Send Voting Invitation to the Membership Committee?">
          <p className="m-0">
            The {n} {n === 1 ? 'voter' : 'voters'} ({asking.g.votes.map((v) => v.name).join(', ') || 'nobody set yet'}) get an email: {g.name} passed the
            Background Check and the interviews and is up for their vote, with a link to vote here. All of them must approve. Nothing is emailed to {first}.
          </p>
          {voting.subs.length ? (
            <Muted>The email names the subs ({voting.subs.join(', ')}), who can vote in place of a voter who is away.</Muted>
          ) : null}
          {asking.g.votingInvitedOn ? <Muted>The voting invitation was last sent {asking.g.votingInvitedOn}. Sending again works as a reminder.</Muted> : null}
          {actions(
            <>
              <button type="button" className="btn btn-primary" disabled={pending || !n} onClick={() => run(g, sendVotingInvitation, form({ id: g.id }))}>
                {pending ? 'Sending…' : 'Send to the Membership Committee'}
              </button>
              <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
                Cancel
              </button>
            </>,
          )}
        </Modal>
      );
    }
    case 'forward':
      return <ForwardDialog g={asking.g} close={close} />;
  }
}

// --- Step cells ------------------------------------------------------------------------------------------------------

function Btn({
  children,
  onClick,
  primary = false,
  sr,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  sr?: string;
  disabled?: boolean;
}) {
  const { pending } = useSteps();
  return (
    <button type="button" className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-outline'}`} onClick={onClick} disabled={pending || disabled}>
      {children}
      {sr ? <span className="sr-only"> {sr}</span> : null}
    </button>
  );
}

/** A small text button posting a void action (Called them, Not needed, Undo). */
function LinkForm({ action, fields, children }: { action: (fd: FormData) => Promise<void>; fields: Record<string, string>; children: ReactNode }) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button type="submit" className="text-teal-text cursor-pointer border-0 bg-transparent p-0 text-left text-sm font-semibold underline">
        {children}
      </button>
    </form>
  );
}

function Reminder({ tone, children }: { tone: 'red' | 'amber' | 'teal'; children: ReactNode }) {
  const cls = { red: 'border-red bg-red-tint text-red', amber: 'border-amber bg-amber-tint text-amber', teal: 'border-teal bg-teal-tint text-teal-hover' }[
    tone
  ];
  return (
    <p className={`m-0 rounded-lg border-l-4 px-2 py-1 text-[13px] font-semibold ${cls}`}>
      <span aria-hidden="true">⏰ </span>
      <span className="sr-only">Reminder: </span>
      {children}
    </p>
  );
}

const Muted = ({ children }: { children: ReactNode }) => <span className="text-ink-muted text-sm">{children}</span>;

const linkButton = 'text-teal-text cursor-pointer border-0 bg-transparent p-0 text-left text-sm font-semibold underline disabled:opacity-60';

/**
 * One of a guest's three interviewers (owner, 2026-12-05): the Interviewer dropdown (everyone on the Management list),
 * the Interview Done button, then Approve or Disapprove in a dropdown with a Confirm button. Each part unlocks the
 * next, and "Undo" / "Change" take a part back. No email is sent.
 */
function InterviewerBlock({ g, s }: { g: GuestCardData; s: InterviewSeat }) {
  const { run, pending, interviewers } = useSteps();
  // What was just picked, shown until the page has the saved value.
  const [picked, setPicked] = useState<string | null>(null);
  const [choice, setChoice] = useState<InterviewDecision | ''>('');
  const base = { guestId: g.id, seat: String(s.seat) };
  const who = `interviewer ${s.seat} of ${g.name}`;
  const current = picked ?? s.interviewerId ?? '';
  const taken = new Set(g.interviews.filter((x) => x.seat !== s.seat && x.interviewerId).map((x) => x.interviewerId!));
  // Someone chosen earlier who has since left the Management list still shows in their dropdown.
  const missing = s.interviewerId && !interviewers.some((p) => p.id === s.interviewerId) ? s.interviewerId : null;

  return (
    <fieldset className="border-line m-0 flex w-full min-w-0 flex-col items-start gap-1.5 rounded-lg border px-2 pt-1 pb-2">
      <legend className="text-heading px-1 text-[13px] font-bold">Interviewer {s.seat}</legend>
      {s.done ? (
        <strong className="text-heading text-sm">{s.interviewerName}</strong>
      ) : (
        <select
          aria-label={`Interviewer ${s.seat} for ${g.name}`}
          className="field"
          value={current}
          disabled={pending}
          onChange={(e) => {
            const v = e.target.value;
            setPicked(v);
            void run(g, setInterviewer, form({ ...base, interviewerId: v }), { keep: true }).then(() => setPicked(null));
          }}
        >
          <option value="">Choose…</option>
          {missing ? <option value={missing}>{s.interviewerName}</option> : null}
          {interviewers.map((p) => (
            <option key={p.id} value={p.id} disabled={taken.has(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {s.done ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Pill tone="green">Interview done</Pill>
          {s.decision ? null : (
            <button
              type="button"
              className={linkButton}
              disabled={pending}
              onClick={() => run(g, setInterviewDone, form({ ...base, done: 'false' }), { keep: true })}
            >
              Undo<span className="sr-only"> interview done, {who}</span>
            </button>
          )}
        </div>
      ) : (
        <Btn onClick={() => run(g, setInterviewDone, form({ ...base, done: 'true' }), { keep: true })} disabled={!s.interviewerId} sr={`(${who})`}>
          Interview Done
        </Btn>
      )}
      {s.decision ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Pill tone={s.decision === 'approve' ? 'green' : 'red'}>{interviewDecisionLabels[s.decision]}</Pill>
          <button
            type="button"
            className={linkButton}
            disabled={pending}
            onClick={() => run(g, setInterviewDecision, form({ ...base, decision: '' }), { keep: true })}
          >
            Change<span className="sr-only"> the decision, {who}</span>
          </button>
        </div>
      ) : (
        <div className="flex w-full flex-col items-start gap-1">
          <span aria-hidden="true" className={`text-[13px] font-semibold ${s.done ? 'text-ink-soft' : 'text-ink-muted'}`}>
            Approve or Disapprove
          </span>
          <div className="flex w-full flex-col items-start gap-1.5">
            <select
              aria-label={`Approve or Disapprove, ${who}`}
              className="field"
              value={choice}
              disabled={pending || !s.done}
              onChange={(e) => setChoice(e.target.value as InterviewDecision | '')}
            >
              <option value="">Choose…</option>
              <option value="approve">Approve</option>
              <option value="disapprove">Disapprove</option>
            </select>
            <Btn
              primary
              disabled={!s.done || !choice}
              onClick={() => run(g, setInterviewDecision, form({ ...base, decision: choice }), { keep: true }).then(() => setChoice(''))}
              sr={`(${choice === 'disapprove' ? 'disapprove' : choice === 'approve' ? 'approve' : 'decision'}, ${who})`}
            >
              Confirm
            </Btn>
            <GuidelinesLink />
          </div>
        </div>
      )}
      {s.interviewerId ? <InterviewComment g={g} s={s} /> : null}
    </fieldset>
  );
}

/** Owner, 2026-12-08: the Interview Guidelines, linked wherever an interview is decided or commented on. */
function GuidelinesLink() {
  return (
    <a href={INTERVIEW_GUIDELINES_PATH} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold">
      Interview Guidelines ↗<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** The interviewer's comments on one interview (owner, 2026-12-08), saved with their own button. */
function InterviewComment({ g, s }: { g: GuestCardData; s: InterviewSeat }) {
  const { run } = useSteps();
  const id = useId();
  const [text, setText] = useState(s.comment ?? '');
  const changed = text.trim() !== (s.comment ?? '');
  return (
    <div className="flex w-full flex-col items-start gap-1">
      <label className="text-[13px] font-semibold" htmlFor={id}>
        Comments
        <span className="sr-only">
          , interviewer {s.seat} of {g.name}
        </span>
      </label>
      <textarea
        id={id}
        className="field min-h-[64px]"
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="What you found, against the Interview Guidelines"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Btn
          disabled={!changed}
          onClick={() => run(g, setInterviewComment, form({ guestId: g.id, seat: String(s.seat), comment: text }), { keep: true })}
          sr={`(interviewer ${s.seat} of ${g.name})`}
        >
          Save comments
        </Btn>
        <GuidelinesLink />
      </div>
    </div>
  );
}

/** What one step shows for a guest: its state, buttons and reminders. */
export function StepCell({ g, step }: { g: GuestCardData; step: GuestStep }) {
  const { ask, run, meId, voting } = useSteps();
  const reminders = guestReminders(g).filter((r) => r.step === step);
  const state = stepState(g.stage, step, atVote(g), votePassed(g), vettingOf(g));
  const reached = (s: Parameters<typeof stageRank>[0]) => stageRank(g.stage) >= stageRank(s);
  const tel = g.phone ? (
    <a href={`tel:${g.phone.replace(/[^\d+]/g, '')}`} className="font-bold">
      {g.phone}
    </a>
  ) : (
    <Muted>No phone number</Muted>
  );
  const body: ReactNode[] = [];

  switch (step) {
    case 'accept':
      if (g.declined) {
        body.push(
          <Pill key="p" tone="red">
            Rejected
          </Pill>,
          <span key="t">Call: {tel}</span>,
        );
        body.push(
          g.declined.called ? (
            <LinkForm key="c" action={markDeclineCalled} fields={{ id: g.id, undo: '1' }}>
              Called ✓ (undo)
            </LinkForm>
          ) : (
            <LinkForm key="c" action={markDeclineCalled} fields={{ id: g.id }}>
              I called them
            </LinkForm>
          ),
          <LinkForm key="u" action={reopenGuest} fields={{ id: g.id }}>
            Undo reject
          </LinkForm>,
        );
      } else if (g.stage === 'review') {
        body.push(
          <div key="b" className="flex flex-wrap gap-2">
            <Btn primary onClick={() => run(g, acceptGuest, form({ id: g.id }))} sr={g.name}>
              Accept
            </Btn>
            <Btn onClick={() => ask({ kind: 'reject', g })} sr={g.name}>
              Reject
            </Btn>
          </div>,
        );
      } else
        body.push(
          <Pill key="p" tone="green">
            Accepted
          </Pill>,
        );
      break;

    case 'zoom':
      if (g.declined || state === 'todo') break;
      body.push(
        g.status === 'requested' ? (
          <Pill key="p" tone="gray">
            First Zoom pending
          </Pill>
        ) : (
          <Pill key="p" tone="green">
            First Zoom Done
          </Pill>
        ),
      );
      if (g.zoomSentOn)
        body.push(
          <Muted key="s">
            Link sent {g.zoomSentOn}
            {g.zoomSentBy ? ` by ${g.zoomSentBy}` : ''}
          </Muted>,
        );
      else if (g.zoomDismissed)
        body.push(
          <Muted key="s">Link email not needed</Muted>,
          <LinkForm key="u" action={dismissZoomEmail} fields={{ id: g.id, undo: '1' }}>
            Undo
          </LinkForm>,
        );
      if (g.status === 'requested') {
        body.push(
          <div key="b" className="flex flex-wrap gap-2">
            <Btn primary onClick={() => run(g, markFirstZoomDone, form({ id: g.id }))} sr={`for ${g.name}`}>
              First Zoom Done
            </Btn>
            <Btn onClick={() => ask({ kind: 'zoom', g })} sr={`to ${g.name}`}>
              {g.zoomSentOn ? 'Send again' : 'Send Zoom link'}
            </Btn>
          </div>,
        );
        if (!g.zoomSentOn && !g.zoomDismissed)
          body.push(
            <LinkForm key="d" action={dismissZoomEmail} fields={{ id: g.id }}>
              Not needed (they already have the link)
            </LinkForm>,
          );
      }
      break;

    case 'form':
      if (g.declined || !reached('send_application')) break;
      if (g.status === 'applied' || g.status === 'joined') {
        body.push(
          <Pill key="p" tone="green">
            Application returned
          </Pill>,
        );
        if (g.application) body.push(<ApplicationDetails key="a" name={g.name} app={g.application} />);
        else if (g.applicantId)
          body.push(
            <a key="a" href={`#application-${g.applicantId}`} className="text-sm font-bold">
              See application<span className="sr-only"> of {g.name}</span>
            </a>,
          );
      } else {
        body.push(
          g.formSentOn ? (
            <Pill key="p" tone="teal">
              Form sent {g.formSentOn}
            </Pill>
          ) : (
            <Pill key="p" tone="gray">
              Form not sent
            </Pill>
          ),
        );
        body.push(
          <Btn key="b" primary={!g.formSentOn} onClick={() => ask({ kind: 'form', g })} sr={`to ${g.name}`}>
            {g.formSentOn ? 'Send again' : 'Send Form'}
          </Btn>,
        );
        if (g.formSentOn) body.push(<Muted key="w">Waiting for them to send it back</Muted>);
        // Owner, 2026-12-05: 30 days to send it back, with a reminder email every Monday until then.
        if (g.formDue && !g.formDue.overdue) body.push(<Muted key="due">Due {g.formDue.on} · reminder every Monday</Muted>);
      }
      break;

    // Owner, 2026-12-08: the Background Check, worked in a pop-up. Owner, 2026-12-10: it starts with the Interviews once
    // the form is back; both approved move the guest on to Voting.
    case 'background': {
      if (g.declined || !reached('application_done')) break;
      const b = g.background;
      const t = backgroundTally(b);
      if (b.decision === 'approve')
        body.push(
          <Pill key="p" tone="green">
            Approved
          </Pill>,
          b.decidedBy ? <Muted key="by">{`By ${b.decidedBy}${b.decidedAt ? `, ${b.decidedAt}` : ''}`}</Muted> : null,
        );
      else if (b.decision === 'disapprove')
        body.push(
          <Pill key="p" tone="red">
            Not approved
          </Pill>,
          b.decidedBy ? <Muted key="by">{`By ${b.decidedBy}${b.decidedAt ? `, ${b.decidedAt}` : ''}`}</Muted> : null,
        );
      else
        body.push(
          <Pill key="p" tone={t.checked ? 'amber' : 'gray'}>
            Checked {t.checked} of {t.total}
          </Pill>,
        );
      body.push(
        <Btn key="b" primary={inVetting(g.stage, atVote(g)) && !b.decision} onClick={() => ask({ kind: 'background', g })} sr={`for ${g.name}`}>
          Background Check
        </Btn>,
      );
      // Owner, 2026-12-11: one Membership Committee member is in charge each month.
      if (voting.bgLead && !b.decision && inVetting(g.stage, atVote(g))) body.push(<Muted key="lead">In charge this month: {voting.bgLead}</Muted>);
      break;
    }

    case 'panel': {
      // Owner, 2026-12-10: open as soon as the form is back, at the same time as the Background Check.
      if (g.declined || !reached('application_done')) break;
      // Owner, 2026-12-08: the interviewers are in a pop-up; two interviews done and approved (and, since 2026-12-10, an
      // approved Background Check) move the guest on.
      const tally = interviewTally(g.interviews);
      const chosen = g.interviews.filter((x) => x.interviewerName);
      body.push(
        tally.passed || g.interviewDone ? (
          <Pill key="st" tone="green">
            Passed: {tally.approve} approved
          </Pill>
        ) : (
          <Pill key="st" tone={tally.approve ? 'amber' : 'gray'}>
            Approved {tally.approve} of {INTERVIEWS_TO_PASS} needed
          </Pill>
        ),
      );
      if (chosen.length)
        body.push(
          <ul key="who" className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm">
            {chosen.map((x) => (
              <li key={x.seat}>
                {x.interviewerName}:{' '}
                <span className="text-ink-muted">{x.decision ? interviewDecisionLabels[x.decision] : x.done ? 'done, no decision yet' : 'not done yet'}</span>
              </li>
            ))}
          </ul>,
        );
      body.push(
        <Btn key="b" primary={!tally.passed && !g.interviewDone && g.status !== 'joined'} onClick={() => ask({ kind: 'interviews', g })} sr={`for ${g.name}`}>
          Interviews
        </Btn>,
      );
      break;
    }

    // Owner, 2026-12-09: Voting comes first; here, after the vote approves them, someone presses Approve membership, then
    // the welcome email to them and the announcement to all members.
    case 'membership':
      if (g.declined || g.membershipDeclined) break;
      if (g.status === 'joined') {
        body.push(
          <Pill key="p" tone="green">
            Approved
          </Pill>,
        );
        if (g.welcomeSentOn) body.push(<Muted key="w">Approval email sent {g.welcomeSentOn}</Muted>);
        else if (g.welcomeDismissed)
          body.push(
            <Muted key="w">Approval email not needed</Muted>,
            <LinkForm key="u" action={dismissWelcomeEmail} fields={{ id: g.id, undo: '1' }}>
              Undo
            </LinkForm>,
          );
        else
          body.push(
            <div key="w" className="flex flex-wrap items-center gap-2">
              <Btn primary onClick={() => ask({ kind: 'welcome', g })} sr={`to ${g.name}`}>
                Send approval email
              </Btn>
              <LinkForm action={dismissWelcomeEmail} fields={{ id: g.id }}>
                Not needed
              </LinkForm>
            </div>,
          );
        // Owner, 2026-12-08: every member is emailed to welcome them.
        if (g.announcedOn) body.push(<Muted key="an">Members told {g.announcedOn}</Muted>);
        else if (g.announceDismissed)
          body.push(
            <Muted key="an">Members’ email not needed</Muted>,
            <LinkForm key="anu" action={dismissAnnouncement} fields={{ id: g.id, undo: '1' }}>
              Undo
            </LinkForm>,
          );
        else
          body.push(
            <div key="an" className="flex flex-wrap items-center gap-2">
              <Btn onClick={() => ask({ kind: 'announce', g, guestId: g.id })} sr={`about ${g.name}`}>
                Email all members
              </Btn>
              <LinkForm action={dismissAnnouncement} fields={{ id: g.id }}>
                Not needed
              </LinkForm>
            </div>,
          );
      } else if (votePassed(g)) {
        // Owner, 2026-12-09: under the button, how many of Management voted and the result.
        const t = finalVoteTally(g.votes);
        const voted = t.approve + t.disapprove;
        body.push(
          <Btn key="b" primary onClick={() => ask({ kind: 'approve_membership', g })} sr={`for ${g.name}`}>
            Approve membership
          </Btn>,
          <div key="v" className="flex flex-col items-start gap-0.5">
            <Pill tone="green">Vote result: Approved</Pill>
            <Muted>
              {voted} of {g.votes.length} of the Membership Committee voted: {t.approve} approve, {t.disapprove} disapprove
            </Muted>
          </div>,
        );
      } else if (reached('application_done')) body.push(<Muted key="w">After Voting</Muted>);
      break;

    case 'vote':
      if (g.declined) break;
      if (g.status === 'joined' || votePassed(g))
        body.push(
          <Pill key="p" tone="green">
            Approved
          </Pill>,
        );
      else if (g.membershipDeclined) {
        body.push(
          <Pill key="p" tone="red">
            Disapproved
          </Pill>,
          <span key="t">Call: {tel}</span>,
        );
        body.push(
          g.membershipDeclined.called ? (
            <LinkForm key="c" action={markMembershipCalled} fields={{ id: g.id, undo: '1' }}>
              Called ✓ (undo)
            </LinkForm>
          ) : (
            <LinkForm key="c" action={markMembershipCalled} fields={{ id: g.id }}>
              I called them
            </LinkForm>
          ),
        );
      } else if (atVote(g)) {
        // Owner, 2026-12-11: the Membership Committee's three voters vote, and all must approve; subs can stand in.
        const t = finalVoteTally(g.votes);
        const mine = myVoteOf(g.votes, meId, voting.me);
        // Owner, 2026-12-09: the voting invitation, confirmed in a pop-up (to the committee's voters since 2026-12-11).
        body.push(
          g.votingInvitedOn ? (
            <div key="inv" className="flex flex-col items-start gap-0.5">
              <Muted>Voting invitation sent {g.votingInvitedOn}</Muted>
              <button type="button" className={linkButton} onClick={() => ask({ kind: 'voting_invite', g })}>
                Send again<span className="sr-only"> the voting invitation for {g.name}</span>
              </button>
            </div>
          ) : (
            <Btn key="inv" primary onClick={() => ask({ kind: 'voting_invite', g })} sr={`(${g.name})`}>
              Send Voting Invitation to the Membership Committee
            </Btn>
          ),
          <Pill key="t" tone="amber">
            {t.approve} of {t.needed} approved
          </Pill>,
          !g.votes.length ? (
            <Reminder key="none" tone="red">
              Nobody is set to vote. Choose the three voters on Admin → Management.
            </Reminder>
          ) : null,
          <Muted key="n">
            {t.waiting} still to vote · all {t.needed} must approve
          </Muted>,
          <Btn
            key="b"
            primary={voting.me === 'voter' && !!mine && !mine.vote && !!g.votingInvitedOn}
            onClick={() => ask({ kind: 'vote', g })}
            sr={`for ${g.name}`}
          >
            {mine?.vote ? 'Change my vote' : voting.me === 'voter' ? 'Vote' : voting.me === 'sub' ? 'See the votes / vote as a sub' : 'See the votes'}
          </Btn>,
        );
      } else if (reached('application_done')) body.push(<Muted key="w">After the Background Check and Interviews</Muted>);
      break;
  }

  if (!body.length && !reminders.length) return <Muted>—</Muted>;
  return (
    <div className="flex flex-col items-start gap-1.5">
      {body}
      {reminders.map((r) => (
        <Reminder key={r.text} tone={r.tone}>
          {r.text}
        </Reminder>
      ))}
    </div>
  );
}

/** Two interviews approved (owner, 2026-12-08) and the Background Check approved (2026-12-10): they are at Voting. */
const atVote = (g: GuestCardData) => g.stage === 'interview' && g.interviewDone;

/** "Undo: back to …": moves the guest back one step, taking back what moved them on. */
export function UndoStep({ g }: { g: GuestCardData }) {
  const { ask, run, pending } = useSteps();
  if (g.declined) return null;
  if (g.membershipDeclined)
    return (
      <button type="button" className={linkButton} disabled={pending} onClick={() => run(g, undoGuestStep, form({ id: g.id }))}>
        ↩ Undo the “disapprove”<span className="sr-only"> for {g.name}</span>
      </button>
    );
  // Owner, 2026-12-10: from the Background Check and Interviews (either stage), Undo goes back to the Application Form.
  const back = previousStage(g.stage);
  if (!back) return null;
  const label = votePassed(g)
    ? `back to ${guestStepLabels.vote}`
    : atVote(g)
      ? 'back to Interviews'
      : g.stage === 'approved'
        ? 'take back the membership approval'
        : `back to ${stageStepLabel(back)}`;
  return (
    <button
      type="button"
      className={linkButton}
      disabled={pending}
      onClick={() => (g.stage === 'approved' && g.status === 'joined' ? ask({ kind: 'undo', g }) : run(g, undoGuestStep, form({ id: g.id })))}
    >
      ↩ Undo: {label}
      <span className="sr-only"> ({g.name})</span>
    </button>
  );
}

/** What "Forward" asks on the step a guest is on (owner, 2026-12-05); null when there is nothing to move on to. */
export function forwardQuestion(g: GuestCardData): string | null {
  if (g.declined || g.membershipDeclined || g.stage === 'approved') return null;
  switch (g.stage) {
    case 'review':
      return 'accept or reject';
    case 'zoom_sent':
      return g.status === 'requested' ? 'first Zoom done?' : null;
    case 'send_application':
      return g.formSentOn ? 'form came back?' : 'send the form';
    // Owner, 2026-12-08: nothing is skipped. Forward opens the step's own pop-up. Owner, 2026-12-10: the Background
    // Check and the Interviews run together; Forward opens the Background Check until it is approved, then the Interviews.
    case 'application_done':
    case 'interview':
      if (atVote(g)) return votePassed(g) ? 'Approve membership' : 'Voting';
      return vettingOf(g).background ? 'Interviews' : 'Background Check';
  }
}

/** "Forward →": opens the decision of the step the guest is on; the email for the next step is offered after it. */
export function ForwardStep({ g }: { g: GuestCardData }) {
  const { ask, pending } = useSteps();
  const q = forwardQuestion(g);
  if (!q) return null;
  const kind =
    g.stage === 'application_done' || g.stage === 'interview'
      ? atVote(g)
        ? votePassed(g)
          ? 'approve_membership'
          : 'vote'
        : vettingOf(g).background
          ? 'interviews'
          : 'background'
      : 'forward';
  return (
    <button type="button" className={linkButton} disabled={pending} onClick={() => ask({ kind, g })}>
      Forward: {q} →<span className="sr-only"> ({g.name})</span>
    </button>
  );
}

/** "Archive" under a guest's name (owner, 2026-12-08): puts them away from the list; "Bring back" undoes it. */
export function ArchiveGuest({ g }: { g: { id: string; name: string; archived: boolean } }) {
  return (
    <LinkForm action={archiveGuest} fields={g.archived ? { id: g.id, undo: '1' } : { id: g.id }}>
      {g.archived ? 'Bring back' : 'Archive'}
      <span className="sr-only"> {g.name}</span>
    </LinkForm>
  );
}

/** The pop-up behind "Forward": this step's decision. The email of the next step pops up after it, never by itself. */
function ForwardDialog({ g, close }: { g: GuestCardData; close: () => void }) {
  const { ask, run, pending } = useSteps();
  const first = g.name.split(' ')[0];
  const notNow = (
    <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
      Not now
    </button>
  );
  const row = (children: ReactNode) => <div className="flex flex-wrap gap-2">{children}</div>;
  const go = (fn: (p: ActionState, fd: FormData) => Promise<ActionState>) => () => run(g, fn, form({ id: g.id }));

  switch (g.stage) {
    case 'review':
      return (
        <Modal open close={close} title={`Accept or reject ${first}?`}>
          <p className="m-0">Check for membership rules compliance or a category conflict. Accepting then asks you about the Zoom link email.</p>
          {row(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={go(acceptGuest)}>
                Accept
              </button>
              <button type="button" className="btn btn-outline" disabled={pending} onClick={() => ask({ kind: 'reject', g })}>
                Reject
              </button>
              {notNow}
            </>,
          )}
        </Modal>
      );
    case 'zoom_sent':
      return (
        <Modal open close={close} title={`Has ${first} joined their first Zoom?`}>
          <p className="m-0">
            {g.zoomSentOn ? `The Zoom link was sent ${g.zoomSentOn}.` : 'The Zoom link email has not been sent.'} Pressing First Zoom Done then asks you about
            the application form email.
          </p>
          {row(
            <>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={go(markFirstZoomDone)}>
                Yes, First Zoom Done
              </button>
              {!g.zoomSentOn ? (
                <button type="button" className="btn btn-outline" disabled={pending} onClick={() => ask({ kind: 'zoom', g })}>
                  Send the Zoom link
                </button>
              ) : null}
              {notNow}
            </>,
          )}
        </Modal>
      );
    case 'send_application':
      return (
        <Modal open close={close} title={g.formSentOn ? `Has ${first}’s application form come back?` : `Send ${first} the application form?`}>
          <p className="m-0">
            {g.formSentOn
              ? `Sent ${g.formSentOn}${g.formDue ? `, due ${g.formDue.on}` : ''}. A form filled in online moves on by itself; use this when it came back on paper, as a PDF or by email. You will then be asked about a “we received it” email.`
              : 'They have 30 days to send it back, with a reminder every Monday.'}
          </p>
          {row(
            <>
              {g.formSentOn ? (
                <button type="button" className="btn btn-primary" disabled={pending} onClick={go(markApplicationReturned)}>
                  Yes, it came back
                </button>
              ) : null}
              <button
                type="button"
                className={`btn ${g.formSentOn ? 'btn-outline' : 'btn-primary'}`}
                disabled={pending}
                onClick={() => ask({ kind: 'form', g })}
              >
                {g.formSentOn ? 'Send the form again' : 'Send Form'}
              </button>
              {notNow}
            </>,
          )}
        </Modal>
      );
    default:
      return (
        <Modal open close={close} title="Nothing to move on to">
          {row(notNow)}
        </Modal>
      );
  }
}

/**
 * Background Check pop-up (owner, 2026-12-08): each item with where to look it up, ticked by whoever checked it (their
 * name and the time show beside it) with an optional note; a findings box; then Approve or Disapprove with Confirm.
 */
function BackgroundDialog({ g: given, close }: { g: GuestCardData; close: () => void }) {
  const { run, pending, fresh, voting } = useSteps();
  const g = fresh(given);
  const b = g.background;
  const t = backgroundTally(b);
  const links = backgroundLinks({ name: g.name, business: g.business ?? null, website: g.website ?? null });
  const [notes, setNotes] = useState(b.notes ?? '');
  const [choice, setChoice] = useState<'' | 'approve' | 'disapprove'>('');
  const notesId = useId();
  const choiceId = useId();
  // Owner, 2026-12-10: open while the Background Check and the Interviews run, until they reach Voting.
  const open = inVetting(g.stage, atVote(g));
  const locked = b.decision === 'approve';
  const first = g.name.split(' ')[0];
  return (
    <Modal open close={close} title={`Background Check: ${g.name}`} wide>
      <p className="m-0">
        Look {first} up online and tick each item once you have checked it. Your name and the time are saved beside it. Every item is optional: tick what
        you checked (not every business has a Yelp page or a BBB listing). Approving needs at least one item ticked. The Interviews run at the same time:
        an approved Background Check and two approved interviews move {first} on to Voting. Nothing is emailed to {first}.
      </p>
      {voting.bgLead ? (
        <p className="m-0 text-sm">
          <strong>In charge this month: {voting.bgLead}.</strong> The Membership Committee takes turns, one month each.
        </p>
      ) : null}
      <p className="m-0 text-sm">
        <strong>
          Checked {t.checked} of {t.total}.
        </strong>
        {g.business ? ` Business: ${g.business}.` : ''}
        {g.website ? (
          <>
            {' '}
            Website:{' '}
            <a href={g.website} target="_blank" rel="noopener noreferrer">
              {g.website.replace(/^https?:\/\//i, '')}
            </a>
          </>
        ) : null}
      </p>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {BACKGROUND_ITEMS.map((item) => {
          const row = b.items.find((x) => x.key === item.key);
          return <BackgroundItemRow key={item.key} g={g} item={item} row={row ?? null} href={links[item.key]} locked={locked || !open} />;
        })}
      </ul>
      <div className="flex flex-col items-start gap-1.5">
        <label className="label m-0" htmlFor={notesId}>
          Findings (only admins see them)
        </label>
        <textarea
          id={notesId}
          className="field min-h-[88px]"
          maxLength={4000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="What you found overall, anything to ask in the interviews"
        />
        <Btn disabled={notes.trim() === (b.notes ?? '')} onClick={() => run(g, saveBackgroundNotes, form({ guestId: g.id, notes }), { keep: true })}>
          Save findings
        </Btn>
      </div>
      <div className="border-line flex flex-col items-start gap-1.5 border-t pt-3">
        <h3 className="font-display m-0 text-lg font-extrabold">Decision</h3>
        {b.decision ? (
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={b.decision === 'approve' ? 'green' : 'red'}>{b.decision === 'approve' ? 'Approved' : 'Not approved'}</Pill>
            {b.decidedBy ? <Muted>{`By ${b.decidedBy}${b.decidedAt ? `, ${b.decidedAt}` : ''}`}</Muted> : null}
            {open ? (
              <button
                type="button"
                className={linkButton}
                disabled={pending}
                onClick={() => run(g, setBackgroundDecision, form({ guestId: g.id, decision: '' }), { keep: true })}
              >
                Change<span className="sr-only"> the Background Check decision</span>
              </button>
            ) : (
              <Muted>Use Undo under their name to move them back here first.</Muted>
            )}
          </div>
        ) : open ? (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="label m-0 text-[13px]" htmlFor={choiceId}>
                Approve or Disapprove
              </label>
              <select
                id={choiceId}
                className="field min-w-[170px]"
                value={choice}
                onChange={(e) => setChoice(e.target.value as typeof choice)}
                disabled={pending}
              >
                <option value="">Choose…</option>
                <option value="approve" disabled={!t.enough}>
                  Approve{t.enough ? '' : ' (tick at least one item first)'}
                </option>
                <option value="disapprove">Disapprove</option>
              </select>
            </div>
            <Btn
              primary
              disabled={!choice || (choice === 'approve' && !t.enough)}
              onClick={() => run(g, setBackgroundDecision, form({ guestId: g.id, decision: choice }), { keep: choice !== 'approve' }).then(() => setChoice(''))}
            >
              Confirm<span className="sr-only"> the Background Check decision</span>
            </Btn>
          </div>
        ) : (
          <Muted>Opens once their application form is back.</Muted>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
          Close
        </button>
      </div>
    </Modal>
  );
}

function BackgroundItemRow({
  g,
  item,
  row,
  href,
  locked,
}: {
  g: GuestCardData;
  item: (typeof BACKGROUND_ITEMS)[number];
  row: GuestCardData['background']['items'][number] | null;
  href: string | null;
  locked: boolean;
}) {
  const { run, pending } = useSteps();
  const [note, setNote] = useState('');
  const noteId = useId();
  const checked = !!row?.checkedAt;
  return (
    <li className={`flex flex-col gap-1.5 rounded-xl border p-3 ${checked ? 'border-teal bg-teal-tint/40' : 'border-line'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <strong className="text-heading">
          <span aria-hidden="true">{checked ? '☑ ' : '☐ '}</span>
          {item.label}
          <span className="sr-only">{checked ? ': checked' : ': not checked yet'}</span>
        </strong>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold">
            Look it up ↗<span className="sr-only"> ({item.label}, opens in a new tab)</span>
          </a>
        ) : null}
      </div>
      <span className="text-ink-muted text-sm">{item.hint}</span>
      {checked ? (
        <>
          <span className="text-sm font-semibold">
            Checked by {row?.checkedBy ?? 'Former member'}
            {row?.checkedAt ? `, ${row.checkedAt}` : ''}
          </span>
          {row?.note ? <span className="text-sm whitespace-pre-line">“{row.note}”</span> : null}
          {!locked ? (
            <button
              type="button"
              className={linkButton}
              disabled={pending}
              onClick={() => run(g, setBackgroundItem, form({ guestId: g.id, item: item.key, checked: 'false' }), { keep: true })}
            >
              Untick<span className="sr-only"> {item.label}</span>
            </button>
          ) : null}
        </>
      ) : !locked ? (
        <div className="flex flex-col items-start gap-1.5">
          <label className="sr-only" htmlFor={noteId}>
            Note for {item.label} (optional)
          </label>
          <input id={noteId} className="field" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" />
          <Btn
            onClick={() => run(g, setBackgroundItem, form({ guestId: g.id, item: item.key, checked: 'true', note }), { keep: true }).then(() => setNote(''))}
            sr={`: ${item.label}`}
          >
            Mark as checked
          </Btn>
        </div>
      ) : null}
    </li>
  );
}

/**
 * Interviews pop-up (owner, 2026-12-08): the three interviewer blocks. Owner, 2026-12-10: open as soon as the form is
 * back, alongside the Background Check; two approved interviews and an approved Background Check move the guest on.
 */
function InterviewsDialog({ g: given, close }: { g: GuestCardData; close: () => void }) {
  const { pending, fresh } = useSteps();
  const g = fresh(given);
  const t = interviewTally(g.interviews);
  const first = g.name.split(' ')[0];
  return (
    <Modal open close={close} title={`Interviews: ${g.name}`} wide>
      <p className="m-0">
        Choose up to three interviewers from Management. After each interview, press Interview Done, then choose Approve or Disapprove and press Confirm. The
        Background Check runs at the same time. When <strong>two interviews are done and approved</strong> and the Background Check is approved, {first} moves
        on to Voting. Nothing is emailed to {first}. <GuidelinesLink />
      </p>
      <p className="m-0">
        {g.interviewDone ? (
          <Pill tone="green">Passed: on to Voting</Pill>
        ) : t.passed ? (
          <Pill tone="amber">Interviews passed: waiting for the Background Check</Pill>
        ) : (
          <Pill tone={t.blocked ? 'red' : 'amber'}>
            Approved {t.approve} of {INTERVIEWS_TO_PASS} needed · {t.done} done
          </Pill>
        )}
      </p>
      {g.stage === 'application_done' || g.stage === 'interview' ? (
        <div className="grid gap-3 md:grid-cols-3">
          {g.interviews.map((s) => (
            <InterviewerBlock key={`iv-${s.seat}`} g={g} s={s} />
          ))}
        </div>
      ) : (
        <Muted>Opens once their application form is back.</Muted>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
          Close
        </button>
      </div>
    </Modal>
  );
}

/**
 * The seat the signed-in admin's vote fills (owner, 2026-12-11): a voter's own seat; a sub's the seat they voted in
 * (null until they vote). Null for anyone else.
 */
export function myVoteOf(votes: FinalVote[], meId: string, me: 'voter' | 'sub' | null): FinalVote | null {
  if (me === 'voter') return votes.find((v) => v.voterId === meId) ?? null;
  if (me === 'sub') return votes.find((v) => v.byId === meId) ?? null;
  return null;
}

/**
 * Voting pop-up (owner, 2026-12-08; "Final Vote" until 2026-12-09): the Membership Committee's voters with their vote
 * so far (owner, 2026-12-11), and the signed-in admin's own Approve / Disapprove with Confirm. All must approve. A sub
 * first chooses which voter they stand in for (only voters who haven't voted).
 */
function VoteDialog({ g: given, close }: { g: GuestCardData; close: () => void }) {
  const { run, pending, fresh, meId, voting } = useSteps();
  const g = fresh(given);
  const t = finalVoteTally(g.votes);
  const mine = myVoteOf(g.votes, meId, voting.me);
  const [vote, setVote] = useState<'' | 'approve' | 'disapprove'>('');
  const [seat, setSeat] = useState('');
  const id = useId();
  const seatId = useId();
  const first = g.name.split(' ')[0];
  const decided = g.status === 'joined' || !!g.membershipDeclined || votePassed(g);
  const open = g.votes.filter((v) => !v.vote);
  const subSeat = voting.me === 'sub' ? (mine?.voterId ?? seat) : '';
  const canVote = voting.me === 'voter' ? !!mine && !(mine.vote && mine.byId) : voting.me === 'sub' ? !!subSeat : false;
  return (
    <Modal open close={close} title={`Voting: ${g.name}`}>
      <p className="m-0">
        The Membership Committee&rsquo;s {g.votes.length} voters vote, and all {t.needed} must approve {first} (on to the Membership Approval, where someone
        presses Approve membership and sends the welcome email). One Disapprove decides it: {first} is not approved (no email; call them).
        {voting.subs.length ? ` A sub (${voting.subs.join(', ')}) can vote in place of a voter who is away.` : ''}
      </p>
      <p className="m-0">
        <Pill tone="amber">
          {t.approve} of {t.needed} approved · {t.disapprove} disapprove · {t.waiting} still to vote
        </Pill>
      </p>
      <ul className="m-0 grid list-none gap-1 p-0 text-sm sm:grid-cols-2" aria-label="Who votes">
        {g.votes.map((v) => (
          <li key={v.voterId} className="border-line flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
            <span className="flex flex-col">
              <span className="font-semibold">
                {v.name}
                {v.voterId === meId ? ' (you)' : ''}
              </span>
              {v.by ? <span className="text-ink-muted text-xs">Voted by {v.byId === meId ? 'you' : v.by} (sub)</span> : null}
            </span>
            {v.vote ? <Pill tone={v.vote === 'approve' ? 'green' : 'red'}>{v.vote === 'approve' ? 'Approve' : 'Disapprove'}</Pill> : <Muted>Waiting</Muted>}
          </li>
        ))}
      </ul>
      {!g.votes.length ? <Reminder tone="red">Nobody is set to vote. Choose the three voters on Admin → Management.</Reminder> : null}
      {decided ? (
        <Muted>The vote is decided.</Muted>
      ) : voting.me === 'voter' && mine?.byId ? (
        <Muted>{mine.by} voted in your place. They can take that vote back if you want to vote yourself.</Muted>
      ) : voting.me ? (
        <div className="flex flex-wrap items-end gap-2">
          {voting.me === 'sub' && !mine ? (
            <div>
              <label className="label m-0 text-[13px]" htmlFor={seatId}>
                Voting in place of
              </label>
              <select id={seatId} className="field min-w-[170px]" value={seat} onChange={(e) => setSeat(e.target.value)} disabled={pending || !open.length}>
                <option value="">{open.length ? 'Choose who is away…' : 'Everyone has voted'}</option>
                {open.map((v) => (
                  <option key={v.voterId} value={v.voterId}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div>
            <label className="label m-0 text-[13px]" htmlFor={id}>
              {mine?.vote
                ? `Your vote${voting.me === 'sub' ? ` (for ${mine.name})` : ''}: ${mine.vote === 'approve' ? 'Approve' : 'Disapprove'}. Change it to`
                : 'Your vote'}
            </label>
            <select id={id} className="field min-w-[170px]" value={vote} onChange={(e) => setVote(e.target.value as typeof vote)} disabled={pending || !canVote}>
              <option value="">Choose…</option>
              <option value="approve">Approve</option>
              <option value="disapprove">Disapprove</option>
            </select>
          </div>
          <Btn
            primary
            disabled={!canVote || !vote || vote === mine?.vote}
            onClick={() =>
              run(g, castFinalVote, form({ id: g.id, vote, seat: subSeat }), { keep: true }).then(() => {
                setVote('');
                setSeat('');
              })
            }
          >
            Confirm my vote<span className="sr-only"> for {g.name}</span>
          </Btn>
          {mine?.vote && (voting.me === 'sub' || !mine.byId) ? (
            <button type="button" className={linkButton} disabled={pending} onClick={() => run(g, castFinalVote, form({ id: g.id, vote: '' }), { keep: true })}>
              Take back my vote
            </button>
          ) : null}
        </div>
      ) : (
        <Muted>Only the Membership Committee&rsquo;s voters, or their subs, vote.</Muted>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline" onClick={close} disabled={pending}>
          Close
        </button>
      </div>
    </Modal>
  );
}

/** A membership application's answers, folded under "See application". */
export function ApplicationDetails({ name, app }: { name: string; app: ApplicationView }) {
  return (
    <details className="text-sm">
      <summary className="text-teal-text cursor-pointer font-bold">
        See application<span className="sr-only"> of {name}</span>
      </summary>
      <dl className="m-0 mt-1 flex max-w-[36ch] flex-col gap-1">
        {app.rows.map((r) => (
          <div key={r.k}>
            <dt className="font-semibold">{r.k}</dt>
            <dd className="m-0 break-words whitespace-pre-line">{r.v || '—'}</dd>
          </div>
        ))}
        {app.references.map((r, i) => (
          <div key={i}>
            <dt className="font-semibold">Reference {i + 1}</dt>
            <dd className="m-0 break-words">{[r.name, r.business, r.business_name, r.email, r.phone, r.website].filter(Boolean).join(' · ')}</dd>
          </div>
        ))}
        <div>
          <dt className="font-semibold">Signed</dt>
          <dd className="m-0">{app.signed}</dd>
        </div>
      </dl>
    </details>
  );
}

/** Seven-part progress bar: one part per step, filled as the guest moves on. */
export function GuestProgress({ g }: { g: GuestCardData }) {
  const vetting = vettingOf(g);
  const { step, done } = guestProgress(g.stage, atVote(g), votePassed(g), vetting);
  const n = GUEST_STEPS.length;
  // Owner, 2026-12-10: the Background Check and the Interviews are worked at the same time.
  const both = inVetting(g.stage, atVote(g)) && !vetting.background && !vetting.interviews;
  const label = g.declined
    ? 'Rejected'
    : g.stage === 'approved'
      ? 'Member'
      : g.membershipDeclined
        ? 'Voting: disapproved'
        : both
          ? `Steps ${step + 1}–${step + 2} of ${n}: ${VETTING_LABEL}`
          : inVetting(g.stage, atVote(g))
            ? `Step ${step + 1} of ${n}: ${guestStepLabels[vetting.background ? 'panel' : 'background']}`
            : `Step ${step + 1} of ${n}: ${guestStepLabels[GUEST_STEPS[step]!]}`;
  return (
    <div className="flex flex-col gap-1">
      <div
        role="progressbar"
        aria-label={`${g.name}: progress`}
        aria-valuemin={0}
        aria-valuemax={n}
        aria-valuenow={Math.floor(done)}
        aria-valuetext={label}
        className="flex w-full max-w-[220px] gap-0.5"
      >
        {GUEST_STEPS.map((s) => {
          // Each part follows its step, so the Background Check and the Interviews can both be current (or done).
          const st = stepState(g.stage, s, atVote(g), votePassed(g), vetting);
          const fill = g.declined ? 'bg-red-tint' : st === 'done' ? 'bg-teal' : st === 'current' ? 'bg-accent' : 'bg-line';
          return <span key={s} className={`h-2 flex-1 rounded-full ${fill}`} />;
        })}
      </div>
      <span className="text-ink-muted text-[12px] font-semibold">{label}</span>
    </div>
  );
}

/** "Confirm this time" on the interview page: the interview is set, then the pop-up asks whether to email the guest. */
export function ConfirmSlotButton({
  g,
  interviewId,
  slotId,
  label,
  primary,
}: {
  g: GuestCardData;
  interviewId: string;
  slotId: string;
  label: string;
  primary: boolean;
}) {
  const { run, pending } = useSteps();
  return (
    <button
      type="button"
      className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-outline'}`}
      disabled={pending}
      onClick={() => run(g, confirmPanelSlot, form({ interviewId, slotId }))}
    >
      Confirm this time<span className="sr-only"> ({label})</span>
    </button>
  );
}

/** "Email the time" on the interview page. */
export function EmailTimeButton({ g, interviewId }: { g: GuestCardData; interviewId: string }) {
  const { ask } = useSteps();
  return (
    <button type="button" className="btn btn-primary btn-sm" onClick={() => ask({ kind: 'panel_email', g, interviewId })}>
      Email {g.name.split(' ')[0]} the time
    </button>
  );
}

/** "Approve" under Pending applications (owner, 2026-11-25): approves, then the pop-up asks about the welcome email. */
export function ApproveApplicantButton({ profileId, name }: { profileId: string; name: string }) {
  const { run, pending } = useSteps();
  return (
    <button
      type="button"
      className="btn btn-primary btn-sm"
      disabled={pending}
      onClick={() => run({ id: profileId, name }, approveApplicant, form({ profileId }))}
    >
      Approve<span className="sr-only"> {name}</span>
    </button>
  );
}
