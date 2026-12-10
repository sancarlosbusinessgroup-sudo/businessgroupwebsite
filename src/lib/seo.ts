// Search engines and AI assistants (search plan, 2026-12-10). Everything here is invisible on the pages: structured
// data (JSON-LD), the llms.txt files, the crawler list for robots.txt, the old-address redirect and IndexNow.
// Pure functions only, so they can be unit-tested; the pages and routes pass in the live data.

import { bylaws, procedures, purpose } from './governance';
import { site } from './content';

/** The site's one public address. Every other address that serves the site redirects here. */
export const CANONICAL_ORIGIN = 'https://www.bayareareferralpartners.com';

/** The project's original Vercel address: it still served a full copy of the site (audit, 2026-12-10). */
export const LEGACY_HOSTS = ['businessgroupwebsite.vercel.app'];

/**
 * Where to send a request that arrived on an old address, or null to serve it. Only in production: preview
 * deployments have their own per-branch vercel.app addresses and must keep working.
 */
export function legacyHostRedirect(host: string | null, pathAndQuery: string, vercelEnv: string | undefined): string | null {
  if (vercelEnv !== 'production' || !host) return null;
  const bare = host.toLowerCase().replace(/:\d+$/, '');
  if (!LEGACY_HOSTS.includes(bare)) return null;
  return `${CANONICAL_ORIGIN}${pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`}`;
}

/** The facts every page, schema field and AI file repeats word for word, so they never disagree. */
export const facts = {
  oneLine:
    'Bay Area Referral Partners is a business referral networking group in San Carlos, California. One member per profession, no membership fees, meeting every other Monday at 8:15 AM Pacific on Zoom.',
  description:
    'A San Carlos business networking group: one trusted member per category, meeting every other Monday to pass referrals and grow together across the SF Peninsula.',
  founded: `Founded in ${site.founded} with the San Carlos Chamber of Commerce.`,
  meetings: bylaws.meetings,
  fees: procedures.dues,
  onePerProfession: bylaws.acceptance[0] ?? '',
  attendance: procedures.absences[2] ?? '',
  visiting: 'Guests are welcome to attend up to two meetings before applying. A member invites them, or they request an invite on the Visit page.',
  joining:
    'To join: get invited or request an invite, visit up to two meetings, have one-to-ones with three Membership Committee members, then the committee reviews the application.',
  purpose,
} as const;

const ORG_ID = `${CANONICAL_ORIGIN}/#organization`;
const WEBSITE_ID = `${CANONICAL_ORIGIN}/#website`;
const MEETINGS_ID = `${CANONICAL_ORIGIN}/group-meetings#series`;

type Json = Record<string, unknown>;

/** Drops undefined, null and empty-array values, so the JSON-LD stays clean. */
function clean<T extends Json>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0))) as T;
}

export type SchemaMember = { business_name: string; website: string | null; slug: string };

/** The group as one entity, with its website and member businesses (Home and About). */
export function organizationGraph(members: SchemaMember[] = []): Json {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      clean({
        '@type': 'Organization',
        '@id': ORG_ID,
        name: site.name,
        alternateName: ['BARP'],
        url: `${CANONICAL_ORIGIN}/`,
        logo: { '@type': 'ImageObject', url: `${CANONICAL_ORIGIN}/images/logo.png`, width: 600, height: 585 },
        image: `${CANONICAL_ORIGIN}/opengraph-image.jpg`,
        description: facts.description,
        slogan: 'Local businesses, growing through real referrals.',
        foundingDate: String(site.founded),
        foundingLocation: {
          '@type': 'Place',
          name: 'San Carlos, California',
          address: { '@type': 'PostalAddress', addressLocality: 'San Carlos', addressRegion: 'CA', addressCountry: 'US' },
        },
        // Owner, 2026-10-30: the wider area, not a list of towns.
        areaServed: [
          { '@type': 'Place', name: 'San Francisco Bay Area' },
          { '@type': 'Place', name: 'Northern California' },
        ],
        knowsAbout: ['business referral networking', 'small business networking', 'referral marketing', 'one-to-one meetings'],
        contactPoint: { '@type': 'ContactPoint', contactType: 'membership', url: `${CANONICAL_ORIGIN}/visit#request`, availableLanguage: 'English' },
        sameAs: site.profiles,
        member: members.map((m) =>
          clean({ '@type': 'Organization', name: m.business_name, url: m.website ?? undefined, subjectOf: `${CANONICAL_ORIGIN}/members/${m.slug}` }),
        ),
      }),
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        url: `${CANONICAL_ORIGIN}/`,
        name: site.name,
        inLanguage: 'en-US',
        publisher: { '@id': ORG_ID },
      },
    ],
  };
}

