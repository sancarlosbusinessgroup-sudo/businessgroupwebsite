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
  // Owner, 2026-12-08: once the form is back the guest is in the Background Check. Owner, 2026-12-10: the Background
  // Check and the Interviews start together once the form is back.
  application_done: 'Background Check and Interviews',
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
  application_done:
    'They filled in the application. The Background Check and the Interviews start at the same time. Both approved (two interviews) move them on to Voting.',
  interview: 'Background Check and Interviews under way. An approved Background Check and two interviews done and approved move them on to Voting.',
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

// Owner, 2026-12-08: "Background Check" between Application Form and Interviews (seven steps).
// Owner, 2026-12-09: "Final Vote" is now "Voting" and comes before "Membership Approval" (was "Membership Approved").
// Voting is where Management votes; Membership Approval is the formal approval after the vote passes: someone presses
// Approve membership and the welcome email goes to the new member.
export const GUEST_STEPS = ['accept', 'zoom', 'form', 'background', 'panel', 'vote', 'membership'] as const;
export type GuestStep = (typeof GUEST_STEPS)[number];

export const guestStepLabels: Record<GuestStep, string> = {
  accept: 'Accept or Reject',
  zoom: 'Zoom Link',
  form: 'Application Form',
  background: 'Background Check',
  panel: 'Interviews',
  vote: 'Voting',
  membership: 'Membership Approval',
};

const BACKGROUND_STEP = GUEST_STEPS.indexOf('background');
const PANEL_STEP = GUEST_STEPS.indexOf('panel');
const VOTE_STEP = GUEST_STEPS.indexOf('vote');
const MEMBERSHIP_STEP = GUEST_STEPS.indexOf('membership');
const stepOfStage: Record<GuestStage, number> = {
  review: 0,
  zoom_sent: 1,
  send_application: 2,
  application_done: BACKGROUND_STEP,
  // Owner, 2026-12-10: the Interviews run at the same time as the Background Check, so this is the same place.
  interview: BACKGROUND_STEP,
  approved: MEMBERSHIP_STEP,
};

// Owner, 2026-12-10: "make the background check and Interviews be triggered at the same time after the application is
// returned". Both open as soon as the form is back and are worked side by side. A guest moves on to Voting only when the
// Background Check is approved AND two interviews are done and approved (in either order).

/** What the two side-by-side steps have finished: the Background Check approved; two interviews approved. */
export type Vetting = { background: boolean; interviews: boolean };

/** The name for the two steps together ("Step 4–5 of 7: Background Check and Interviews"). */
export const VETTING_LABEL = 'Background Check and Interviews';

/** The guest is in the Background Check and the Interviews (form back, not yet at Voting). */
export const inVetting = (stage: GuestStage, atVote = false) => (stage === 'application_done' || stage === 'interview') && !atVote;

/** What a guest has finished of the two side-by-side steps. */
export const vettingOf = (g: { background: { decision: string | null }; interviews: InterviewSeat[] }): Vetting => ({
  background: g.background.decision === 'approve',
  interviews: interviewTally(g.interviews).passed,
});

/**
 * How far along a guest is: the step they are on (0–6), and how many of the seven are complete. `atVote`: the
 * Background Check and the interviews are passed, so they are at Voting. `votePassed`: the vote approved them, so they
 * wait for the Membership Approval. While in the Background Check and Interviews (worked at the same time), `step` is
 * the first of the two still open.
 */
export function guestProgress(stage: GuestStage, atVote = false, votePassed = false, vetting?: Vetting): { step: number; done: number } {
  if (stage === 'approved') return { step: MEMBERSHIP_STEP, done: GUEST_STEPS.length };
  if (stage === 'interview' && atVote) return votePassed ? { step: MEMBERSHIP_STEP, done: MEMBERSHIP_STEP } : { step: VOTE_STEP, done: VOTE_STEP };
  if (inVetting(stage)) {
    const done = BACKGROUND_STEP + Number(!!vetting?.background) + Number(!!vetting?.interviews);
    return { step: vetting?.background ? PANEL_STEP : BACKGROUND_STEP, done };
  }
  const step = stepOfStage[stage];
  return { step, done: step };
}

