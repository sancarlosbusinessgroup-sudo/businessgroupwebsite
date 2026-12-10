import type { Metadata } from 'next';
import { JsonLd } from '@/components/site/JsonLd';
import { breadcrumbJsonLd } from '@/lib/seo';
import { CalendarPage, type CalendarSearch } from '@/components/CalendarPage';

export const metadata: Metadata = {
  title: 'Member events',
  description: 'Mixers, workshops and community events hosted by our members, plus our regular Monday meetings.',
  alternates: { canonical: '/events' },
};

/** Events hosted by members. Group meetings have their own page (/group-meetings). */
export default async function EventsPage({ searchParams }: { searchParams: Promise<CalendarSearch> }) {
  return (
    <>
      {[breadcrumbJsonLd([{ name: 'Member events', path: '/events' }])].map((d, i) => (
        <JsonLd key={i} data={d} />
      ))}
      <CalendarPage kind="member" sp={await searchParams} />
    </>
  );
}
