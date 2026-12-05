// The guest steps on Admin → Guest Invites & Applications (owner, 2026-11-24; board removed 2026-11-25): from the invite
// request to an approved member. Cards move forward by themselves when a step is done on the website (the database
// moves them when a guest's status changes; the site when a Zoom link is sent or the interview is marked done), and
// admins can move any card by hand. Moving a card by hand never sends an email or approves anyone.

export const GUEST_STAGES = ['review', 'zoom_sent', 'send_application', 'application_done', 'interview', 'approved'] as const;
export type GuestStage = (typeof GUEST_STAGES)[number];

export const guestStageLabels: Record<GuestStage, string> = {
  review: 'Accept or Reject',
  zoom_sent: 'Zoom Link',
  send_application: 'Send Application Form',
  application_done: 'Application Form Accomplished',
  // Owner, 2026-12-05: the column is "Interviews" (three interviewers, each with their own interview).
  interview: 'Interviews',
  approved: 'Membership Approved',
};

/** What happens in each column, shown under its heading. */
export const guestStageHints: Record<GuestStage, string> = {
  // Owner, 2026-11-25: emails never go out by themselves; each one is confirmed in a pop-up.
  review:
    'New requests. Check for membership rules compliance, or category conflict, then accept or decline. Accepting then asks you to confirm sending them the Zoom link for the next meeting.',
  zoom_sent: 'Accepted. Send the Zoom link if it hasn’t gone out, then press First Zoom Done once they have joined a meeting.',
  send_application: 'They have been to a Zoom. Send the application form when the Membership Committee agrees.',
  application_done: 'They filled in the application. Choose the three interviewers.',
  interview: 'Interviews with three members of Management. Each is marked done and approved or disapproved, then approve the membership.',
  approved: 'Welcome aboard: their membership is approved.',
};

export const isGuestStage = (x: unknown): x is GuestStage => typeof x === 'string' && (GUEST_STAGES as readonly string[]).includes(x);

export const stageRank = (s: GuestStage) => GUEST_STAGES.indexOf(s);

/** The later of two stages: automatic steps only ever move a card forward. */
export const laterStage = (current: GuestStage, next: GuestStage): GuestStage => (stageRank(next) > stageRank(current) ? next : current);

export const guestEventLabels = {
  status: 'Status',
  stage: 'Moved',
  accepted: 'Accepted',
  declined: 'Declined',
  reopened: 'Reopened',
  note: 'Note',
  zoom_link: 'Zoom link sent',
  apply_invite: 'Application form sent',
  interview: 'Interview',
} as const;

const statusWords: Record<string, string> = { requested: 'Requested', visited: 'Visited', applied: 'Applied', joined: 'Joined' };

/** One line of a guest's history, for people. */
export function describeGuestEvent(e: { kind: keyof typeof guestEventLabels; detail: string | null }): string {
  if (e.kind === 'status') return `Status: ${statusWords[e.detail ?? ''] ?? e.detail ?? ''}`;
  if (e.kind === 'stage') return `Moved to ${isGuestStage(e.detail) ? guestStageLabels[e.detail] : (e.detail ?? '')}`;
  return e.detail ? `${guestEventLabels[e.kind]}: ${e.detail}` : guestEventLabels[e.kind];
}

export type BoardCard<C> = C & { stage: GuestStage };

/** Cards grouped by column, newest change first within a column. */
export function groupByStage<C extends { stage: GuestStage; changedAt: string }>(cards: C[]): Record<GuestStage, C[]> {
  const out = Object.fromEntries(GUEST_STAGES.map((s) => [s, [] as C[]])) as Record<GuestStage, C[]>;
  for (const c of cards) out[c.stage].push(c);
  for (const s of GUEST_STAGES) out[s].sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  return out;
}

// --- Steps on the guest list (owner, 2026-11-25; Final Vote added 2026-12-05) -------------------------------------
// The guest list shows the journey in six steps (Application Form covers "Send Application Form" and "Application
// Form Accomplished"), with a progress bar per guest. Nothing is emailed to the guest without a confirm, and every
// email that was not sent leaves a reminder in its step.
// Owner, 2026-12-05: the decision moved from "Membership Approved" to a new last column, "Final Vote" (Approve /
// Disapprove + Confirm). "Membership Approved" now only shows the result and the welcome email. A guest reaches the
// Final Vote once their interviews are done (the "interview" stage with the interviews marked done).

export const GUEST_STEPS = ['accept', 'zoom', 'form', 'panel', 'membership', 'vote'] as const;
export type GuestStep = (typeof GUEST_STEPS)[number];

