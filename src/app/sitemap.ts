import type { MetadataRoute } from 'next';
import { getDirectory, getUpcomingMeetings } from '@/lib/data/public';
import { getUpcomingMemberEvents } from '@/lib/data/events';
import { CANONICAL_ORIGIN, PAGE_UPDATED } from '@/lib/seo';

/** The public pages, member listings and upcoming events (audit, 2026-10-27; real dates added 2026-12-10). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = CANONICAL_ORIGIN;
  const page = (path: string, changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'], priority: number) => ({
    url: `${base}${path === '/' ? '/' : path}`,
    lastModified: PAGE_UPDATED[path],
    changeFrequency,
    priority,
  });
  const fixed: MetadataRoute.Sitemap = [
    page('/', 'weekly', 1),
    page('/about', 'monthly', 0.8),
    page('/members', 'weekly', 0.9),
    page('/visit', 'monthly', 0.9),
    page('/group-meetings', 'weekly', 0.7),
    page('/events', 'weekly', 0.7),
    page('/gallery', 'monthly', 0.5),
    page('/bylaws', 'yearly', 0.3),
    page('/support', 'yearly', 0.3),
    page('/privacy', 'yearly', 0.2),
    page('/terms', 'yearly', 0.2),
  ];
  const [members, meetings, events] = await Promise.all([
    getDirectory().catch(() => []),
    getUpcomingMeetings(12).catch(() => []),
    getUpcomingMemberEvents(50).catch(() => []),
  ]);
  return [
    ...fixed,
    ...members.map((m) => ({
      url: `${base}/members/${m.slug}`,
      lastModified: m.approved_at ?? undefined,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...meetings.map((m) => ({ url: `${base}/events/${m.slug}`, lastModified: m.created_at, changeFrequency: 'weekly' as const, priority: 0.5 })),
    ...events.map((e) => ({ url: `${base}/events/${e.slug}`, changeFrequency: 'weekly' as const, priority: 0.5 })),
  ];
}
