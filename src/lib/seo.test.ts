import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CANONICAL_ORIGIN,
  INDEXNOW_KEY,
  NAMED_CRAWLERS,
  PAGE_UPDATED,
  PRIVATE_PATHS,
  aboutPageJsonLd,
  breadcrumbJsonLd,
  eventJsonLd,
  facts,
  indexNowUrlsFor,
  legacyHostRedirect,
  llmsFullTxt,
  llmsTxt,
  meetingSeriesJsonLd,
  memberDescription,
  memberProfileJsonLd,
  organizationGraph,
  type LlmsData,
} from './seo';

const profile = {
  slug: 'flaig-insurance',
  first_name: 'Dana',
  last_name: 'Example',
  business_name: 'Example Insurance',
  city: 'San Carlos',
  website: 'https://example.com',
  about: 'Dana helps families and small businesses choose the right insurance. Second sentence here.',
  services: ['Home', 'Auto'],
  category: 'Insurance',
  photo: null,
};

const data: LlmsData = {
  memberCount: 28,
  year: { referrals: 29, oneOnOnes: 33, closedAmount: 344113.4 },
  nextMeetings: [{ title: 'BARP Meeting: Jan 4', slug: 'group-meeting-2027-01-04', startsAt: '2027-01-04T16:15:00Z', endsAt: '2027-01-04T17:45:00Z' }],
  members: [{ name: 'Dana Example', business: 'Example Insurance', category: 'Insurance', city: 'San Carlos', slug: 'flaig-insurance' }],
  generatedAt: new Date('2026-12-10T00:00:00Z'),
};

describe('legacyHostRedirect (search plan, 2026-12-10)', () => {
  it('sends the old vercel.app address to www, keeping path and query', () => {
    expect(legacyHostRedirect('businessgroupwebsite.vercel.app', '/visit?ref=abc', 'production')).toBe(`${CANONICAL_ORIGIN}/visit?ref=abc`);
    expect(legacyHostRedirect('BusinessGroupWebsite.vercel.app:443', '/', 'production')).toBe(`${CANONICAL_ORIGIN}/`);
  });
  it('leaves preview deployments, local runs and the real domain alone', () => {
    expect(legacyHostRedirect('businessgroupwebsite.vercel.app', '/', 'preview')).toBeNull();
    expect(legacyHostRedirect('businessgroupwebsite-git-x-scbng.vercel.app', '/', 'production')).toBeNull();
    expect(legacyHostRedirect('www.bayareareferralpartners.com', '/', 'production')).toBeNull();
    expect(legacyHostRedirect('localhost:3000', '/', undefined)).toBeNull();
    expect(legacyHostRedirect(null, '/', 'production')).toBeNull();
  });
});

describe('structured data', () => {
  it('describes the group as one organization with its website and members', () => {
    const g = organizationGraph([{ business_name: 'Example Insurance', website: 'https://example.com', slug: 'flaig-insurance' }]) as {
      '@graph': Record<string, unknown>[];
    };
    const org = g['@graph'][0] ?? {};
    const site = g['@graph'][1] ?? {};
    expect(org['@type']).toBe('Organization');
    expect(org['@id']).toBe(`${CANONICAL_ORIGIN}/#organization`);
    expect(org.foundingDate).toBe('2016');
    expect(org.member).toEqual([
      { '@type': 'Organization', name: 'Example Insurance', url: 'https://example.com', subjectOf: `${CANONICAL_ORIGIN}/members/flaig-insurance` },
    ]);
    expect(org).not.toHaveProperty('sameAs'); // empty until the group's profiles exist
    expect(site.publisher).toEqual({ '@id': org['@id'] });
  });

  it('never puts a Zoom link in a meeting, and links group meetings to the series and the invite form', () => {
    const e = eventJsonLd({
      name: 'Meeting',
      slug: 'group-meeting-2027-01-04',
      startsAt: '2027-01-04T16:15:00Z',
      endsAt: '2027-01-04T17:45:00Z',
      online: true,
      group: true,
      regular: true,
      speakers: [{ name: 'Dana Example', business: 'Example Insurance' }],
    });
    expect(JSON.stringify(e)).not.toMatch(/zoom\.us/i);
    expect(e.location).toEqual({ '@type': 'VirtualLocation', url: `${CANONICAL_ORIGIN}/visit` });
    expect(e.superEvent).toEqual({ '@id': meetingSeriesJsonLd()['@id'] });
    expect(e.isAccessibleForFree).toBe(true);
    expect((e.offers as { price: number }).price).toBe(0);
    expect(e.eventStatus).toBe('https://schema.org/EventScheduled');
    expect(e.performer).toHaveLength(1);
  });

  it('marks a cancelled meeting as cancelled', () => {
    const e = eventJsonLd({
      name: 'M',
      slug: 's',
      startsAt: '2027-01-18T16:15:00Z',
      endsAt: '2027-01-18T17:45:00Z',
      online: true,
      group: true,
      cancelled: true,
    });
    expect(e.eventStatus).toBe('https://schema.org/EventCancelled');
  });

  it('links a member profile to the person, their business and the group', () => {
    const p = memberProfileJsonLd(profile) as { mainEntity: Record<string, unknown> };
    expect(p.mainEntity['@type']).toBe('Person');
    expect(p.mainEntity.memberOf).toMatchObject({ '@id': `${CANONICAL_ORIGIN}/#organization` });
    expect(p.mainEntity.worksFor).toMatchObject({ '@type': 'LocalBusiness', name: 'Example Insurance', description: 'Home, Auto' });
  });

  it('numbers breadcrumbs from Home', () => {
    const b = breadcrumbJsonLd([{ name: 'Members', path: '/members' }]) as { itemListElement: { position: number; item: string }[] };
    expect(b.itemListElement.map((i) => [i.position, i.item])).toEqual([
      [1, `${CANONICAL_ORIGIN}/`],
      [2, `${CANONICAL_ORIGIN}/members`],
    ]);
  });

  it('names the management team on the About page', () => {
    const a = aboutPageJsonLd([{ name: 'Dana Example', role: 'Team Leader', business: 'Example Insurance' }]);
    expect(a.mentions).toEqual([
      { '@type': 'Person', name: 'Dana Example', jobTitle: 'Team Leader', worksFor: { '@type': 'Organization', name: 'Example Insurance' } },
    ]);
  });
});

