import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
// jsdom joins the visible text and the screen-reader text without the space a browser keeps, hence ` ?` in the names.
import { emptyBackground, interviewSeats, type FinalVote } from '@/lib/guest-pipeline';
import { GuestProgress, GuestStepsProvider, StepCell, type GuestCardData } from './GuestSteps';

// Owner, 2026-12-09: "Final Vote" is now "Voting", before "Membership Approval". Voting has "Send Voting Invitation"
// (confirmed in a pop-up; to the Membership Committee's three voters since 2026-12-11); Membership Approval has
// "Approve membership" once the vote approves them.

const actions = vi.hoisted(() => ({
  sendVotingInvitation: vi.fn(async () => ({ status: 'success' as const, message: 'Voting invitation sent to all 3 of Management.' })),
  approveVotedMembership: vi.fn(async () => ({
    status: 'success' as const,
    message: 'Membership approved. They are now a member.',
    values: { ask: 'welcome' },
  })),
  castFinalVote: vi.fn(async () => ({ status: 'success' as const, message: 'Your vote is saved.' })),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/app/actions/admin', () => ({ inviteToApply: vi.fn(), sendZoomLink: vi.fn() }));
vi.mock('@/app/actions/guests', () => ({
  ...actions,
  acceptGuest: vi.fn(),
  approveApplicant: vi.fn(),
  archiveGuest: vi.fn(),
  confirmPanelSlot: vi.fn(),
  declineGuest: vi.fn(),
  dismissAnnouncement: vi.fn(),
  dismissWelcomeEmail: vi.fn(),
  dismissZoomEmail: vi.fn(),
  markDeclineCalled: vi.fn(),
  markApplicationReturned: vi.fn(),
  markFirstZoomDone: vi.fn(),
  saveBackgroundNotes: vi.fn(),
  sendMemberAnnouncement: vi.fn(),
  sendReceivedEmail: vi.fn(),
  setBackgroundDecision: vi.fn(),
  setBackgroundItem: vi.fn(),
  setInterviewComment: vi.fn(),
  markMembershipCalled: vi.fn(),
  reopenGuest: vi.fn(),
  sendPanelEmails: vi.fn(),
  sendMemberWelcome: vi.fn(),
  sendWelcomeEmail: vi.fn(),
  setInterviewDecision: vi.fn(),
  setInterviewDone: vi.fn(),
  setInterviewer: vi.fn(),
  undoGuestStep: vi.fn(),
}));

const voters = (approve: number): FinalVote[] =>
  ['a', 'b', 'c'].map((id, i) => ({ voterId: id, name: `Voter ${id}`, vote: i < approve ? 'approve' : null, at: null }));

const guest = (o: Partial<GuestCardData> = {}): GuestCardData => ({
  id: 'g1',
  email: 'gina@example.test',
  name: 'Gina Guest',
  phone: '650-555-0100',
  stage: 'interview',
  status: 'applied',
  accepted: true,
  declined: null,
  zoomSentOn: 'Dec 1, 2026',
  zoomDismissed: false,
  formSentOn: 'Dec 2, 2026',
  formDue: null,
  paperApplication: false,
  interviewDone: true,
  interviews: interviewSeats([]),
  background: emptyBackground(),
  votes: voters(0),
  votingInvitedOn: null,
  archived: false,
  announcedOn: null,
  announceDismissed: false,
  panel: null,
  membershipDeclined: null,
  welcomeSentOn: null,
  welcomeDismissed: false,
  zoomSentBy: null,
  applicantId: null,
  application: null,
  ...o,
});

const show = (g: GuestCardData, me: 'voter' | 'sub' | null = 'voter', meId = 'a') =>
  render(
    <GuestStepsProvider nextMeeting={null} meId={meId} guests={[g]} voting={{ me, subs: ['Sam Sub'], bgLead: 'Voter a' }}>
      <GuestProgress g={g} />
      <div data-testid="vote">
        <StepCell g={g} step="vote" />
      </div>
      <div data-testid="membership">
        <StepCell g={g} step="membership" />
      </div>
    </GuestStepsProvider>,
  );

beforeAll(() => {
  // jsdom has no modal dialogs; a minimal stand-in is enough to check which pop-up opens.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

describe('Voting, then Membership Approval (owner, 2026-12-09; three voters, all must approve, since 2026-12-11)', () => {
  it('at Voting: the invitation button opens a confirm pop-up that emails the Membership Committee’s voters', async () => {
    show(guest());
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 6 of 7: Voting');
    expect(screen.getByTestId('vote')).toHaveTextContent('Voting invitation not sent to the Membership Committee yet.');
    expect(screen.getByTestId('vote')).toHaveTextContent('0 of 3 approved');
    expect(screen.getByTestId('membership')).toHaveTextContent('After Voting');
    fireEvent.click(screen.getByRole('button', { name: /^Send Voting Invitation to the Membership Committee ?\(Gina Guest\)$/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Send Voting Invitation to the Membership Committee?' });
    expect(dialog).toHaveTextContent('The 3 voters (Voter a, Voter b, Voter c) get an email');
    expect(dialog).toHaveTextContent('The email names the subs (Sam Sub)');
    fireEvent.click(screen.getByRole('button', { name: 'Send to the Membership Committee' }));
    await waitFor(() => expect(actions.sendVotingInvitation).toHaveBeenCalledOnce());
    expect((actions.sendVotingInvitation.mock.calls[0] as unknown as [unknown, FormData])[1].get('id')).toBe('g1');
  });

  it('once sent: the date and "Send again" instead of the button', () => {
    show(guest({ votingInvitedOn: 'Dec 9, 2026' }));
    expect(screen.getByTestId('vote')).toHaveTextContent('Voting invitation sent Dec 9, 2026');
    expect(screen.getByRole('button', { name: /^Send again ?the voting invitation for Gina Guest$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Send Voting Invitation/ })).toBeNull();
  });

  it('two of three approvals decide nothing yet', () => {
    show(guest({ votes: voters(2), votingInvitedOn: 'Dec 9, 2026' }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 6 of 7: Voting');
    expect(screen.getByTestId('vote')).toHaveTextContent('2 of 3 approved');
    expect(screen.getByTestId('vote')).toHaveTextContent('Waiting for 1 of 3 votes (all 3 must approve).');
  });

  it('the vote approved them: Voting shows Approved, Membership Approval has Approve membership', async () => {
    show(guest({ votes: voters(3), votingInvitedOn: 'Dec 9, 2026' }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 7 of 7: Membership Approval');
    expect(screen.getByTestId('vote')).toHaveTextContent('Approved');
    expect(screen.queryByRole('button', { name: /Voting Invitation|Send again/ })).toBeNull();
    // Owner, 2026-12-09: under the button, how many voted and the result.
    expect(screen.getByTestId('membership')).toHaveTextContent('Vote result: Approved');
    expect(screen.getByTestId('membership')).toHaveTextContent('3 of 3 of the Membership Committee voted: 3 approve, 0 disapprove');
    fireEvent.click(screen.getByRole('button', { name: /^Approve membership ?for Gina Guest$/ }));
    await screen.findByRole('dialog', { name: 'Approve Gina’s membership?' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve membership' }).at(-1)!);
    await waitFor(() => expect(actions.approveVotedMembership).toHaveBeenCalledOnce());
    // Then the welcome email is offered, never sent by itself.
    expect(await screen.findByRole('dialog', { name: 'Email Gina that their membership is approved?' })).toBeInTheDocument();
  });
});

// Owner, 2026-12-11: "If they are not available, Viv, Bob Padrick, and Laura can sub."
describe('A sub votes in place of a voter who is away (owner, 2026-12-11)', () => {
  it('the sub chooses a voter who hasn’t voted, then votes in their seat', async () => {
    const g = guest({ votes: voters(1), votingInvitedOn: 'Dec 9, 2026' });
    show(g, 'sub', 's1');
    fireEvent.click(screen.getByRole('button', { name: /^See the votes \/ vote as a sub ?for Gina Guest$/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Voting: Gina Guest' });
    expect(dialog).toHaveTextContent('A sub (Sam Sub) can vote in place of a voter who is away.');
    const seat = screen.getByRole('combobox', { name: 'Voting in place of' });
    // Only voters who haven't voted can be chosen.
    expect([...(seat as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Choose who is away…', 'Voter b', 'Voter c']);
    const confirm = screen.getByRole('button', { name: /^Confirm my vote/ });
    expect(confirm).toBeDisabled();
    fireEvent.change(seat, { target: { value: 'c' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Your vote' }), { target: { value: 'approve' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(actions.castFinalVote).toHaveBeenCalledOnce());
    const fd = (actions.castFinalVote.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect([fd.get('vote'), fd.get('seat')]).toEqual(['approve', 'c']);
  });

  it('the voter sees who voted in their place', async () => {
    const votes = voters(0).map((v) => (v.voterId === 'a' ? { ...v, vote: 'approve' as const, byId: 's1', by: 'Sam Sub' } : v));
    show(guest({ votes, votingInvitedOn: 'Dec 9, 2026' }));
    fireEvent.click(screen.getByRole('button', { name: /^Change my vote ?for Gina Guest$/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Voting: Gina Guest' });
    expect(dialog).toHaveTextContent('Voted by Sam Sub (sub)');
    expect(dialog).toHaveTextContent('Sam Sub voted in your place.');
    expect(screen.queryByRole('button', { name: /^Confirm my vote/ })).toBeNull();
  });
});

// Owner, 2026-12-10: "make the background check and Interviews be triggered at the same time after the application is
// returned".
describe('Background Check and Interviews at the same time (owner, 2026-12-10)', () => {
  const both = (g: GuestCardData) =>
    render(
      <GuestStepsProvider nextMeeting={null} meId="a" guests={[g]}>
        <GuestProgress g={g} />
        <div data-testid="background">
          <StepCell g={g} step="background" />
        </div>
        <div data-testid="panel">
          <StepCell g={g} step="panel" />
        </div>
        <div data-testid="vote">
          <StepCell g={g} step="vote" />
        </div>
      </GuestStepsProvider>,
    );
  const fresh = { stage: 'application_done' as const, interviewDone: false, votes: [] };
  const twoApproved = interviewSeats([
    { seat: 1, interviewer_id: 'a', done_at: '2026-12-10T10:00:00Z', decision: 'approve' },
    { seat: 2, interviewer_id: 'b', done_at: '2026-12-10T11:00:00Z', decision: 'approve' },
  ]);

  it('form back: both buttons are there at once, and the progress names both steps', async () => {
    both(guest(fresh));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Steps 4–5 of 7: Background Check and Interviews');
    expect(screen.getByRole('button', { name: /^Background Check ?for Gina Guest$/ })).toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: /^Interviews ?for Gina Guest$/ })).toHaveClass('btn-primary');
    expect(screen.getByTestId('panel')).not.toHaveTextContent('After the Background Check');
    expect(screen.getByTestId('vote')).toHaveTextContent('After the Background Check and Interviews');
    // The interviewers can be chosen right away.
    fireEvent.click(screen.getByRole('button', { name: /^Interviews ?for Gina Guest$/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Interviews: Gina Guest' });
    expect(dialog).not.toHaveTextContent('Opens once their Background Check is approved.');
    expect(screen.getByRole('combobox', { name: 'Interviewer 1 for Gina Guest' })).toBeInTheDocument();
  });

  it('interviews passed first: Voting waits for the Background Check', () => {
    both(guest({ ...fresh, stage: 'interview', interviews: twoApproved }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 4 of 7: Background Check');
    expect(screen.getByTestId('panel')).toHaveTextContent('Passed: 2 approved');
    expect(screen.getByTestId('background')).toHaveTextContent('Two interviews are approved. Approve the Background Check to move them on to Voting.');
    expect(screen.getByTestId('vote')).toHaveTextContent('After the Background Check and Interviews');
  });

  it('Background Check approved first: the Interviews are still open', () => {
    both(guest({ ...fresh, stage: 'interview', background: { ...emptyBackground(), decision: 'approve' } }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 5 of 7: Interviews');
    expect(screen.getByTestId('background')).toHaveTextContent('Approved');
    expect(screen.getByRole('button', { name: /^Interviews ?for Gina Guest$/ })).toHaveClass('btn-primary');
  });
});