/** What each step is for (shown above the guest list; owner's wording for the first, 2026-11-25). */
export const guestStepHints: Record<GuestStep, string> = {
  accept: guestStageHints.review,
  zoom: 'Send the Zoom link if it hasn’t gone out, then press First Zoom Done once they have joined a meeting.',
  form: 'Send the application form when the Membership Committee agrees. They have 30 days to send it back and get a reminder every Monday until then.',
  background:
    'Starts when the application form is back, at the same time as the Interviews. One committee member is in charge each month. Press Background Check to look them up online (website, LinkedIn, Google and Yelp reviews, BBB, licenses). Every item is optional: tick what you checked (at least one) and add notes, then approve it.',
  panel:
    'Starts when the application form is back, at the same time as the Background Check. Press Interviews to choose up to three interviewers from Management. Each interview is marked done, then approved or disapproved. Two interviews approved and an approved Background Check move them on to Voting.',
  vote: 'Send the voting invitation to the Membership Committee. Its three voters vote Approve or Disapprove, and all three must approve; a sub can vote for one who is away. Approved moves them on to the Membership Approval; disapproved sends no email (call them).',
  membership:
    'After the vote approves them: press Approve membership to make them a member, then send the welcome email to them and the announcement to all members.',
};

/** The step (column of the guest list) a stage belongs to, by name: "Undo: back to Zoom Link". */
export const stageStepLabel = (stage: GuestStage) => guestStepLabels[GUEST_STEPS[stepOfStage[stage]]!];

/** "done", "current" or "todo" for one step of a guest. The Background Check and the Interviews can both be current. */
export function stepState(stage: GuestStage, step: GuestStep, atVote = false, votePassed = false, vetting?: Vetting): 'done' | 'current' | 'todo' {
  if (stage === 'approved') return 'done';
  if (inVetting(stage, atVote)) {
    if (step === 'background') return vetting?.background ? 'done' : 'current';
    if (step === 'panel') return vetting?.interviews ? 'done' : 'current';
  }
  const i = GUEST_STEPS.indexOf(step);
  const { step: at } = guestProgress(stage, atVote, votePassed);
  return i < at ? 'done' : i === at ? 'current' : 'todo';
}

/** The column before this one ("Undo" moves a card back one column); null in the first. */
export function previousStage(stage: GuestStage): GuestStage | null {
  // Owner, 2026-12-10: the Background Check and the Interviews are one place, so both go back to the Application Form.
  if (stage === 'interview') return 'send_application';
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
  /** The interviewer's comments (owner, 2026-12-08). */
  comment: string | null;
};

/** A guest's three interviewer seats, in order; seats nobody has touched yet come back empty. */
export function interviewSeats(
  rows: { seat: number; interviewer_id: string | null; done_at: string | null; decision: string | null; comment?: string | null }[],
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
      comment: r?.comment ?? null,
    };
  });
}

/** Owner, 2026-12-08: two interviews done and approved move a guest on to Voting (was "Final Vote"). */
export const INTERVIEWS_TO_PASS = 2;

/**
 * How the interviews stand: how many are done, whether all are, the decisions so far, and whether the guest has
 * passed (two interviews done and approved). `blocked`: too many disapprovals left for two approvals.
 */
export function interviewTally(seats: InterviewSeat[]): {
  done: number;
  allDone: boolean;
  approve: number;
  disapprove: number;
  passed: boolean;
  blocked: boolean;
} {
  const done = seats.filter((s) => s.done).length;
  const approve = seats.filter((s) => s.decision === 'approve').length;
  const disapprove = seats.filter((s) => s.decision === 'disapprove').length;
  return {
    done,
    allDone: seats.length === INTERVIEW_SEATS.length && done === seats.length,
    approve,
    disapprove,
    passed: approve >= INTERVIEWS_TO_PASS,
    blocked: approve < INTERVIEWS_TO_PASS && INTERVIEW_SEATS.length - disapprove < INTERVIEWS_TO_PASS,
  };
}

