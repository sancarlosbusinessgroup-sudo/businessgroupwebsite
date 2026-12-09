import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileMeetingBar } from './MobileMeetingBar';

const push = vi.fn();
const openLiveChat = vi.fn(async () => true);

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push }) }));
vi.mock('@/lib/chat-client', () => ({ openLiveChat: () => openLiveChat() }));
vi.mock('@/app/actions/member', () => ({ joinMeeting: vi.fn() }));

const when = 'Monday, Nov 2 · 8:15 AM PT';

beforeEach(() => {
  push.mockClear();
  openLiveChat.mockClear();
});

describe('MobileMeetingBar', () => {
  it('visitors: the chat button sits beside "Log In" when live chat is on', () => {
    render(<MobileMeetingBar meetingId="m-1" when={when} member={false} chatEnabled />);
    const login = screen.getByRole('link', { name: 'Log In' });
    const chat = screen.getByRole('button', { name: 'Chat with support' });
    expect(login.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(chat);
    expect(openLiveChat).toHaveBeenCalledOnce();
  });

  it('members: the second row has Referrals, One-to-ones and Closed Bus., and no chat button (owner, 2026-12-09)', () => {
    render(<MobileMeetingBar meetingId="m-1" when={when} member chatEnabled />);
    const row = screen.getByRole('navigation', { name: 'Report activity' });
    const links = within(row).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Referrals', 'One-to-ones', 'Closed Bus. (closed business)']);
    // Shown as "Closed Bus." so it fits on one line; the rest is for screen readers only.
    expect(within(links[2]!).getByText('(closed business)', { exact: false })).toHaveClass('sr-only');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/referrals', '/one-on-ones', '/closed-business']);
    expect(screen.queryByRole('button', { name: 'Chat with support' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Join in Zoom' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Log In' })).toBeNull();
  });

  it('visitors: no report buttons, so no Closed Bus.', () => {
    render(<MobileMeetingBar meetingId="m-1" when={when} member={false} chatEnabled />);
    expect(screen.queryByRole('navigation', { name: 'Report activity' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Closed Bus/ })).toBeNull();
  });

  it('leaves out the chat button while live chat is switched off', () => {
    render(<MobileMeetingBar meetingId="m-1" when={when} member={false} chatEnabled={false} />);
    expect(screen.queryByRole('button', { name: 'Chat with support' })).toBeNull();
  });

  it('sends the visitor to the support page when the chat cannot load', async () => {
    openLiveChat.mockResolvedValueOnce(false);
    render(<MobileMeetingBar meetingId="m-1" when={when} member={false} chatEnabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Chat with support' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/support'));
  });

  it('shows "Date to be announced" and the chat button when no meeting is scheduled', () => {
    render(<MobileMeetingBar meetingId={null} when={null} member={false} chatEnabled />);
    expect(screen.getByText('Date to be announced')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chat with support' })).toBeInTheDocument();
  });
});
