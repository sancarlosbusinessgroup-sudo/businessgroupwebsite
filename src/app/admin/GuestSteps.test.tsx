import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
// jsdom joins the visible text and the screen-reader text without the space a browser keeps, hence ` ?` in the names.
import { emptyBackground, interviewSeats, type FinalVote } from '@/lib/guest-pipeline';
import { GuestProgress, GuestStepsProvider, StepCell, type GuestCardData } from './GuestSteps';

// Owner, 2026-12-09: "Final Vote" is now "Voting", before "Membership Approval". Voting has "Send Voting Invitation to
// All Management" (confirmed in a pop-up); Membership Approval has "Approve membership" once the vote approves them.

const actions = vi.hoisted(() => ({
  sendVotingInvitation: vi.fn(async () => ({ status: 'success' as const, message: 'Voting invitation sent to all 3 of Management.' })),
  approveVotedMembership: vi.fn(async () => ({
    status: 'success' as const,
    message: 'Membership approved. They are now a member.',
    values: { ask: 'welcome' },
  })),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/app/actions/admin', () => ({ inviteToApply: vi.fn(), sendZoomLink: vi.fn() }));
vi.mock('@/app/actions/guests', () => ({
  ...actions,
  acceptGuest: vi.fn(),
  addBackgroundFile: vi.fn(),
  addBackgroundLink: vi.fn(),
  removeBackgroundFile: vi.fn(),
  approveApplicant: vi.fn(),
  archiveGuest: vi.fn(),
  castFinalVote: vi.fn(),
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

const show = (g: GuestCardData) =>
  render(
    <GuestStepsProvider nextMeeting={null} meId="a" guests={[g]}>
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

describe('Voting, then Membership Approval (owner, 2026-12-09)', () => {
  it('at Voting: the invitation button opens a confirm pop-up that emails all of Management', async () => {
    show(guest());
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 6 of 7: Voting');
    expect(screen.getByTestId('vote')).toHaveTextContent('Voting invitation not sent to Management yet.');
    expect(screen.getByTestId('membership')).toHaveTextContent('After Voting');
    fireEvent.click(screen.getByRole('button', { name: /^Send Voting Invitation to All Management ?\(Gina Guest\)$/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Send Voting Invitation to All Management?' });
    expect(dialog).toHaveTextContent('Everyone on the Management list who votes (3 people) gets an email');
    fireEvent.click(screen.getByRole('button', { name: 'Send to all Management' }));
    await waitFor(() => expect(actions.sendVotingInvitation).toHaveBeenCalledOnce());
    expect((actions.sendVotingInvitation.mock.calls[0] as unknown as [unknown, FormData])[1].get('id')).toBe('g1');
  });

  it('once sent: the date and "Send again" instead of the button', () => {
    show(guest({ votingInvitedOn: 'Dec 9, 2026' }));
    expect(screen.getByTestId('vote')).toHaveTextContent('Voting invitation sent Dec 9, 2026');
    expect(screen.getByRole('button', { name: /^Send again ?the voting invitation for Gina Guest$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Send Voting Invitation/ })).toBeNull();
  });

  it('the vote approved them: Voting shows Approved, Membership Approval has Approve membership', async () => {
    show(guest({ votes: voters(2), votingInvitedOn: 'Dec 9, 2026' }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 7 of 7: Membership Approval');
    expect(screen.getByTestId('vote')).toHaveTextContent('Approved');
    expect(screen.queryByRole('button', { name: /Voting Invitation|Send again/ })).toBeNull();
    // Owner, 2026-12-09: under the button, how many of Management voted and the result.
    expect(screen.getByTestId('membership')).toHaveTextContent('Vote result: Approved');
    expect(screen.getByTestId('membership')).toHaveTextContent('2 of 3 of Management voted: 2 approve, 0 disapprove');
    fireEvent.click(screen.getByRole('button', { name: /^Approve membership ?for Gina Guest$/ }));
    await screen.findByRole('dialog', { name: 'Approve Gina’s membership?' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve membership' }).at(-1)!);
    await waitFor(() => expect(actions.approveVotedMembership).toHaveBeenCalledOnce());
    // Then the welcome email is offered, never sent by itself.
    expect(await screen.findByRole('dialog', { name: 'Email Gina that their membership is approved?' })).toBeInTheDocument();
  });
});