/** The same rule for the database rows: two interviews done and approved. */
export const interviewsPassed = (rows: { done_at: string | null; decision: string | null }[]) =>
  rows.filter((r) => r.done_at && r.decision === 'approve').length >= INTERVIEWS_TO_PASS;

// --- Background Check (owner, 2026-12-08) ---------------------------------------------------------------------------
// Once the application form is back (at the same time as the Interviews, owner 2026-12-10), admins look the guest up
// online. Each item is ticked by whoever checked it (their name and the time show beside it), with an optional note,
// plus one findings box for the whole check. Approve needs at least one item ticked (owner, 2026-12-11); the guest moves on to Voting once the
// Background Check is approved and two interviews are approved.
// Items follow "1. Business legitimacy" of the Interview Guidelines, plus the online reviews the owner named.

export type BackgroundItemKey = 'website' | 'linkedin' | 'google' | 'yelp' | 'bbb' | 'registered' | 'licenses' | 'years';

export const BACKGROUND_ITEMS: { key: BackgroundItemKey; label: string; hint: string }[] = [
  { key: 'website', label: 'Website', hint: 'Their website is real, current and matches what they told us.' },
  { key: 'linkedin', label: 'LinkedIn', hint: 'Their LinkedIn profile matches their business and role.' },
  { key: 'google', label: 'Google Business profile and reviews', hint: 'Reviews are mostly positive, with no pattern of complaints.' },
  { key: 'yelp', label: 'Yelp reviews', hint: 'Reviews are mostly positive. Write “No Yelp page” in the note if there is none.' },
  { key: 'bbb', label: 'Better Business Bureau', hint: 'No unresolved complaints (BBB or similar).' },
  {
    key: 'registered',
    label: 'Registered business',
    hint: 'A business license or entity registration, or a track record of working as a sole proprietor.',
  },
  {
    key: 'licenses',
    label: 'Licenses, insurance and certifications',
    hint: 'Whatever their trade requires is current (for example a California state license).',
  },
  { key: 'years', label: 'Time in business', hint: 'At least 1–2 years, or a clear reason a newer business is a good fit.' },
];

export const isBackgroundItem = (x: unknown): x is BackgroundItemKey => BACKGROUND_ITEMS.some((i) => i.key === x);

/** Where to look for each item, filled in with the guest's name and business. Null when there is nothing to open. */
export function backgroundLinks(g: { name: string; business: string | null; website: string | null }): Record<BackgroundItemKey, string | null> {
  const q = (v: string) => encodeURIComponent(v.trim());
  const who = [g.name, g.business].filter(Boolean).join(' ');
  const biz = g.business || g.name;
  return {
    website: g.website || null,
    linkedin: `https://www.linkedin.com/search/results/all/?keywords=${q(who)}`,
    google: `https://www.google.com/search?q=${q(`${biz} reviews`)}`,
    yelp: `https://www.yelp.com/search?find_desc=${q(biz)}&find_loc=${q('San Francisco Bay Area, CA')}`,
    bbb: `https://www.bbb.org/search?find_country=USA&find_text=${q(biz)}`,
    registered: 'https://bizfileonline.sos.ca.gov/search/business',
    licenses: 'https://search.dca.ca.gov/',
    years: `https://www.google.com/search?q=${q(`${biz} founded`)}`,
  };
}

export type BackgroundCheck = {
  items: { key: BackgroundItemKey; checkedBy: string | null; checkedAt: string | null; note: string | null }[];
  notes: string | null;
  decision: 'approve' | 'disapprove' | null;
  decidedBy: string | null;
  decidedAt: string | null;
};

/** A Background Check nobody has started. */
export const emptyBackground = (): BackgroundCheck => ({
  items: BACKGROUND_ITEMS.map((i) => ({ key: i.key, checkedBy: null, checkedAt: null, note: null })),
  notes: null,
  decision: null,
  decidedBy: null,
  decidedAt: null,
});

/**
 * Owner, 2026-12-11: every item is optional (not every business has a Yelp page or a BBB listing). Approving needs at
 * least this many items ticked.
 */
export const BACKGROUND_MIN_CHECKED = 1;