export const guestStepLabels: Record<GuestStep, string> = {
  accept: 'Accept or Reject',
  zoom: 'Zoom Link',
  form: 'Application Form',
  panel: 'Interviews',
  membership: 'Membership Approved',
  vote: 'Final Vote',
};

const VOTE_STEP = GUEST_STEPS.indexOf('vote');
const MEMBERSHIP_STEP = GUEST_STEPS.indexOf('membership');
const stepOfStage: Record<GuestStage, number> = { review: 0, zoom_sent: 1, send_application: 2, application_done: 2, interview: 3, approved: VOTE_STEP };

/**
 * How far along a guest is: the step they are on (0–5), and how many of the six are complete. `atVote`: their
 * interviews are done, so they wait for the Final Vote.
 */
export function guestProgress(stage: GuestStage, atVote = false): { step: number; done: number } {
  if (stage === 'approved') return { step: VOTE_STEP, done: GUEST_STEPS.length };
  // "Membership Approved" fills only with the approval, so a guest at the vote has four steps done.
  if (stage === 'interview' && atVote) return { step: VOTE_STEP, done: MEMBERSHIP_STEP };
  const step = stepOfStage[stage];
  return { step, done: stage === 'application_done' ? step + 0.5 : step };
}

/** What each step is for (shown above the guest list; owner's wording for the first, 2026-11-25). */
export const guestStepHints: Record<GuestStep, string> = {
  accept: guestStageHints.review,
  zoom: 'Send the Zoom link if it hasn’t gone out, then press First Zoom Done once they have joined a meeting.',
  form: 'Send the application form when the Membership Committee agrees. They have 30 days to send it back and get a reminder every Monday until then.',
  panel:
    'Choose the three interviewers from Management. For each one, press Interview Done after their interview, then choose Approve or Disapprove and press Confirm. Schedule Panel Interview is there if the three want to meet the guest together.',
  membership: 'Shows the result of the Final Vote, and the welcome email once they are approved.',
  vote: 'After the interviews: choose Approve or Disapprove and press Confirm. Approving then offers the “membership approved” email; disapproving sends no email (call them).',
};

/** The step (column of the guest list) a stage belongs to, by name: "Undo: back to Zoom Link". */
export const stageStepLabel = (stage: GuestStage) => guestStepLabels[GUEST_STEPS[stepOfStage[stage]]!];

/** "done", "current" or "todo" for one step of a guest. */
export function stepState(stage: GuestStage, step: GuestStep, atVote = false): 'done' | 'current' | 'todo' {
  if (stage === 'approved') return 'done';
  // Membership Approved is a result, never a step to work on.
  if (step === 'membership') return 'todo';
  const i = GUEST_STEPS.indexOf(step);
  const { step: at } = guestProgress(stage, atVote);
  return i < at ? 'done' : i === at ? 'current' : 'todo';
}

/** The column before this one ("Undo" moves a card back one column); null in the first. */
export function previousStage(stage: GuestStage): GuestStage | null {
  const i = stageRank(stage);
  return i > 0 ? GUEST_STAGES[i - 1]! : null;
}

// --- Application form deadline (owner, 2026-12-05) ----------------------------------------------------------------
// A guest has 30 days from the day the application form was emailed to send it back (sending it again starts the 30
// days again). Until then, or until it comes back, they get a reminder email every Monday.

export const APPLICATION_DAYS = 30;
const DAY_MS = 86_400_000;

/** The deadline for an application form emailed at `sentAt`. */
export const applicationDue = (sentAt: string | Date): Date => new Date(new Date(sentAt).getTime() + APPLICATION_DAYS * DAY_MS);

/** Whether `now` is a Monday in California. */
export function isPacificMonday(now: Date): boolean {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' }).format(now) === 'Mon';
}

/** Where a guest's application form stands: still waiting (with its deadline) or past it. Null when not waiting. */
export function applicationWait(
  g: { status: GuestFlow['status']; stage: GuestStage; declined: boolean },
  lastSentAt: string | null,
  now: Date,
): { due: Date; overdue: boolean } | null {
  if (!lastSentAt || g.declined || g.status !== 'visited' || g.stage !== 'send_application') return null;
  const due = applicationDue(lastSentAt);
  return { due, overdue: now.getTime() >= due.getTime() };
}

