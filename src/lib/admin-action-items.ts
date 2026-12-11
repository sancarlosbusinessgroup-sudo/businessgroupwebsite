// "Items that Need Immediate Action" on Admin → Overview (owner, 2026-11-24): things waiting on an admin, pulled from
// the other tabs. Pure: the loader in lib/data/admin-action-items.ts gathers the rows, this decides what to list.

import { formatShortDate } from './dates';

export type ActionTone = 'red' | 'amber' | 'teal';

export type ActionItem = {
  key: string;
  /** Short headline, e.g. "Send Jane Doe the Zoom link". */
  title: string;
  /** Where things stand (the guest's stage, the meeting, …). */
  detail: string;
  /** The tab that fixes it, shown as a label and used for the button. */
  tab: string;
  href: string;
  tone: ActionTone;
};

export type ActionMeeting = { id: string; starts_at: string; ends_at: string };

export type ActionInput = {
  now: Date;
  /** The most recent regular meeting that has ended (not cancelled). */
  lastMeeting: ActionMeeting | null;
  /** Its attendance has been taken (Zoom read or saved by hand). */
  lastAttendanceTaken: boolean;
  /** Zoom names from that meeting still to match to a member or visitor. */
  lastZoomToReview: number;
  /** How many Follow Up Email emails went out for that meeting. */
  lastMemberRecapSent: number;
  /** How many Management recap emails went out for that meeting. */
  lastManagementRecapSent: number;
  managementRecapEnabled: boolean;
  /** The next regular meeting (not cancelled, not hidden). */
  nextMeeting: (ActionMeeting & { hasZoomLink: boolean; bookedSlots: string[] }) | null;
  /** Members at the absence limit. */
  atAbsenceLimit: string[];
  openCorrections: number;
  pendingApplications: { id: string; name: string; email: string | null; created_at: string }[];
  /** Guest invite requests not yet joined (recent ones only). */
  guests: {
    id: string;
    name: string;
    email: string;
    status: 'requested' | 'visited' | 'applied' | 'joined';
    created_at: string;
    one_on_ones_done_at: string | null;
    /** When the Zoom link was last sent, if ever. */
    zoomSentAt: string | null;
    /** When they were last invited to apply, if ever. */
    applyInviteAt: string | null;
    /** The meeting they asked to visit has ended. */
    meetingEnded: boolean;
    /** Accepted on the guest board (owner, 2026-11-25: accepting no longer sends the Zoom link by itself). */
    accepted?: boolean;
    /** The Zoom link email was marked "not needed". */
    zoomDismissed?: boolean;
    /** Membership not approved after the panel interview. */
    membershipDeclined?: boolean;
  }[];
  /** Guests to phone: rejected, or membership not approved (no email is sent to them). */
  calls?: { id: string; name: string; phone: string | null; why: 'rejected' | 'membership' }[];
  /** Panel interviews set, but the guest has not been emailed the time (nor marked "not needed"). */
  panelEmails?: { id: string; name: string }[];
  /** Emails that failed in the past 7 days. */
  failedEmails: number;
  /** Approved members who were reminded but still haven't finished onboarding. */
  onboardingOverdue: string[];
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const short = (iso: string) => formatShortDate(new Date(iso));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const names = (list: string[], max = 6) => (list.length > max ? `${list.slice(0, max).join(', ')} and ${list.length - max} more` : list.join(', '));
const toneOrder: Record<ActionTone, number> = { red: 0, amber: 1, teal: 2 };

export function buildActionItems(d: ActionInput): ActionItem[] {
  const items: ActionItem[] = [];
  const now = d.now.getTime();

  // Attendance and the recaps for the most recent meeting (for two weeks after it).
  const last = d.lastMeeting;
  if (last && now - new Date(last.ends_at).getTime() <= 14 * DAY) {
    const when = short(last.starts_at);
    const since = now - new Date(last.ends_at).getTime();
    const attendanceHref = `/admin/attendance?m=${last.id}`;
    if (!d.lastAttendanceTaken) {
      items.push({
        key: 'attendance',
        title: `Take attendance for the ${when} meeting`,
        detail:
          'Attendance hasn’t been taken yet. Zoom attendance is read around noon Pacific on meeting days; if it isn’t there, take it by hand. The Management recap goes out once it is taken.',
        tab: 'Attendance',
        href: attendanceHref,
        tone: since > 20 * HOUR ? 'red' : 'amber',
      });
    }
    if (d.lastZoomToReview > 0) {
      items.push({
        key: 'zoom-review',
        title: `Match ${plural(d.lastZoomToReview, 'Zoom name')} from the ${when} meeting`,
        detail: 'Link each name to a member or mark it as a visitor (and who invited them), so attendance and the recaps are right.',
        tab: 'Attendance',
        href: attendanceHref,
        tone: 'amber',
      });
    }
    if (d.lastMemberRecapSent === 0) {
      items.push({
        key: 'member-recap',
        title: `Send the Follow Up Email for the ${when} meeting`,
        detail: d.lastAttendanceTaken
          ? 'It is never sent automatically. Check the preview, then press Send recap.'
          : 'It is never sent automatically. Take attendance first so the day’s visitors are included, then check the preview and send it.',
        tab: 'Follow Up Email',
        href: '/admin/recap',
        tone: 'amber',
      });
    }
    if (d.managementRecapEnabled && d.lastManagementRecapSent === 0 && since > 24 * HOUR) {
      items.push({
        key: 'management-recap',
        title: `The Management recap for the ${when} meeting hasn’t gone out`,
        detail:
          since > 36 * HOUR
            ? 'It is only sent automatically in the 36 hours after a meeting. Preview it on the Management Recap tab.'
            : 'It goes out automatically at the next run. Make sure the attendance is taken.',
        tab: 'Management Recap',
        href: '/admin/management-recap',
        tone: 'amber',
      });
    }
  }
  if (!d.managementRecapEnabled) {
    items.push({
      key: 'management-recap-off',
      title: 'The Management recap is switched off',
      detail: 'No admin gets the attendance email after meetings until it is switched back on.',
      tab: 'Management Recap',
      href: '/admin/management-recap',
      tone: 'teal',
    });
  }
  if (d.atAbsenceLimit.length) {
    items.push({
      key: 'absences',
      title: `${plural(d.atAbsenceLimit.length, 'member has', 'members have')} reached the absence limit`,
      detail: names(d.atAbsenceLimit),
      tab: 'Attendance',
      href: '/admin/attendance',
      tone: 'red',
    });
  }
  if (d.openCorrections > 0) {
    items.push({
      key: 'corrections',
      title: `${plural(d.openCorrections, 'attendance correction request')} to look at`,
      detail: 'Fix the attendance, then mark each request resolved.',
      tab: 'Attendance',
      href: '/admin/attendance#corrections',
      tone: 'amber',
    });
  }

  // Applications and guests on the way to membership.
  const pendingByEmail = new Map(d.pendingApplications.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p]));
  const handled = new Set<string>();
  for (const g of d.guests) {
    if (g.status === 'joined') continue;
    const app = pendingByEmail.get(g.email.toLowerCase());
    const base = { tab: 'Guest Invites & Applications', href: '/admin/guests#guests' };
    if (app) {
      handled.add(app.id);
      items.push(
        // Owner, 2026-12-08: Background Check and two approved interviews (at the same time since 2026-12-10), then the
        // Management vote.
        g.one_on_ones_done_at
          ? {
              ...base,
              key: `guest-${g.id}`,
              title: `Voting for ${g.name}`,
              detail: `Applied ${short(app.created_at)}; Background Check and two interviews approved. The Membership Committee's three voters vote; all must approve. Then Membership Approval.`,
              tone: 'amber',
            }
          : {
              ...base,
              key: `guest-${g.id}`,
              title: `Background Check and interviews for ${g.name}`,
              detail: `Applied ${short(app.created_at)}. The Background Check and the interviews run at the same time: an approved Background Check and two interviews done and approved take them to Voting.`,
              tone: 'teal',
            },
      );
      continue;
    }
    if (g.membershipDeclined) continue;
    if (g.status === 'requested' && !g.accepted && !g.zoomSentAt) {
      items.push({
        ...base,
        key: `guest-${g.id}`,
        title: `Accept or reject ${g.name}`,
        detail: `Stage: asked for an invite ${short(g.created_at)}. Check for membership rules compliance or a category conflict, then accept or reject.`,
        tone: 'amber',
      });
    } else if (g.status === 'requested' && !g.zoomSentAt && !g.zoomDismissed) {
      items.push({
        ...base,
        key: `guest-${g.id}`,
        title: `Send ${g.name} the Zoom link`,
        detail: 'Stage: accepted, but the Zoom link email hasn’t been sent. Send it from the Zoom Link step, or mark it “Not needed”.',
        tone: 'amber',
      });
    } else if (
      g.status === 'requested' &&
      (g.meetingEnded || (g.zoomSentAt ? now - new Date(g.zoomSentAt).getTime() > 7 * DAY : now - new Date(g.created_at).getTime() > 7 * DAY))
    ) {
      items.push({
        ...base,
        key: `guest-${g.id}`,
        title: `Did ${g.name} join a Zoom?`,
        detail: `Stage: ${g.zoomSentAt ? `Zoom link sent ${short(g.zoomSentAt)}` : 'accepted'}, First Zoom not done. Press First Zoom Done if they came (the Zoom report does it when it recognizes them).`,
        tone: 'teal',
      });
    } else if (g.status === 'visited' && !g.applyInviteAt) {
      items.push({
        ...base,
        key: `guest-${g.id}`,
        title: `Send ${g.name} the application form`,
        detail: 'Stage: First Zoom done. When the Membership Committee agrees, send them the application form.',
        tone: 'teal',
      });
    }
  }
  for (const c of d.calls ?? []) {
    items.push({
      key: `call-${c.why}-${c.id}`,
      title: `Call ${c.name}${c.phone ? ` (${c.phone})` : ''}`,
      detail:
        c.why === 'rejected'
          ? 'Their invite request was rejected. No email was sent, so please tell them by phone, then press “I called them”.'
          : 'Their membership was not approved. No email was sent, so please tell them by phone, then press “I called them”.',
      tab: 'Guest Invites & Applications',
      href: '/admin/guests#guests',
      tone: 'red',
    });
  }
  for (const p of d.panelEmails ?? []) {
    items.push({
      key: `panel-email-${p.id}`,
      title: `Tell ${p.name} when their panel interview is`,
      detail: 'The time is confirmed but hasn’t been emailed to them. Email it, or mark it “Not needed” if you told them another way.',
      tab: 'Guest Invites & Applications',
      href: `/admin/panel/${p.id}`,
      tone: 'amber',
    });
  }
  for (const p of d.pendingApplications) {
    if (handled.has(p.id)) continue;
    items.push({
      key: `application-${p.id}`,
      title: `Review ${p.name}’s application`,
      detail: `Applied ${short(p.created_at)}. Read their answers and references, then approve or decline.`,
      tab: 'Guest Invites & Applications',
      href: `/admin/guests#application-${p.id}`,
      tone: 'amber',
    });
  }
  if (d.onboardingOverdue.length) {
    items.push({
      key: 'onboarding',
      title: `${plural(d.onboardingOverdue.length, 'new member hasn’t', 'new members haven’t')} finished onboarding`,
      detail: `${names(d.onboardingOverdue)}. They were reminded by email; a personal nudge may help.`,
      tab: 'Guest Invites & Applications',
      href: '/admin/guests#onboarding',
      tone: 'teal',
    });
  }

  // The next meeting (in the coming two weeks).
  const next = d.nextMeeting;
  if (next && new Date(next.starts_at).getTime() - now <= 14 * DAY) {
    const when = short(next.starts_at);
    if (!next.hasZoomLink) {
      items.push({
        key: 'zoom-link',
        title: `Add the Zoom link for the ${when} meeting`,
        detail: 'Members, the meeting-day reminder and “Send Zoom link” to guests all need it.',
        tab: 'Meetings',
        href: `/admin/meetings/${next.id}`,
        tone: 'red',
      });
    }
    const open = [!next.bookedSlots.includes('education') ? '5-minute' : null, !next.bookedSlots.includes('presentation') ? '10-minute' : null].filter(
      (x): x is string => !!x,
    );
    if (open.length) {
      items.push({
        key: 'slots',
        title: `${open.join(' and ')} presentation ${open.length === 1 ? 'slot is' : 'slots are'} open on ${when}`,
        detail: 'Assign a presenter, or ask a member to claim it on the Meetings page.',
        tab: 'Meetings',
        href: `/admin/meetings/${next.id}`,
        tone: 'teal',
      });
    }
  }

  if (d.failedEmails > 0) {
    items.push({
      key: 'emails',
      title: `${plural(d.failedEmails, 'email')} failed to send this week`,
      detail: 'See which ones in the Email Logs and resend them.',
      tab: 'Change History',
      href: '/admin/history#email-logs',
      tone: 'amber',
    });
  }

  // Most urgent first; the order above is kept within the same urgency.
  return items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => toneOrder[a.it.tone] - toneOrder[b.it.tone] || a.i - b.i)
    .map(({ it }) => it);
}

/** A notification an admin marked DONE by hand (owner, 2026-12-09), as stored in `action_items_done`. */
export type ActionItemDoneRow = { item_key: string; item_title: string; done_by_name: string; done_at: string };

export type DoneActionItem = ActionItem & { doneBy: string; doneAt: string };

/**
 * Splits the worked-out list into what still needs doing and what an admin marked DONE (owner, 2026-12-09). A mark
 * matches on key and title, so the same kind of task coming up again (the next meeting, the guest's next step, a new
 * count) shows again. Marks for tasks that are no longer on the list are ignored: those were finished on their tab.
 */
export function splitDone(items: ActionItem[], done: ActionItemDoneRow[]): { open: ActionItem[]; done: DoneActionItem[] } {
  const marks = new Map(done.map((d) => [`${d.item_key}\n${d.item_title}`, d]));
  const open: ActionItem[] = [];
  const closed: DoneActionItem[] = [];
  for (const it of items) {
    const m = marks.get(`${it.key}\n${it.title}`);
    if (m) closed.push({ ...it, doneBy: m.done_by_name, doneAt: m.done_at });
    else open.push(it);
  }
  closed.sort((a, b) => b.doneAt.localeCompare(a.doneAt));
  return { open, done: closed };
}
