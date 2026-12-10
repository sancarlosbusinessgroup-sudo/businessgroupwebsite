import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { FilingNoticeHost } from '@/components/FilingNoticeDialog';
import { Footer } from '@/components/site/Footer';
import { Header } from '@/components/site/Header';
import { LiveChat } from '@/components/site/LiveChat';
import { MeetingDayZoomPopup } from '@/components/MeetingDayZoomPopup';
import { MobileMeetingBar } from '@/components/site/MobileMeetingBar';
import { ServiceWorker } from '@/components/site/ServiceWorker';
import { WebAnalytics } from '@/components/site/WebAnalytics';
import { getViewer } from '@/lib/auth';
import { chatVisitor, tidioConfigFromEnv } from '@/lib/chat';
import { site } from '@/lib/content';
import { getNextMeeting } from '@/lib/data/public';
import { formatMeetingDate, formatMeetingTime, localDateKey, nowMs } from '@/lib/dates';
import { env } from '@/lib/env';
import { jakarta, sourceSans } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  title: { default: site.name, template: `%s · ${site.shortName}` },
  description: 'A local business networking group: meet every other Monday, refer each other, and grow together across the SF Peninsula.',
  appleWebApp: { capable: true, title: 'BARP', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0c1919' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const chat = tidioConfigFromEnv();
  const [viewer, next] = await Promise.all([getViewer(), getNextMeeting().catch(() => null)]);
  const approved = viewer?.profile?.status === 'approved';
  const nextStart = next ? new Date(next.starts_at) : null;
  // Owner, 2026-12-08: on a meeting day, members get a pop-up with the Zoom link when they come to the site.
  const now = nowMs();
  const meetingToday = approved && next && nextStart && next.is_online && localDateKey(nextStart) === localDateKey(new Date(now)) ? next : null;
  return (
    <html lang="en" className={`${jakarta.variable} ${sourceSans.variable}`}>
      <body>
        <ServiceWorker />
        <Header />
        <main id="main">{children}</main>
        <Footer />
        {/* Pop-up after filing activity: counts now or waits for confirmation (owner, 2026-11-26). */}
        {approved ? <FilingNoticeHost /> : null}
        {meetingToday && nextStart ? (
          <MeetingDayZoomPopup
            meetingId={meetingToday.id}
            title={meetingToday.title}
            when={`Today, ${formatMeetingTime(nextStart)}–${formatMeetingTime(new Date(meetingToday.ends_at))} PT`}
            live={now >= nextStart.getTime() - 30 * 60_000}
          />
        ) : null}
        {next || chat ? (
          <MobileMeetingBar
            meetingId={next?.id ?? null}
            when={nextStart ? `${formatMeetingDate(nextStart)} · ${formatMeetingTime(nextStart)} PT` : null}
            member={approved}
            chatEnabled={!!chat}
          />
        ) : null}
        {chat ? (
          <LiveChat {...chat} visitor={approved ? chatVisitor(viewer?.userId ?? null, viewer?.profile ?? null, viewer?.email ?? null) : undefined} />
        ) : null}
        {/* Visit counting, no cookies; codes and personal query values are removed from the address first (owner, 2026-12-10).
            Only on Vercel (the live site and previews): anywhere else the counting script does not exist. */}
        {process.env.VERCEL === '1' ? <WebAnalytics /> : null}
      </body>
    </html>
  );
}