/** How many items are ticked, and whether there are enough to approve (at least one, owner 2026-12-11). */
export function backgroundTally(b: BackgroundCheck): { checked: number; total: number; enough: boolean } {
  const checked = b.items.filter((i) => i.checkedAt).length;
  return { checked, total: BACKGROUND_ITEMS.length, enough: checked >= BACKGROUND_MIN_CHECKED };
}

/**
 * Who is in charge of the Background Checks this month (owner, 2026-12-11): the Membership Committee members who vote
 * take turns, one month each, in alphabetical order by first name, starting December 2026 (David, Mark, Michelle).
 * `monthKey` is the Pacific month, "2027-01".
 */
export const BACKGROUND_ROTATION_FROM = '2026-12';
export function backgroundLead<T extends { name: string }>(voters: T[], monthKey: string): T | null {
  if (!voters.length) return null;
  const sorted = [...voters].sort((a, b) => a.name.localeCompare(b.name));
  const [y0, m0] = BACKGROUND_ROTATION_FROM.split('-').map(Number) as [number, number];
  const [y, m] = monthKey.split('-').map(Number) as [number, number];
  const n = (y - y0) * 12 + (m - m0);
  return sorted[((n % sorted.length) + sorted.length) % sorted.length]!;
}

// --- Voting (owner, 2026-12-08; called "Final Vote" until 2026-12-09) -------------------------------------------------
// Owner, 2026-12-11: only the three Membership Committee members vote (Admin → Management, "Votes on new members"),
// and all three must approve. One "No" is enough to decide it: the guest is not approved. A sub ("Sub for the vote")
// can vote in place of a committee member who is away; their vote fills that member's seat.

/**
 * One committee member's seat in the vote. `voterId`/`name`: the committee member. `byId`/`by`: who cast the vote when
 * a sub stood in for them (null when they voted themselves or nobody has voted yet).
 */
export type FinalVote = {
  voterId: string;
  name: string;
  vote: 'approve' | 'disapprove' | null;
  at: string | null;
  byId?: string | null;
  by?: string | null;
};

export type VotePerson = { id: string; name: string };

type LeaderProfile = { id: string; first_name: string; last_name: string; role: string; status: string };

/**
 * The voters and the subs from the Management list (owner, 2026-12-11), in the list's order. Only people linked to an
 * approved admin account count.
 */
export function votingPanel(
  leaders: { guest_vote?: string | null; profile: LeaderProfile | LeaderProfile[] | null }[],
): { voters: VotePerson[]; subs: VotePerson[] } {
  const voters: VotePerson[] = [];
  const subs: VotePerson[] = [];
  for (const l of leaders) {
    const p = Array.isArray(l.profile) ? (l.profile[0] ?? null) : l.profile;
    if (!p || p.role !== 'admin' || p.status !== 'approved') continue;
    const list = l.guest_vote === 'voter' ? voters : l.guest_vote === 'sub' ? subs : null;
    if (list && ![...voters, ...subs].some((x) => x.id === p.id)) list.push({ id: p.id, name: `${p.first_name} ${p.last_name}` });
  }
  return { voters, subs };
}

/** Each voter's seat with the vote that fills it (their own, or a sub's). Votes for anyone else's seat are ignored. */
export function voteSeats(
  voters: VotePerson[],
  subs: VotePerson[],
  rows: { seat_id: string; voter_id: string; vote: 'approve' | 'disapprove'; voted_at?: string | null }[],
  stamp: (iso: string | null) => string | null = () => null,
): FinalVote[] {
  return voters.map((v) => {
    const r = rows.find((x) => x.seat_id === v.id);
    const bySub = r && r.voter_id !== v.id;
    return {
      voterId: v.id,
      name: v.name,
      vote: r?.vote ?? null,
      at: r ? stamp(r.voted_at ?? null) : null,
      byId: bySub ? r.voter_id : null,
      by: bySub ? (subs.find((s) => s.id === r.voter_id)?.name ?? 'A sub') : null,
    };
  });
}

/**
 * Owner, 2026-12-11: all of the voters must approve (three of three). The first Disapprove decides it: not approved.
 * `needed` is how many approvals it takes (everyone).
 */