/** Who gets this Monday's reminder: guests still waiting on their form whose 30 days are not over. */
export function applicationRemindersDue<G extends { id: string; status: GuestFlow['status']; stage: GuestStage; declined: boolean }>(
  guests: G[],
  lastSent: Map<string, string>,
  now: Date,
): (G & { due: Date })[] {
  if (!isPacificMonday(now)) return [];
  const out: (G & { due: Date })[] = [];
  for (const g of guests) {
    const sent = lastSent.get(g.id) ?? null;
    const w = applicationWait(g, sent, now);
    // No reminder on the day the form went out.
    if (w && !w.overdue && sent && now.getTime() - new Date(sent).getTime() >= DAY_MS / 2) out.push({ ...g, due: w.due });
  }
  return out;
}

export type PanelAnswer = 'yes' | 'maybe' | 'no';

export type SlotTally = { id: string; startsAt: string; yes: number; maybe: number; no: number; waiting: number; allYes: boolean };

/**
 * Proposed interview times, best first: times nobody said no to, then the most "yes", then the most "maybe", then the
 * earliest. `allYes`: every panelist said yes (the time to confirm).
 */
export function rankSlots(
  slots: { id: string; startsAt: string }[],
  panelists: string[],
  answers: { slotId: string; profileId: string; answer: PanelAnswer }[],
): SlotTally[] {
  const tally = slots.map((s) => {
    const mine = answers.filter((a) => a.slotId === s.id && panelists.includes(a.profileId));
    const yes = mine.filter((a) => a.answer === 'yes').length;
    const maybe = mine.filter((a) => a.answer === 'maybe').length;
    const no = mine.filter((a) => a.answer === 'no').length;
    return {
      id: s.id,
      startsAt: s.startsAt,
      yes,
      maybe,
      no,
      waiting: panelists.length - mine.length,
      allYes: panelists.length > 0 && yes === panelists.length,
    };
  });
  return tally.sort((a, b) => Number(a.no > 0) - Number(b.no > 0) || b.yes - a.yes || b.maybe - a.maybe || a.startsAt.localeCompare(b.startsAt));
}

export type PanelSummary = {
  id: string;
  status: 'scheduling' | 'scheduled';
  /** "Tue, Dec 1, 10:00 AM" when scheduled. */
  when: string | null;
  panelists: { id: string; name: string; answered: boolean }[];
  /** The best proposed time while scheduling ("Tue, Dec 1, 10:00 AM"), and whether all three can make it. */
  best: { label: string; allYes: boolean; slotId: string } | null;
  guestEmailed: boolean;
  guestEmailDismissed: boolean;
};

// --- Interviews (owner, 2026-12-05) -----------------------------------------------------------------------------------
// The Interviews column has three interviewers per guest. Each is chosen from the Management list, has an "Interview
// Done" button, and then an Approve / Disapprove decision that is saved with a Confirm button.

export const INTERVIEW_SEATS = [1, 2, 3] as const;
export type InterviewDecision = 'approve' | 'disapprove';
export const interviewDecisionLabels: Record<InterviewDecision, string> = { approve: 'Approved', disapprove: 'Disapproved' };

export type InterviewSeat = {
  seat: (typeof INTERVIEW_SEATS)[number];
  interviewerId: string | null;
  /** Null when nobody is chosen yet; "Former member" when the chosen person's account is gone. */
  interviewerName: string | null;
  done: boolean;
  decision: InterviewDecision | null;
};

/** A guest's three interviewer seats, in order; seats nobody has touched yet come back empty. */
export function interviewSeats(
  rows: { seat: number; interviewer_id: string | null; done_at: string | null; decision: string | null }[],
  nameOf: (profileId: string) => string | undefined = () => undefined,
): InterviewSeat[] {
  return INTERVIEW_SEATS.map((seat) => {
    const r = rows.find((x) => x.seat === seat);
    const done = !!r?.done_at;
    return {
      seat,
      interviewerId: r?.interviewer_id ?? null,
      interviewerName: r?.interviewer_id ? (nameOf(r.interviewer_id) ?? 'Former member') : done ? 'Former member' : null,
      done,
      // A decision only counts for an interview that is done.
      decision: done && (r?.decision === 'approve' || r?.decision === 'disapprove') ? r.decision : null,
    };
  });
}

/** How the three interviews stand: how many are done, whether all are, and the decisions so far. */
export function interviewTally(seats: InterviewSeat[]): { done: number; allDone: boolean; approve: number; disapprove: number } {
  const done = seats.filter((s) => s.done).length;
  return {
    done,
    allDone: seats.length === INTERVIEW_SEATS.length && done === seats.length,
    approve: seats.filter((s) => s.decision === 'approve').length,
    disapprove: seats.filter((s) => s.decision === 'disapprove').length,
  };
}