/** Home › Section › Page, for every inner public page. */
export function breadcrumbJsonLd(items: { name: string; path: string }[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: 'Home', path: '/' }, ...items].map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: `${CANONICAL_ORIGIN}${it.path}`,
    })),
  };
}

/** The regular meetings as a series (Meeting Schedules page); each meeting page points back to it. */
export function meetingSeriesJsonLd(): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'EventSeries',
    '@id': MEETINGS_ID,
    name: `${site.name} meetings`,
    description: `${facts.meetings} ${facts.visiting}`,
    url: `${CANONICAL_ORIGIN}/group-meetings`,
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    location: { '@type': 'VirtualLocation', url: `${CANONICAL_ORIGIN}/visit` },
    organizer: { '@id': ORG_ID },
    isAccessibleForFree: true,
  };
}

export type SchemaEvent = {
  name: string;
  slug: string;
  startsAt: string;
  endsAt: string;
  online: boolean;
  location?: string | null;
  description?: string | null;
  group: boolean;
  regular?: boolean;
  cancelled?: boolean;
  image?: string | null;
  speakers?: { name: string; business?: string | null }[];
  hostName?: string | null;
};

/** One meeting or member event. Never carries the Zoom link: online meetings point at the Visit page instead. */
export function eventJsonLd(e: SchemaEvent): Json {
  const url = `${CANONICAL_ORIGIN}/events/${e.slug}`;
  return clean({
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.name,
    url,
    startDate: e.startsAt,
    endDate: e.endsAt,
    description: e.description ?? (e.group ? `${facts.meetings} ${facts.visiting}` : undefined),
    eventStatus: e.cancelled ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled',
    eventAttendanceMode: e.online ? 'https://schema.org/OnlineEventAttendanceMode' : 'https://schema.org/OfflineEventAttendanceMode',
    location: e.online
      ? { '@type': 'VirtualLocation', url: e.group ? `${CANONICAL_ORIGIN}/visit` : url }
      : { '@type': 'Place', name: e.location ?? 'San Carlos, CA', address: e.location ?? 'San Carlos, CA' },
    image: e.image ? [e.image] : [`${CANONICAL_ORIGIN}/opengraph-image.jpg`],
    organizer: e.group ? { '@id': ORG_ID } : e.hostName ? { '@type': 'Person', name: e.hostName } : { '@id': ORG_ID },
    superEvent: e.group && e.regular ? { '@id': MEETINGS_ID } : undefined,
    performer: (e.speakers ?? []).map((s) =>
      clean({ '@type': 'Person', name: s.name, worksFor: s.business ? { '@type': 'Organization', name: s.business } : undefined }),
    ),
    isAccessibleForFree: e.group ? true : undefined,
    offers: e.group
      ? {
          '@type': 'Offer',
          price: 0,
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          url: `${CANONICAL_ORIGIN}/visit#request`,
          validFrom: e.startsAt.slice(0, 10),
        }
      : undefined,
  });
}

export type SchemaProfile = {
  slug: string;
  first_name: string;
  last_name: string;
  business_name: string;
  city: string | null;
  website: string | null;
  about: string | null;
  services: string[] | null;
  category: string | null;
  photo: string | null;
};

/** A member's public profile: the person, their business, and their membership of the group. */
export function memberProfileJsonLd(p: SchemaProfile): Json {
  const url = `${CANONICAL_ORIGIN}/members/${p.slug}`;
  const business = clean({
    '@type': 'LocalBusiness',
    name: p.business_name,
    url: p.website ?? undefined,
    description: p.services?.length ? p.services.join(', ') : undefined,
    address: p.city ? { '@type': 'PostalAddress', addressLocality: p.city, addressRegion: 'CA', addressCountry: 'US' } : undefined,
  });
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    mainEntity: clean({
      '@type': 'Person',
      name: `${p.first_name} ${p.last_name}`.trim(),
      url,
      image: p.photo ?? undefined,
      jobTitle: p.category ?? undefined,
      description: p.about ? memberDescription(p) : undefined,
      worksFor: business,
      memberOf: { '@id': ORG_ID, '@type': 'Organization', name: site.name },
    }),
  };
}