describe('memberDescription', () => {
  it("uses the member's own first sentence and stays short enough for search results", () => {
    const d = memberDescription(profile);
    expect(d).toBe('Dana Example, Example Insurance: Insurance in San Carlos. Dana helps families and small businesses choose the right insurance.');
    expect(d.length).toBeLessThanOrEqual(158);
  });
  it('cuts long text at a word and falls back when there is no text', () => {
    expect(memberDescription({ ...profile, about: `${'word '.repeat(80)}.` }).length).toBeLessThanOrEqual(158);
    expect(memberDescription({ ...profile, about: null, services: null })).toContain('A member of Bay Area Referral Partners.');
  });
});

describe('robots rules', () => {
  it('names each crawler once and keeps private pages out without blocking public ones', () => {
    expect(new Set(NAMED_CRAWLERS).size).toBe(NAMED_CRAWLERS.length);
    for (const p of ['/admin', '/dashboard', '/login', '/tools']) expect(PRIVATE_PATHS).toContain(p);
    const publicPages = [...Object.keys(PAGE_UPDATED), '/members/example', '/events/group-meeting-2027-01-04', '/llms.txt', '/llms-full.txt'];
    for (const page of publicPages) expect(PRIVATE_PATHS.some((p) => page === p || page.startsWith(`${p}/`) || (p !== '/' && page.startsWith(p)))).toBe(false);
  });
});

describe('llms.txt files', () => {
  it('lists the key pages and the core facts', () => {
    const t = llmsTxt(data);
    expect(t.startsWith('# Bay Area Referral Partners\n\n> ')).toBe(true);
    expect(t).toContain(`${CANONICAL_ORIGIN}/visit`);
    expect(t).toContain(`${CANONICAL_ORIGIN}/llms-full.txt`);
    expect(t).toContain('no membership fees');
    expect(t).toContain('28 member businesses');
  });
  it('gives results, meetings and members from live data, in Pacific time', () => {
    const t = llmsFullTxt(data);
    expect(t).toContain('Closed business between members: $344,113');
    expect(t).toContain('Referrals passed: 29');
    expect(t).toContain('Meeting time: 8:15 AM to 9:45 AM Pacific');
    expect(t).toContain('Monday, January 4, 2027');
    expect(t).toContain(`[Example Insurance](${CANONICAL_ORIGIN}/members/flaig-insurance): Dana Example (Insurance, San Carlos)`);
    expect(t).toContain(facts.attendance);
    expect(t).not.toMatch(/zoom\.us/i);
  });
  it('leaves out sections it has no data for', () => {
    const t = llmsFullTxt({ ...data, year: null, nextMeetings: [], members: [], memberCount: null });
    expect(t).not.toContain('## Results');
    expect(t).not.toContain('## Upcoming meetings');
    expect(t).not.toContain('## Member businesses');
  });
});

describe('IndexNow', () => {
  it('publishes the key file the search engines check', () => {
    const file = path.join(process.cwd(), 'public', `${INDEXNOW_KEY}.txt`);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8').trim()).toBe(INDEXNOW_KEY);
  });
  it('maps changed data to the public pages that show it', () => {
    expect(indexNowUrlsFor(['meetings'])).toEqual([
      `${CANONICAL_ORIGIN}/`,
      `${CANONICAL_ORIGIN}/group-meetings`,
      `${CANONICAL_ORIGIN}/events`,
      `${CANONICAL_ORIGIN}/llms-full.txt`,
    ]);
    expect(indexNowUrlsFor(['directory', 'meetings'])).toHaveLength(5);
    expect(indexNowUrlsFor([])).toEqual([]);
  });
});