/** What a guest's steps need to show their buttons, states and reminders. */
export type GuestFlow = {
  name: string;
  phone: string | null;
  stage: GuestStage;
  status: 'requested' | 'visited' | 'applied' | 'joined';
  accepted: boolean;
  declined: { called: boolean } | null;
  zoomSentOn: string | null;
  zoomDismissed: boolean;
  formSentOn: string | null;
  /** The application form's deadline while they have not sent it back ("Jan 4, 2027"), and whether it has passed. */
  formDue: { on: string; overdue: boolean } | null;
  /** Their application came back on paper or as a PDF (kept with the guest until they are approved). */
  paperApplication: boolean;
  /** All three interviews are marked done. */
  interviewDone: boolean;
  /** The three interviewers (owner, 2026-12-05), always three seats. */
  interviews: InterviewSeat[];
  panel: PanelSummary | null;
  membershipDeclined: { called: boolean } | null;
  welcomeSentOn: string | null;
  welcomeDismissed: boolean;
};

/**
 * Who sent a guest's latest Zoom link email (owner, 2026-12-04): the admin whose "Zoom link sent" history line was
 * written right after that email. Null when the latest email has no such line (sent before the history existed, or
 * sent again from the email log) or the admin's account is gone.
 */
export function zoomLinkSender(lastEmailAt: string | null, events: { at: string; by: string | null }[]): string | null {
  if (!lastEmailAt) return null;
  const emailMs = new Date(lastEmailAt).getTime();
  let latest: { ms: number; by: string | null } | null = null;
  for (const e of events) {
    const ms = new Date(e.at).getTime();
    if (!Number.isNaN(ms) && (!latest || ms >= latest.ms)) latest = { ms, by: e.by };
  }
  // The history line is written a moment after the email is logged; 5 seconds covers clock differences.
  if (!latest || Number.isNaN(emailMs) || latest.ms < emailMs - 5000) return null;
  return latest.by?.trim() || null;
}

export type GuestReminder = { step: GuestStep; text: string; tone: 'red' | 'amber' | 'teal' };

/** Things left to do for a guest: emails not sent, calls to make, answers to wait for. */
export function guestReminders(g: GuestFlow): GuestReminder[] {
  const out: GuestReminder[] = [];
  const phone = g.phone ? ` on ${g.phone}` : '';
  if (g.declined) {
    if (!g.declined.called) out.push({ step: 'accept', text: `Call ${g.name}${phone} to let them know (no email is sent).`, tone: 'red' });
    return out;
  }
  if (g.accepted && g.status === 'requested' && !g.zoomSentOn && !g.zoomDismissed) out.push({ step: 'zoom', text: 'Zoom link not sent yet.', tone: 'amber' });
  if (g.status === 'visited' && stageRank(g.stage) >= stageRank('send_application') && !g.formSentOn)
    out.push({ step: 'form', text: 'Application form not sent yet.', tone: 'teal' });
  if (g.formDue?.overdue)
    out.push({ step: 'form', text: `The 30 days ended ${g.formDue.on} without the form. Call them, send it again, or reject.`, tone: 'red' });
  const p = g.panel;
  if (p && !g.interviewDone && g.status !== 'joined') {
    if (p.status === 'scheduling') {
      const waiting = p.panelists.filter((x) => !x.answered).map((x) => x.name.split(' ')[0]);
      if (p.best?.allYes) out.push({ step: 'panel', text: `All three can make ${p.best.label}: confirm it.`, tone: 'amber' });
      else if (waiting.length) out.push({ step: 'panel', text: `Waiting for ${waiting.join(', ')} to mark their times.`, tone: 'teal' });
      else out.push({ step: 'panel', text: 'No time works for all three yet: add more times.', tone: 'amber' });
    } else if (!p.guestEmailed && !p.guestEmailDismissed) {
      out.push({ step: 'panel', text: 'Interview time not emailed to the guest yet.', tone: 'amber' });
    }
  }
  if (g.membershipDeclined) {
    if (!g.membershipDeclined.called)
      out.push({ step: 'vote', text: `Call ${g.name}${phone}: the Final Vote did not approve them (no email is sent).`, tone: 'red' });
  } else if (g.status === 'joined' && !g.welcomeSentOn && !g.welcomeDismissed) {
    out.push({ step: 'membership', text: 'Approval email not sent yet.', tone: 'amber' });
  }
  return out;
}
