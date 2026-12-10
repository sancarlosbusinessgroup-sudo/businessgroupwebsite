import type { Metadata } from 'next';
import { JsonLd } from '@/components/site/JsonLd';
import { meetingSeriesJsonLd, breadcrumbJsonLd } from '@/lib/seo';
import { CalendarPage, type CalendarSearch } from '@/components/CalendarPage';

export const metadata: Metadata = {
  title: 'Meeting Schedules',
  description: 'Our meeting schedule: every other Monday at 8:15 AM Pacific, online on Zoom, with 5- and 10-minute member presentations.',
  alternates: { canonical: '/group-meetings' },
};

/** The group's own meetings and gatherings. Member-hosted events are on /events. */
export default async function GroupMeetingsPage({ searchParams }: { searchParams: Promise<CalendarSearch> }) {
  return (
    <>
      {[meetingSeriesJsonLd(), breadcrumbJsonLd([{ name: 'Meeting Schedules', path: '/group-meetings' }])].map((d, i) => (
        <JsonLd key={i} data={d} />
      ))}
      <CalendarPage kind="group" sp={await searchParams} />
    </>
  );
}