/** The search-result description for a member's profile: their own words, about 155 characters. */
export function memberDescription(p: Pick<SchemaProfile, 'business_name' | 'about' | 'services' | 'category' | 'city' | 'first_name' | 'last_name'>): string {
  const who = [p.category, p.city ? `in ${p.city}` : null].filter(Boolean).join(' ');
  const lead = `${p.first_name} ${p.last_name}, ${p.business_name}${who ? `: ${who}` : ''}.`.replace(/\s+/g, ' ');
  const text = (p.about || (p.services?.length ? `Services: ${p.services.join(', ')}.` : '')).replace(/\s+/g, ' ').trim();
  const firstSentence = text.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() ?? text;
  const full = firstSentence ? `${lead} ${firstSentence}` : `${lead} A member of ${site.name}.`;
  return full.length <= 158 ? full : `${full.slice(0, 155).replace(/\s+\S*$/, '')}…`;
}

/** About page: the page is about the organization; the management team are its people. */
export function aboutPageJsonLd(team: { name: string; role: string | null; business?: string | null }[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    url: `${CANONICAL_ORIGIN}/about`,
    mainEntity: { '@id': ORG_ID },
    about: { '@id': ORG_ID },
    mentions: team.map((t) =>
      clean({
        '@type': 'Person',
        name: t.name,
        jobTitle: t.role ?? undefined,
        worksFor: t.business ? { '@type': 'Organization', name: t.business } : undefined,
      }),
    ),
  };
}

/**
 * Crawlers that fetch pages for search results and AI answers. robots.txt names them explicitly so a later change to
 * the catch-all rule can't shut them out by accident. Training crawlers are allowed too: the public pages hold
 * nothing private, and being in the models' own knowledge helps people find the group.
 */
export const NAMED_CRAWLERS = [
  'Googlebot',
  'Bingbot',
  'Applebot',
  'DuckDuckBot',
  'DuckAssistBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'PerplexityBot',
  'Perplexity-User',
  'Claude-SearchBot',
  'Claude-User',
  'ClaudeBot',
  'Google-Extended',
  'Applebot-Extended',
  'Amazonbot',
  'meta-externalagent',
  'MistralAI-User',
  'CCBot',
];

/** Paths kept out of search: member, admin and account pages (audit, 2026-10-27). */
export const PRIVATE_PATHS = [
  '/admin',
  '/dashboard',
  '/profile',
  '/referrals',
  '/closed-business',
  '/one-on-ones',
  '/present',
  '/onboarding',
  '/pending',
  '/auth',
  '/api',
  '/choose-password',
  '/reset-password',
  '/forgot-password',
  '/login',
  '/join',
  '/visitor-sign-in',
  '/offline',
  '/tools',
  '/invite-guest',
  '/meetings',
  '/leaderboard',
  '/visitors-brought',
  '/guest-survey',
];

/** When each fixed public page's content last changed in a meaningful way (sitemap lastmod). */
export const PAGE_UPDATED: Record<string, string> = {
  '/': '2026-12-10',
  '/about': '2026-12-07',
  '/members': '2026-12-10',
  '/visit': '2026-12-05',
  '/group-meetings': '2026-12-10',
  '/events': '2026-12-10',
  '/gallery': '2026-12-10',
  '/bylaws': '2026-10-19',
  '/support': '2026-12-08',
  '/privacy': '2026-10-23',
  '/terms': '2026-10-23',
};

export type LlmsData = {
  memberCount: number | null;
  year: { referrals: number; oneOnOnes: number; closedAmount: number } | null;
  nextMeetings: { title: string; slug: string; startsAt: string; endsAt: string }[];
  members: { name: string; business: string; category: string | null; city: string | null; slug: string }[];
  generatedAt: Date;
};

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const pacific = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: site.timezone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const pacificTime = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: site.timezone, hour: 'numeric', minute: '2-digit' });

