import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// jsdom joins the visible text and the screen-reader text without the space a browser keeps, hence ` ?` in the names.
import { BACKGROUND_DRIVE_FOLDER, emptyBackground, interviewSeats, type BackgroundFile } from '@/lib/guest-pipeline';
import { GuestStepsProvider, StepCell, ViewGuestFiles, type GuestCardData } from './GuestSteps';

// Owner, 2026-12-09: in the Background Check pop-up, admins attach screenshots and documents (or a link) to each
// checklist item and under Findings for the whole check, and can open the team's Google Drive folder.

const actions = vi.hoisted(() => ({
  addBackgroundFile: vi.fn(async () => ({ status: 'success' as const, message: 'Added.' })),
  addBackgroundLink: vi.fn(async () => ({ status: 'success' as const, message: 'Added the link.' })),
  removeBackgroundFile: vi.fn(async () => ({ status: 'success' as const, message: 'Removed.' })),
}));
const storage = vi.hoisted(() => ({ upload: vi.fn(async () => ({ data: {}, error: null as Error | null })) }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/supabase/browser', () => ({ createClient: () => ({ storage: { from: () => ({ upload: storage.upload }) } }) }));
vi.mock('@/app/actions/admin', () => ({ inviteToApply: vi.fn(), sendZoomLink: vi.fn() }));
vi.mock('@/app/actions/guests', () => ({
  ...actions,
  acceptGuest: vi.fn(),
  approveApplicant: vi.fn(),
  approveVotedMembership: vi.fn(),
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
  sendVotingInvitation: vi.fn(),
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

const GUEST = '11111111-2222-4333-8444-555555555555';

const file = (o: Partial<BackgroundFile>): BackgroundFile => ({
  id: 'f1',
  item: 'yelp',
  title: 'yelp-page.png',
  kind: 'file',
  href: '/admin/background-files/f1',
  size: 245760,
  contentType: 'image/png',
  addedBy: 'Laura Biche',
  addedAt: 'Dec 9, 2026, 10:00 AM',
  ...o,
});

const guest = (o: Partial<GuestCardData> = {}): GuestCardData => ({
  id: GUEST,
  email: 'gina@example.test',
  name: 'Gina Guest',
  phone: '650-555-0100',
  stage: 'application_done',
  status: 'applied',
  accepted: true,
  declined: null,
  zoomSentOn: 'Dec 1, 2026',
  zoomDismissed: false,
  formSentOn: 'Dec 2, 2026',
  formDue: null,
  paperApplication: false,
  interviewDone: false,
  interviews: interviewSeats([]),
  background: emptyBackground(),
  votes: [],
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

async function openCheck(g: GuestCardData) {
  render(
    <GuestStepsProvider nextMeeting={null} meId="a" guests={[g]}>
      <StepCell g={g} step="background" />
    </GuestStepsProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /^Background Check/ }));
  return screen.findByRole('dialog', { name: 'Background Check: Gina Guest' });
}

const sent = (fn: { mock: { calls: unknown[][] } }) => Object.fromEntries((fn.mock.calls.at(-1)![1] as FormData).entries());

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('crypto', { ...crypto, randomUUID: () => '99999999-8888-4777-8666-555555555555' });
});

describe('Background Check files (owner, 2026-12-09)', () => {
  it('links to the team’s Google Drive folder, and every item plus Findings can take a file or a link', async () => {
    const dialog = await openCheck(guest());
    const drive = within(dialog).getByRole('link', { name: /Open the BARP Background Check folder in Google Drive/ });
    expect(drive).toHaveAttribute('href', BACKGROUND_DRIVE_FOLDER);
    expect(drive).toHaveAttribute('target', '_blank');
    // 8 checklist items + Findings.
    expect(within(dialog).getAllByText('Attach a file')).toHaveLength(9);
    expect(within(dialog).getByLabelText(/^Attach a file ?to Yelp reviews$/)).toHaveAttribute('type', 'file');
    expect(within(dialog).getByRole('button', { name: /^Add a link ?to Yelp reviews$/ })).toBeInTheDocument();
    expect(within(dialog).getByText('Files for the whole check')).toBeInTheDocument();
  });

  it('shows attached files under their item, with size, who added them and when', async () => {
    const b = {
      ...emptyBackground(),
      files: [file({}), file({ id: 'f2', item: null, kind: 'link', title: 'Google Drive file', href: 'https://drive.google.com/x', size: null })],
    };
    const dialog = await openCheck(guest({ background: b }));
    const yelp = within(dialog).getByRole('list', { name: 'Files attached to Yelp reviews' });
    expect(within(yelp).getByRole('link', { name: /yelp-page\.png/ })).toHaveAttribute('href', '/admin/background-files/f1');
    expect(yelp).toHaveTextContent('240 KB · Laura Biche, Dec 9, 2026, 10:00 AM');
    const findings = within(dialog).getByRole('list', { name: 'Files attached to Findings' });
    expect(within(findings).getByRole('link', { name: /Google Drive file/ })).toHaveAttribute('href', 'https://drive.google.com/x');
  });

  it('uploads a screenshot to the guest’s folder in private storage, then records it for that item', async () => {
    const dialog = await openCheck(guest());
    const input = within(dialog).getByLabelText(/^Attach a file ?to Yelp reviews$/) as HTMLInputElement;
    const shot = new File(['png-bytes'], 'Yelp Screenshot.PNG', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [shot] } });
    await waitFor(() => expect(actions.addBackgroundFile).toHaveBeenCalledOnce());
    const path = `${GUEST}/99999999-8888-4777-8666-555555555555.png`;
    expect(storage.upload).toHaveBeenCalledWith(path, shot, { contentType: 'image/png' });
    expect(sent(actions.addBackgroundFile)).toEqual({ guestId: GUEST, item: 'yelp', path, fileName: 'Yelp Screenshot.PNG', size: String(shot.size) });
  });

  it('refuses other kinds of file before uploading', async () => {
    const dialog = await openCheck(guest());
    const input = within(dialog).getByLabelText(/^Attach a file ?for the whole check$/);
    fireEvent.change(input, { target: { files: [new File(['x'], 'tool.exe')] } });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent("That kind of file can't be added.");
    expect(storage.upload).not.toHaveBeenCalled();
    expect(actions.addBackgroundFile).not.toHaveBeenCalled();
  });

  it('adds a link for the whole check', async () => {
    const dialog = await openCheck(guest());
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add a link ?for the whole check$/ }));
    fireEvent.change(within(dialog).getByLabelText(/^Link/), { target: { value: 'https://drive.google.com/file/d/abc/view' } });
    fireEvent.change(within(dialog).getByLabelText('Name (optional)'), { target: { value: 'BBB screenshot' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add link/ }));
    await waitFor(() => expect(actions.addBackgroundLink).toHaveBeenCalledOnce());
    expect(sent(actions.addBackgroundLink)).toEqual({ guestId: GUEST, item: '', url: 'https://drive.google.com/file/d/abc/view', title: 'BBB screenshot' });
  });

  it('removing asks once more first', async () => {
    const dialog = await openCheck(guest({ background: { ...emptyBackground(), files: [file({})] } }));
    fireEvent.click(within(dialog).getByRole('button', { name: /^Remove ?yelp-page\.png$/ }));
    expect(actions.removeBackgroundFile).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Yes, remove ?yelp-page\.png$/ }));
    await waitFor(() => expect(actions.removeBackgroundFile).toHaveBeenCalledOnce());
    expect(sent(actions.removeBackgroundFile)).toEqual({ id: 'f1' });
  });

  it('the step shows how many files are attached', () => {
    const g = guest({ background: { ...emptyBackground(), files: [file({}), file({ id: 'f2', item: 'bbb' })] } });
    render(
      <GuestStepsProvider nextMeeting={null} meId="a" guests={[g]}>
        <StepCell g={g} step="background" />
      </GuestStepsProvider>,
    );
    expect(screen.getByText('2 files attached')).toBeInTheDocument();
  });

  it('before the application form is back there is no Background Check to attach to', () => {
    const g = guest({ stage: 'send_application' });
    render(
      <GuestStepsProvider nextMeeting={null} meId="a" guests={[g]}>
        <StepCell g={g} step="background" />
      </GuestStepsProvider>,
    );
    expect(screen.queryByRole('button', { name: /^Background Check/ })).toBeNull();
  });

  describe('View files: one applicant’s files to review', () => {
    const withFiles = () =>
      guest({
        stage: 'interview',
        background: {
          ...emptyBackground(),
          items: emptyBackground().items.map((i) =>
            i.key === 'yelp' ? { ...i, checkedBy: 'Bob Padrick', checkedAt: 'Dec 9, 2026, 9:00 AM', note: '4.5 stars' } : i,
          ),
          notes: 'All good.',
          decision: 'approve',
          files: [
            file({}),
            file({ id: 'f2', item: 'licenses', title: 'license.pdf', contentType: 'application/pdf', href: '/admin/background-files/f2' }),
            file({ id: 'f3', item: null, kind: 'link', title: 'Google Drive file', href: 'https://drive.google.com/x', size: null, contentType: null }),
          ],
        },
      });

    it('no button until something is attached', () => {
      const g = guest();
      render(
        <GuestStepsProvider nextMeeting={null} meId="a" guests={[g]}>
          <ViewGuestFiles g={g} />
        </GuestStepsProvider>,
      );
      expect(screen.queryByRole('button', { name: /View files/ })).toBeNull();
    });

    it('opens only that applicant’s files, grouped by item, pictures previewed, at a later step too', async () => {
      const g = withFiles();
      render(
        <GuestStepsProvider nextMeeting={null} meId="a" guests={[g]}>
          <ViewGuestFiles g={g} />
        </GuestStepsProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: /^View files \(3\) ?for Gina Guest$/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Background Check files: Gina Guest' });
      const yelp = within(dialog).getByRole('region', { name: 'Yelp reviews' });
      expect(yelp).toHaveTextContent('Checked by Bob Padrick, Dec 9, 2026, 9:00 AM');
      expect(yelp).toHaveTextContent('Note: 4.5 stars');
      expect(within(yelp).getByRole('link', { name: /yelp-page\.png/ })).toHaveAttribute('href', '/admin/background-files/f1');
      expect(yelp.querySelector('img')).toHaveAttribute('src', '/admin/background-files/f1');
      const lic = within(dialog).getByRole('region', { name: 'Licenses, insurance and certifications' });
      expect(lic.querySelector('img')).toBeNull();
      expect(within(lic).getByRole('link', { name: /license\.pdf/ })).toBeInTheDocument();
      expect(within(within(dialog).getByRole('region', { name: 'Whole check (Findings)' })).getByRole('link', { name: /Google Drive file/ })).toHaveAttribute(
        'href',
        'https://drive.google.com/x',
      );
      expect(dialog).toHaveTextContent('Findings: All good.');
      expect(dialog).toHaveTextContent(/Nothing attached for: Website, LinkedIn/);
      // Read only: no adding or removing here.
      expect(within(dialog).queryByText('Attach a file')).toBeNull();
      expect(within(dialog).queryByRole('button', { name: /^Remove/ })).toBeNull();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Open the Background Check' }));
      expect(await screen.findByRole('dialog', { name: 'Background Check: Gina Guest' })).toBeInTheDocument();
    });
  });
});
