import 'server-only';
import { getDirectory, getMemberCount, getUpcomingMeetings, getYearActivity } from './public';
import type { LlmsData } from '../seo';

/**
 * Live data for /llms.txt and /llms-full.txt (search plan, 2026-12-10). Each part falls back to empty on an error.
 * Open professions are left out on purpose: the owner removed that list from the Visit page (2026-10-25).
 */
export async function loadLlmsData(): Promise<LlmsData> {
  const [memberCount, year, meetings, members] = await Promise.all([
    getMemberCount().catch(() => null),
    getYearActivity().catch(() => null),
    getUpcomingMeetings(6).catch(() => []),
    getDirectory().catch(() => []),
  ]);
  return {
    memberCount,
    year,
    nextMeetings: meetings
      .filter((m) => m.category === 'Networking')
      .slice(0, 4)
      .map((m) => ({ title: m.title, slug: m.slug, startsAt: m.starts_at, endsAt: m.ends_at })),
    members: members.map((m) => ({
      name: `${m.first_name} ${m.last_name}`.trim(),
      business: m.business_name,
      category: m.categories?.name ?? null,
      city: m.city,
      slug: m.slug,
    })),
    generatedAt: new Date(),
  };
}