export function finalVoteTally(votes: FinalVote[]): {
  approve: number;
  disapprove: number;
  waiting: number;
  needed: number;
  result: 'approve' | 'disapprove' | null;
} {
  const approve = votes.filter((v) => v.vote === 'approve').length;
  const disapprove = votes.filter((v) => v.vote === 'disapprove').length;
  const result = votes.length === 0 ? null : disapprove > 0 ? 'disapprove' : approve === votes.length ? 'approve' : null;
  return { approve, disapprove, waiting: votes.length - approve - disapprove, needed: votes.length, result };
}

/**
 * Owner, 2026-12-09: the vote approved them, and they wait for the Membership Approval (someone presses Approve
 * membership, then the welcome email). Not once they are a member or the vote disapproved them.
 */
export function votePassed(g: { stage: GuestStage; interviewDone: boolean; status: string; membershipDeclined: unknown; votes: FinalVote[] }): boolean {
  return g.stage === 'interview' && g.interviewDone && g.status !== 'joined' && !g.membershipDeclined && finalVoteTally(g.votes).result === 'approve';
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
  /**
   * They are at Voting: two interviews done and approved (owner, 2026-12-08) and, since 2026-12-10, the Background
   * Check approved too.
   */
  interviewDone: boolean;
  /** The three interviewers (owner, 2026-12-05), always three seats. */
  interviews: InterviewSeat[];
  /** Background Check (owner, 2026-12-08). */
  background: BackgroundCheck;
  /** Voting (owner, 2026-12-11): one seat per Membership Committee member who votes. */
  votes: FinalVote[];
  /** When the latest voting invitation went out (owner, 2026-12-09; to the committee's voters since 2026-12-11). */
  votingInvitedOn: string | null;
  /** Put away from the guest list (owner, 2026-12-08). */
  archived: boolean;
  /** The "please welcome" email to all members (owner, 2026-12-08). */
  announcedOn: string | null;
  announceDismissed: boolean;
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
  if (inVetting(g.stage, g.interviewDone) && g.status !== 'joined') {
    const v = vettingOf(g);
    if (g.background.decision === 'disapprove')
      out.push({ step: 'background', text: `Background Check not approved. Call ${g.name}${phone}, or archive them.`, tone: 'red' });
    else if (v.interviews && !v.background)
      out.push({ step: 'background', text: 'Two interviews are approved. Approve the Background Check to move them on to Voting.', tone: 'amber' });
    if (interviewTally(g.interviews).blocked)
      out.push({ step: 'panel', text: `Too many interviews disapproved to reach two approvals. Call ${g.name}${phone}, or archive them.`, tone: 'red' });
    else if (v.background && !v.interviews)
      out.push({ step: 'panel', text: 'The Background Check is approved. Two approved interviews move them on to Voting.', tone: 'teal' });
  }
  if (g.membershipDeclined) {
    if (!g.membershipDeclined.called)
      out.push({ step: 'vote', text: `Call ${g.name}${phone}: the vote did not approve them (no email is sent).`, tone: 'red' });
  } else if (g.status === 'joined') {
    if (!g.welcomeSentOn && !g.welcomeDismissed) out.push({ step: 'membership', text: 'Approval email not sent yet.', tone: 'amber' });
    if (!g.announcedOn && !g.announceDismissed) out.push({ step: 'membership', text: 'Members not told about them yet.', tone: 'teal' });
  } else if (votePassed(g)) {
    out.push({ step: 'membership', text: 'The vote approved them: press Approve membership.', tone: 'amber' });
  } else if (g.stage === 'interview' && g.interviewDone) {
    const t = finalVoteTally(g.votes);
    if (!g.votingInvitedOn && !t.approve && !t.disapprove)
      out.push({ step: 'vote', text: 'Voting invitation not sent to the Membership Committee yet.', tone: 'amber' });
    if (t.waiting) out.push({ step: 'vote', text: `Waiting for ${t.waiting} of ${g.votes.length} votes (all ${t.needed} must approve).`, tone: 'teal' });
  }
  return out;
}