/** /llms.txt: a short Markdown map of the site and its key facts for AI tools (llmstxt.org format). */
export function llmsTxt(d: LlmsData): string {
  const lines = [
    `# ${site.name}`,
    '',
    `> ${facts.oneLine}`,
    '',
    `${facts.founded} ${facts.fees} ${facts.onePerProfession} ${facts.visiting}`,
    ...(d.memberCount ? ['', `The group has ${d.memberCount} member businesses.`] : []),
    '',
    '## Key pages',
    '',
    `- [Visit a meeting](${CANONICAL_ORIGIN}/visit): what to expect, the meeting agenda, and the form to request a guest invite`,
    `- [Meeting schedule](${CANONICAL_ORIGIN}/group-meetings): every upcoming meeting with its presenters`,
    `- [Members](${CANONICAL_ORIGIN}/members): the member businesses, one per profession`,
    `- [About](${CANONICAL_ORIGIN}/about): history since ${site.founded}, the management team, and how the group measures results`,
    `- [Bylaws and procedures](${CANONICAL_ORIGIN}/bylaws): membership rules, attendance and expectations`,
    `- [Member events](${CANONICAL_ORIGIN}/events): mixers and workshops hosted by members`,
    '',
    '## Optional',
    '',
    `- [Full facts for AI tools](${CANONICAL_ORIGIN}/llms-full.txt): meeting format, rules, results, upcoming meetings and the member list`,
    `- [Gallery](${CANONICAL_ORIGIN}/gallery): photos from meetings and events`,
    '',
  ];
  return lines.join('\n');
}

/** /llms-full.txt: every fact an AI assistant needs to describe the group correctly, from live data. */
export function llmsFullTxt(d: LlmsData): string {
  const out: string[] = [
    `# ${site.name}: facts`,
    '',
    `> ${facts.oneLine}`,
    '',
    `Updated ${d.generatedAt.toISOString().slice(0, 10)} from the live website.`,
    '',
  ];
  out.push('## At a glance', '');
  out.push(`- What it is: ${facts.description}`);
  out.push(`- Founded: ${facts.founded}`);
  out.push(`- Meetings: ${facts.meetings}`);
  if (d.nextMeetings[0]) out.push(`- Meeting time: ${pacificTime(d.nextMeetings[0].startsAt)} to ${pacificTime(d.nextMeetings[0].endsAt)} Pacific`);
  out.push(`- Cost: ${facts.fees}`);
  out.push(`- Exclusivity: ${facts.onePerProfession}`);
  out.push(`- Attendance: ${facts.attendance} Substitutes are encouraged.`);
  if (d.memberCount) out.push(`- Size: ${d.memberCount} member businesses`);
  out.push(`- Website: ${CANONICAL_ORIGIN}/`);
  out.push('');
  if (d.year) {
    out.push('## Results in the past 12 months', '');
    out.push(`- Closed business between members: ${money(d.year.closedAmount)}`);
    out.push(`- Referrals passed: ${d.year.referrals}`);
    out.push(`- One-to-one meetings: ${d.year.oneOnOnes}`);
    out.push('', 'Members report referrals, one-to-ones and closed business on the website; the totals are the sum of those reports.', '');
  }
  out.push('## How to visit and join', '', `- ${facts.visiting}`, `- ${facts.joining}`, `- Request an invite: ${CANONICAL_ORIGIN}/visit#request`, '');
  out.push('## What members commit to', '', ...procedures.weekly.map((w) => `- ${w}`), `- ${facts.attendance}`, '');
  if (d.nextMeetings.length) {
    out.push('## Upcoming meetings', '');
    for (const m of d.nextMeetings) out.push(`- ${pacific(m.startsAt)} Pacific: [${m.title}](${CANONICAL_ORIGIN}/events/${m.slug})`);
    out.push('');
  }
  if (d.members.length) {
    out.push('## Member businesses', '');
    for (const m of d.members) {
      const extra = [m.category, m.city].filter(Boolean).join(', ');
      out.push(`- [${m.business}](${CANONICAL_ORIGIN}/members/${m.slug}): ${m.name}${extra ? ` (${extra})` : ''}`);
    }
    out.push('');
  }
  return out.join('\n');
}

/** IndexNow key: public by design (search engines fetch it from /<key>.txt to confirm the site owns the URLs). */
export const INDEXNOW_KEY = 'de69d86197624b53fe212e7e037483ab';

/** The public pages to tell search engines about when a kind of public data changes. */
export function indexNowUrlsFor(tags: string[]): string[] {
  const paths = new Set<string>();
  for (const t of tags) {
    if (t === 'meetings') ['/', '/group-meetings', '/events', '/llms-full.txt'].forEach((p) => paths.add(p));
    if (t === 'directory') ['/', '/members', '/llms-full.txt'].forEach((p) => paths.add(p));
    if (t === 'gallery') paths.add('/gallery');
    if (t === 'leadership') paths.add('/about');
  }
  return [...paths].map((p) => `${CANONICAL_ORIGIN}${p}`);
}
