import { EmptyState, Pill } from '@/components/ui';
import { visitorSignInPath } from '@/lib/content';
import { env } from '@/lib/env';
import { formatMeetingTime, formatShortDate, nowMs } from '@/lib/dates';
import { getViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { setMemberStatus } from '../actions/admin';
import {
  BACKGROUND_ITEMS,
  GUEST_STEPS,
  emptyBackground,
  isBackgroundItem,
  guestStepHints,
  guestStepLabels,
  interviewSeats,
  applicationWait,
  isGuestStage,
  stepState,
  votePassed,
  zoomLinkSender,
  type BackgroundFile,
} from '@/lib/guest-pipeline';
import {
  ApproveApplicantButton,
  ArchiveGuest,
  ForwardStep,
  GuestProgress,
  ViewGuestFiles,
  GuestStepsProvider,
  StepCell,
  UndoStep,
  type ApplicationView,
  type GuestRow,
  type PanelistOption,
} from './GuestSteps';
import { AddGuestForm } from './AddGuestForm';
import { OpenApplicationOnHash } from './OpenApplicationOnHash';
import { CopySignInLink } from './CopySignInLink';
import { ScrollArea } from '@/components/ScrollArea';

/** The admin pages that show these sections; Approve/Decline errors come back to the page the admin was on. */
export type GuestSectionsPage = '/admin' | '/admin/guests';

const firstOf = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

/**
 * Guest invite requests (the guest steps), Pending applications and the Visitor sign-in link on Admin → Guest Invites &
 * Applications (owner, 2026-11-23/24/25). Callers must have checked requireAdmin().
 */
export async function GuestSections({ back }: { back: GuestSectionsPage }) {
  const supabase = await createClient();
  const now = nowMs();
  const [pendingRes, guestsRes, invitesRes, zoomSentRes, welcomeRes, leadersRes, membersRes, nextRes, zoomSendersRes] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, first_name, last_name, business_name, website, guest_meetings_attended, created_at, categories(name), referrer:referred_by(first_name, last_name), member_contacts(email, phone), member_applications(*)',
      )
      .eq('status', 'pending')
      .order('created_at'),
    // Everyone from the last year (owner, 2026-11-24/25).
    supabase
      .from('guest_requests')
      .select(
        'id, first_name, last_name, email, phone, website, business_name, business_description, invited_by_text, status, source, created_at, one_on_ones_done_at, pipeline_stage, stage_changed_at, accepted_at, declined_at, decline_called_at, zoom_email_dismissed_at, added_by, membership_declined_at, membership_called_at, welcome_email_dismissed_at, background_notes, background_decision, background_decided_at, background_decided_by, archived_at, announce_dismissed_at, guest_surveys(answered_at, coming_back, interested_in_joining, most_interesting, one_on_one_with, comments)',
      )
      .gte('created_at', new Date(now - 365 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .limit(300),
    supabase.from('email_log').select('dedupe_key, created_at').eq('kind', 'apply_invite').eq('status', 'sent').order('created_at').limit(1000),
    supabase.from('email_log').select('dedupe_key, created_at').eq('kind', 'guest_zoom_link').eq('status', 'sent').order('created_at').limit(1000),
    supabase.from('email_log').select('dedupe_key, created_at').eq('kind', 'welcome').eq('status', 'sent').order('created_at').limit(1000),
    // Interviewers: everyone on the Management list (owner, 2026-12-05).
    supabase
      .from('leadership')
      .select('role, sort_order, profile:profiles(id, first_name, last_name, role, status)')
      .not('profile_id', 'is', null)
      .order('sort_order'),
    supabase.from('profiles').select('id, first_name, last_name').eq('status', 'approved').order('first_name').order('last_name'),
    supabase
      .from('meetings')
      .select('starts_at')
      .eq('category', 'Networking')
      .is('cancelled_reason', null)
      .gt('ends_at', new Date(now).toISOString())
      .order('starts_at')
      .limit(1)
      .maybeSingle(),
    // Who pressed "Send Zoom link" (owner, 2026-12-04): the guest's history, in the admin's name.
    supabase
      .from('guest_events')
      .select('guest_id, created_at, actor:profiles(first_name, last_name)')
      .eq('kind', 'zoom_link')
      .order('created_at', { ascending: false })
      .limit(1000),
  ]);
  if (pendingRes.error || guestsRes.error) throw new Error('Could not load applications and guest requests');
  const lastSent = (rows: { dedupe_key: string; created_at: string }[] | null) =>
    new Map((rows ?? []).map((r) => [r.dedupe_key.split(':')[0], formatShortDate(new Date(r.created_at))]));
  const invitedOn = lastSent(invitesRes.data);
  // When each guest's latest application form email went out: their 30-day deadline (owner, 2026-12-05).
  const invitedAt = new Map((invitesRes.data ?? []).map((r) => [r.dedupe_key.split(':')[0], r.created_at]));
  const zoomSentOn = lastSent(zoomSentRes.data);
  const welcomeOn = lastSent(welcomeRes.data);
  // The time of each guest's latest Zoom link email, and their "Zoom link sent" history lines.
  const zoomSentAt = new Map((zoomSentRes.data ?? []).map((r) => [r.dedupe_key.split(':')[0], r.created_at]));
  const zoomSends = new Map<string, { at: string; by: string | null }[]>();
  for (const e of zoomSendersRes.data ?? []) {
    const a = firstOf(e.actor);
    const list = zoomSends.get(e.guest_id) ?? [];
    list.push({ at: e.created_at, by: a ? `${a.first_name} ${a.last_name}` : null });
    zoomSends.set(e.guest_id, list);
  }
  // Guests who have applied: their pending membership application, matched by email.
  const pendingByEmail = new Map(
    pendingRes.data.flatMap((p) => {
      const c = firstOf(p.member_contacts);
      return c?.email ? [[c.email.toLowerCase(), { id: p.id, name: `${p.first_name} ${p.last_name}` }] as const] : [];
    }),
  );
  const guests = guestsRes.data;

  // Application forms that came back on paper or as a PDF (owner, 2026-12-05).
  const { data: paperApps } = guests.length
    ? await supabase
        .from('guest_applications')
        .select('*')
        .in(
          'guest_id',
          guests.map((g) => g.id),
        )
    : { data: [] };
  const paperByGuest = new Map((paperApps ?? []).map((a) => [a.guest_id, a]));
  const dayOf = (iso: string | null) => (iso ? formatShortDate(new Date(`${iso}T12:00:00Z`)) : null);
  const applicationView = (a: NonNullable<typeof paperApps>[number]): ApplicationView => ({
    appliedOn: dayOf(a.applied_on) ?? '',
    rows: [
      { k: 'Application date', v: dayOf(a.applied_on) },
      { k: 'Came back', v: a.source === 'paper' ? 'On paper' : 'As a PDF by email' },
      { k: 'Business phone', v: a.business_phone },
      { k: 'Business address', v: a.business_address },
      { k: 'Website', v: a.website },
      { k: 'In business for', v: a.years_in_business },
      { k: 'Product or service', v: a.product_service },
      { k: 'Education & credentials', v: a.credentials },
      { k: 'Networking groups', v: a.networking_groups },
    ],
    references: Array.isArray(a.references) ? (a.references as ApplicationView['references']) : [],
    signed: [a.signature_name, dayOf(a.signed_on)].filter(Boolean).join(' · '),
  });

  // Members who joined through the guest list: their account, for "Welcome email sent".
  const joinedEmails = guests.filter((g) => g.status === 'joined').map((g) => g.email.toLowerCase());
  const { data: joinedContacts } = joinedEmails.length
    ? await supabase
        .from('member_contacts')
        .select('profile_id, email')
        .in('email', [...new Set([...joinedEmails, ...guests.filter((g) => g.status === 'joined').map((g) => g.email)])])
    : { data: [] };
  const memberByEmail = new Map((joinedContacts ?? []).map((c) => [c.email.toLowerCase(), c.profile_id]));

  // Interviews (owner, 2026-12-05): each guest's three interviewers, whether each interview is done, and the decision.
  const { data: interviewRows } = guests.length
    ? await supabase
        .from('guest_interviews')
        .select('guest_id, seat, interviewer_id, done_at, decision, comment')
        .in(
          'guest_id',
          guests.map((g) => g.id),
        )
    : { data: [] };
  const interviewsByGuest = new Map<string, NonNullable<typeof interviewRows>>();
  for (const r of interviewRows ?? []) interviewsByGuest.set(r.guest_id, [...(interviewsByGuest.get(r.guest_id) ?? []), r]);
  const interviewerIds = [...new Set((interviewRows ?? []).flatMap((r) => (r.interviewer_id ? [r.interviewer_id] : [])))];
  const { data: interviewPeople } = interviewerIds.length
    ? await supabase.from('profiles').select('id, first_name, last_name').in('id', interviewerIds)
    : { data: [] };
  const personName = new Map((interviewPeople ?? []).map((p) => [p.id, `${p.first_name} ${p.last_name}`]));

  // Background Check (owner, 2026-12-08): ticked items, who ticked them and who decided.
  const ids = guests.map((g) => g.id);
  const [checksRes, votesRes, announcedRes, viewer, invitesToVoteRes, filesRes] = await Promise.all([
    ids.length
      ? supabase.from('guest_background_checks').select('guest_id, item, checked_at, checked_by, note').in('guest_id', ids)
      : Promise.resolve({ data: [] as { guest_id: string; item: string; checked_at: string; checked_by: string | null; note: string | null }[] }),
    ids.length
      ? supabase.from('guest_final_votes').select('guest_id, voter_id, vote, voted_at').in('guest_id', ids)
      : Promise.resolve({ data: [] as { guest_id: string; voter_id: string; vote: 'approve' | 'disapprove'; voted_at: string }[] }),
    supabase.from('email_log').select('dedupe_key, created_at').eq('kind', 'new_member_announcement').eq('status', 'sent').order('created_at').limit(2000),
    getViewer(),
    // Owner, 2026-12-09: when the voting invitation last went to Management (one email per person, same key).
    supabase.from('email_log').select('dedupe_key, created_at').eq('kind', 'voting_invitation').eq('status', 'sent').order('created_at').limit(2000),
    // Owner, 2026-12-09: screenshots, documents and links attached to the Background Check.
    ids.length
      ? supabase
          .from('guest_background_files')
          .select('id, guest_id, item, title, storage_path, url, content_type, size_bytes, created_at, created_by')
          .in('guest_id', ids)
          .order('created_at')
      : Promise.resolve({
          data: [] as {
            id: string;
            guest_id: string;
            item: string | null;
            title: string;
            storage_path: string | null;
            url: string | null;
            content_type: string | null;
            size_bytes: number | null;
            created_at: string;
            created_by: string | null;
          }[],
        }),
  ]);
  const peopleIds = [
    ...new Set([
      ...(checksRes.data ?? []).flatMap((c) => (c.checked_by ? [c.checked_by] : [])),
      ...(filesRes.data ?? []).flatMap((f) => (f.created_by ? [f.created_by] : [])),
      ...guests.flatMap((g) => (g.background_decided_by ? [g.background_decided_by] : [])),
    ]),
  ].filter((x) => !personName.has(x));
  if (peopleIds.length) {
    const { data } = await supabase.from('profiles').select('id, first_name, last_name').in('id', peopleIds);
    for (const p of data ?? []) personName.set(p.id, `${p.first_name} ${p.last_name}`);
  }
  const stamp = (iso: string | null) => (iso ? `${formatShortDate(new Date(iso))}, ${formatMeetingTime(new Date(iso))}` : null);
  const checksByGuest = new Map<string, NonNullable<typeof checksRes.data>>();
  for (const c of checksRes.data ?? []) checksByGuest.set(c.guest_id, [...(checksByGuest.get(c.guest_id) ?? []), c]);
  const filesByGuest = new Map<string, BackgroundFile[]>();
  for (const f of filesRes.data ?? []) {
    if (f.item !== null && !isBackgroundItem(f.item)) continue;
    filesByGuest.set(f.guest_id, [
      ...(filesByGuest.get(f.guest_id) ?? []),
      {
        id: f.id,
        item: f.item,
        title: f.title,
        kind: f.storage_path ? 'file' : 'link',
        href: f.storage_path ? `/admin/background-files/${f.id}` : (f.url ?? '#'),
        size: f.size_bytes,
        contentType: f.content_type,
        addedBy: f.created_by ? (personName.get(f.created_by) ?? 'Former member') : 'Former member',
        addedAt: stamp(f.created_at) ?? '',
      },
    ]);
  }
  const votesByGuest = new Map<string, NonNullable<typeof votesRes.data>>();
  for (const v of votesRes.data ?? []) votesByGuest.set(v.guest_id, [...(votesByGuest.get(v.guest_id) ?? []), v]);
  const announcedOn = lastSent(announcedRes.data);
  const votingInvitedOn = lastSent(invitesToVoteRes.data);
  // Voting (owner, 2026-12-08): everyone on the Management list with an admin login votes.
  const voters: { id: string; name: string }[] = [];
  for (const l of leadersRes.data ?? []) {
    const p = firstOf(l.profile) as { id: string; first_name: string; last_name: string; role: string; status: string } | null;
    if (p && p.role === 'admin' && p.status === 'approved' && !voters.some((x) => x.id === p.id))
      voters.push({ id: p.id, name: `${p.first_name} ${p.last_name}` });
  }

  const cards: (GuestRow & { survey: (typeof guests)[number]['guest_surveys']; createdAt: string })[] = guests.map((g) => {
    const memberId = memberByEmail.get(g.email.toLowerCase()) ?? null;
    return {
      id: g.id,
      name: `${g.first_name} ${g.last_name}`,
      business: g.business_name,
      email: g.email,
      phone: g.phone,
      website: g.website,
      about: g.business_description,
      invitedBy: g.invited_by_text,
      requestedOn: formatShortDate(new Date(g.created_at)),
      createdAt: g.created_at,
      changedAt: g.stage_changed_at ?? g.created_at,
      stage: isGuestStage(g.pipeline_stage) ? g.pipeline_stage : 'review',
      status: g.status,
      signedIn: g.source === 'meeting_sign_in',
      addedByHand: !!g.added_by,
      accepted: !!g.accepted_at || !!zoomSentOn.get(g.id),
      declined: g.declined_at ? { called: !!g.decline_called_at } : null,
      zoomSentOn: zoomSentOn.get(g.id) ?? null,
      zoomSentBy: zoomLinkSender(zoomSentAt.get(g.id) ?? null, zoomSends.get(g.id) ?? []),
      zoomDismissed: !!g.zoom_email_dismissed_at,
      formSentOn: invitedOn.get(g.id) ?? null,
      formDue: (() => {
        const w = applicationWait(
          { status: g.status, stage: isGuestStage(g.pipeline_stage) ? g.pipeline_stage : 'review', declined: !!g.declined_at },
          invitedAt.get(g.id) ?? null,
          new Date(now),
        );
        return w ? { on: formatShortDate(w.due), overdue: w.overdue } : null;
      })(),
      paperApplication: paperByGuest.has(g.id),
      application: paperByGuest.has(g.id) ? applicationView(paperByGuest.get(g.id)!) : null,
      interviewDone: !!g.one_on_ones_done_at,
      interviews: interviewSeats(interviewsByGuest.get(g.id) ?? [], (id) => personName.get(id)),
      background: {
        ...emptyBackground(),
        items: BACKGROUND_ITEMS.map((i) => {
          const c = (checksByGuest.get(g.id) ?? []).find((x) => x.item === i.key && isBackgroundItem(x.item));
          return {
            key: i.key,
            checkedBy: c ? (c.checked_by ? (personName.get(c.checked_by) ?? 'Former member') : 'Former member') : null,
            checkedAt: c ? stamp(c.checked_at) : null,
            note: c?.note ?? null,
          };
        }),
        notes: g.background_notes,
        decision: g.background_decision,
        decidedBy: g.background_decided_by ? (personName.get(g.background_decided_by) ?? 'Former member') : g.background_decision ? 'Former member' : null,
        decidedAt: stamp(g.background_decided_at),
        files: filesByGuest.get(g.id) ?? [],
      },
      votes: voters.map((v) => {
        const x = (votesByGuest.get(g.id) ?? []).find((r) => r.voter_id === v.id);
        return { voterId: v.id, name: v.name, vote: x?.vote ?? null, at: x ? stamp(x.voted_at) : null };
      }),
      votingInvitedOn: votingInvitedOn.get(g.id) ?? null,
      archived: !!g.archived_at,
      announcedOn: memberId ? (announcedOn.get(memberId) ?? null) : null,
      announceDismissed: !!g.announce_dismissed_at,
      // No more panel interviews (owner, 2026-12-05): the three interviews are separate.
      panel: null,
      membershipDeclined: g.membership_declined_at ? { called: !!g.membership_called_at } : null,
      welcomeSentOn: memberId ? (welcomeOn.get(memberId) ?? null) : null,
      welcomeDismissed: !!g.welcome_email_dismissed_at,
      applicantId: pendingByEmail.get(g.email.toLowerCase())?.id ?? null,
      survey: g.guest_surveys,
    };
  });
  // Owner, 2026-12-08: archived guests are kept apart, under "Archived guests".
  const list = cards.filter((c) => !c.archived).slice(0, 60);
  const archived = cards.filter((c) => c.archived);

  // Interviewer dropdowns (owner, 2026-12-05): everyone on the Management list, in the list's order.
  const interviewers: PanelistOption[] = [];
  for (const l of leadersRes.data ?? []) {
    const p = firstOf(l.profile) as { id: string; first_name: string; last_name: string } | null;
    if (p && !interviewers.some((x) => x.id === p.id)) interviewers.push({ id: p.id, name: `${p.first_name} ${p.last_name}`, role: l.role });
  }
  const nextMeeting = nextRes.data ? formatShortDate(new Date(nextRes.data.starts_at)) : null;
  const members = (membersRes.data ?? []).map((m) => ({ id: m.id, name: `${m.first_name} ${m.last_name}` }));

  return (
    <GuestStepsProvider interviewers={interviewers} nextMeeting={nextMeeting} meId={viewer?.userId ?? ''} guests={cards}>
      <section id="guests" className="card flex flex-col gap-3.5 p-[22px]" aria-labelledby="gr-h">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="gr-h" className="font-display m-0 text-[22px] font-extrabold">
            Guest invite requests
          </h2>
          {/* Owner, 2026-11-25: the guest board is gone; adding a guest by hand lives here. */}
          <AddGuestForm members={members} />
        </div>
        <p className="text-ink-muted m-0 text-sm">
          Every guest from invite request to approved member, one column per step, with a progress bar per guest. Contact details are under each name. Nothing
          is emailed to the guest until you confirm it in the pop-up; an email you don’t send leaves a reminder (⏰) in its column. <strong>Undo</strong> moves
          a guest back one step; <strong>Forward</strong> opens the decision of the step they are on (nothing is skipped). <strong>Archive</strong> puts a past
          guest away; they stay under Archived guests at the bottom. The Membership Committee gets an update email at every step.
        </p>
        <ol className="text-ink-soft m-0 grid gap-x-6 gap-y-1 pl-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {GUEST_STEPS.map((s) => (
            <li key={s}>
              <strong className="text-heading">{guestStepLabels[s]}:</strong> {guestStepHints[s]}
            </li>
          ))}
        </ol>
        {list.length === 0 ? (
          <EmptyState title="No guest requests yet" />
        ) : (
          <ScrollArea label="Guest invite requests table">
            <table className="data-table">
              <caption className="sr-only">Guest invite requests, one column per step</caption>
              <thead>
                <tr>
                  {/* The guest column stays in place while the steps scroll sideways (owner, 2026-12-08). */}
                  <th scope="col" data-sticky-col className="bg-surface md:sticky md:left-0 md:z-[1] md:shadow-[6px_0_6px_-6px_rgba(0,0,0,0.25)]">
                    Guest
                  </th>
                  {GUEST_STEPS.map((s) => (
                    <th key={s} scope="col">
                      {guestStepLabels[s]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((g) => (
                  <tr key={g.id}>
                    <td className="bg-surface min-w-[230px] align-top md:sticky md:left-0 md:z-[1] md:shadow-[6px_0_6px_-6px_rgba(0,0,0,0.25)]">
                      <div className="flex flex-col gap-1.5">
                        <strong className="text-heading">{g.name}</strong>
                        {g.business ? <span className="text-ink-muted text-sm">{g.business}</span> : null}
                        <GuestProgress g={g} />
                        <ViewGuestFiles g={g} />
                        {/* Owner, 2026-11-25: email, phone, invited by and requested under the name instead of their own columns. */}
                        <details className="text-sm">
                          <summary className="cursor-pointer font-semibold">Details</summary>
                          <dl className="m-0 mt-1 flex max-w-[34ch] flex-col gap-1">
                            <div>
                              <dt className="inline font-semibold">Email: </dt>
                              <dd className="inline break-all">
                                <a href={`mailto:${g.email}`}>{g.email}</a>
                              </dd>
                            </div>
                            <div>
                              <dt className="inline font-semibold">Phone: </dt>
                              <dd className="inline">{g.phone ?? '—'}</dd>
                            </div>
                            <div>
                              <dt className="inline font-semibold">Invited by: </dt>
                              <dd className="inline">{g.invitedBy ?? '—'}</dd>
                            </div>
                            <div>
                              <dt className="inline font-semibold">Requested: </dt>
                              <dd className="inline">{g.requestedOn}</dd>
                            </div>
                            {g.website ? (
                              <div>
                                <dt className="inline font-semibold">Website: </dt>
                                <dd className="inline break-all">
                                  <a href={g.website} target="_blank" rel="noopener noreferrer">
                                    {g.website.replace(/^https?:\/\//i, '')}
                                  </a>
                                </dd>
                              </div>
                            ) : null}
                          </dl>
                          {g.signedIn || g.addedByHand ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {g.signedIn ? <Pill tone="teal">Signed in at the meeting</Pill> : null}
                              {g.addedByHand ? <Pill tone="teal">Added by hand</Pill> : null}
                            </div>
                          ) : null}
                        </details>
                        {g.about ? (
                          <details className="text-sm">
                            <summary className="cursor-pointer">About their business</summary>
                            <p className="m-0 mt-1 max-w-[36ch] whitespace-pre-line">{g.about}</p>
                          </details>
                        ) : null}
                        <SurveyAnswers survey={g.survey} />
                        <UndoStep g={g} />
                        {/* Owner, 2026-12-05: Forward opens this step's decision, then the email option. */}
                        <ForwardStep g={g} />
                        <ArchiveGuest g={g} />
                      </div>
                    </td>
                    {GUEST_STEPS.map((s) => {
                      const st = g.declined
                        ? s === 'accept'
                          ? 'declined'
                          : 'off'
                        : stepState(g.stage, s, g.stage === 'interview' && g.interviewDone, votePassed(g));
                      // The top edge of each step cell is one part of the guest's progress bar.
                      const bar = st === 'declined' ? 'border-t-red' : st === 'done' ? 'border-t-teal' : st === 'current' ? 'border-t-accent' : 'border-t-line';
                      return (
                        <td key={s} className={`${s === 'panel' || s === 'background' ? 'min-w-[190px]' : 'min-w-[160px]'} border-t-4 align-top ${bar}`}>
                          <StepCell g={g} step={s} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea>
        )}
        {archived.length ? (
          <details className="border-line rounded-xl border p-3">
            <summary className="cursor-pointer font-bold">Archived guests ({archived.length})</summary>
            <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0 text-sm">
              {archived.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <strong>{g.name}</strong>
                  {g.business ? <span className="text-ink-muted">{g.business}</span> : null}
                  <span className="text-ink-muted">requested {g.requestedOn}</span>
                  <GuestProgress g={g} />
                  <ArchiveGuest g={g} />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
      <section className="card flex flex-col gap-3.5 p-[22px]" aria-labelledby="ap-h">
        <OpenApplicationOnHash />
        <h2 id="ap-h" className="font-display m-0 text-[22px] font-extrabold">
          Pending applications ({pendingRes.data.length})
        </h2>
        {pendingRes.data.length === 0 ? (
          <EmptyState title="No applications waiting" />
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {pendingRes.data.map((p) => {
              const contact = Array.isArray(p.member_contacts) ? p.member_contacts[0] : p.member_contacts;
              const referrer = Array.isArray(p.referrer) ? p.referrer[0] : p.referrer;
              const app = Array.isArray(p.member_applications) ? p.member_applications[0] : p.member_applications;
              const refs = (app?.references ?? []) as {
                name?: string;
                business?: string | null;
                business_name?: string | null;
                email?: string | null;
                phone?: string | null;
                website?: string | null;
              }[];
              return (
                <li
                  key={p.id}
                  id={`application-${p.id}`}
                  className="border-line target:ring-teal flex scroll-mt-24 flex-wrap items-center justify-between gap-3 rounded-xl border p-4 target:ring-2"
                >
                  <div className="min-w-0">
                    <strong>
                      {p.first_name} {p.last_name}
                    </strong>{' '}
                    · {p.business_name} {p.categories ? `(${p.categories.name})` : ''}
                    <div className="text-ink-muted text-sm">
                      {contact?.email} · applied {formatShortDate(new Date(p.created_at))} · guest visits: {p.guest_meetings_attended}
                      {referrer ? ` · referred by ${referrer.first_name} ${referrer.last_name}` : ''}
                    </div>
                    {app ? (
                      <details className="mt-2">
                        <summary className="text-teal-text cursor-pointer text-sm font-bold">View application</summary>
                        <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
                          {[
                            { k: 'Application date', v: formatShortDate(new Date(`${app.applied_on}T12:00:00Z`)) },
                            { k: 'Business phone', v: app.business_phone },
                            { k: 'Business address', v: app.business_address },
                            { k: 'Website', v: p.website },
                            { k: 'In business for', v: app.years_in_business },
                            { k: 'Product or service', v: app.product_service },
                            { k: 'Education & credentials', v: app.credentials },
                            { k: 'Networking groups', v: app.networking_groups },
                            { k: 'Signed', v: `${app.signature_name} · ${formatShortDate(new Date(app.agreed_at))}` },
                          ].map((r) => (
                            <div key={r.k}>
                              <dt className="text-ink-muted text-[13px] font-bold">{r.k}</dt>
                              <dd className="m-0 whitespace-pre-line">{r.v || '—'}</dd>
                            </div>
                          ))}
                        </dl>
                        {refs.length ? (
                          <div className="mt-3">
                            <p className="text-ink-muted m-0 text-[13px] font-bold">References</p>
                            <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0 text-[15px]">
                              {refs.map((r, i) => (
                                <li key={i}>
                                  <strong>{r.name}</strong>
                                  {r.business ? ` · ${r.business}` : ''}
                                  {r.business_name ? ` · ${r.business_name}` : ''}
                                  {r.email ? (
                                    <>
                                      {' · '}
                                      <a href={`mailto:${r.email}`}>{r.email}</a>
                                    </>
                                  ) : null}
                                  {r.phone ? ` · ${r.phone}` : ''}
                                  {r.website ? ` · ${r.website}` : ''}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </details>
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <ApproveApplicantButton profileId={p.id} name={`${p.first_name} ${p.last_name}`} />
                    <form action={setMemberStatus}>
                      <input type="hidden" name="back" value={back} />
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="status" value="declined" />
                      <button type="submit" className="btn btn-outline btn-sm">
                        Decline
                        <span className="sr-only">
                          {' '}
                          {p.first_name} {p.last_name}
                        </span>
                      </button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-[22px]" aria-labelledby="signin-h">
        <h2 id="signin-h" className="font-display m-0 text-[22px] font-extrabold">
          Visitor sign-in link
        </h2>
        <p className="text-ink-muted m-0 text-sm">
          For visitors who join the Zoom without having asked for an invite. Copy this link and paste it in the Zoom chat during the meeting. Visitors fill in
          their name, email, phone, business and who invited them, and appear in Guest invite requests with First Zoom Done and “Signed in at the meeting”.
        </p>
        <CopySignInLink url={`${env.siteUrl}${visitorSignInPath}`} />
      </section>
    </GuestStepsProvider>
  );
}

type Survey = {
  answered_at: string | null;
  coming_back: string | null;
  interested_in_joining: string | null;
  most_interesting: string | null;
  one_on_one_with: string | null;
  comments: string | null;
};

/** Guest follow-up survey answers (owner meeting 2026-10-30), under the guest's name. */
function SurveyAnswers({ survey }: { survey: Survey | Survey[] | null }) {
  const s = Array.isArray(survey) ? survey[0] : survey;
  if (!s) return null;
  if (!s.answered_at) return <div className="text-ink-muted text-sm">Survey sent, no answer yet</div>;
  const yn = (v: string | null) => (v === 'yes' ? 'Yes' : v === 'maybe' ? 'Maybe' : v === 'no' ? 'No' : '—');
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">Survey answers</summary>
      <dl className="m-0 mt-1 flex max-w-[36ch] flex-col gap-1">
        <div>
          <dt className="inline font-semibold">Coming back: </dt>
          <dd className="inline">{yn(s.coming_back)}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Interested in joining: </dt>
          <dd className="inline">{yn(s.interested_in_joining)}</dd>
        </div>
        {s.most_interesting ? (
          <div>
            <dt className="font-semibold">Most interesting</dt>
            <dd className="m-0 whitespace-pre-line">{s.most_interesting}</dd>
          </div>
        ) : null}
        {s.one_on_one_with ? (
          <div>
            <dt className="font-semibold">One-to-one with</dt>
            <dd className="m-0">{s.one_on_one_with}</dd>
          </div>
        ) : null}
        {s.comments ? (
          <div>
            <dt className="font-semibold">Anything else</dt>
            <dd className="m-0 whitespace-pre-line">{s.comments}</dd>
          </div>
        ) : null}
      </dl>
    </details>
  );
}
