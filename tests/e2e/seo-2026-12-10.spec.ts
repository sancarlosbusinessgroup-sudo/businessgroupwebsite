import { expect, test } from '@playwright/test';

// Search plan, 2026-12-10: the files and structured data for search engines and AI tools. Nothing here is visible.
const publicPages = ['/', '/about', '/members', '/members/harbor-lane-realty', '/visit', '/group-meetings', '/events', '/gallery', '/bylaws'];
const CANONICAL = 'https://www.bayareareferralpartners.com';

test.describe('search and AI files', () => {
  test('every public page has a canonical address and valid structured data without Zoom links', async ({ page }) => {
    for (const path of publicPages) {
      await page.goto(path);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      // Next writes the home page's canonical as the bare origin (no trailing slash).
      if (path === '/') expect(canonical, path).toMatch(/^https?:\/\/[^/]+\/?$/);
      else expect(canonical, path).toMatch(new RegExp(`^https?://[^/]+${path}$`));
      const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      expect(blocks.length, path).toBeGreaterThan(0);
      for (const text of blocks) {
        const data = JSON.parse(text) as Record<string, unknown>;
        expect(data['@context'], path).toBe('https://schema.org');
        expect(text, path).not.toMatch(/zoom\.us/i);
      }
    }
  });

  test('Home names the group, its website and its member businesses', async ({ page }) => {
    await page.goto('/');
    const graph = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? '{}') as {
      '@graph': { '@type': string; member?: unknown[] }[];
    };
    const org = graph['@graph'].find((n) => n['@type'] === 'Organization');
    expect(org?.member?.length ?? 0).toBeGreaterThan(0);
    expect(graph['@graph'].some((n) => n['@type'] === 'WebSite')).toBe(true);
  });

  test('a member profile has its own search description and person data', async ({ page }) => {
    await page.goto('/members/harbor-lane-realty');
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description).toContain('Avery Lindqvist');
    const types = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => (JSON.parse(t) as { '@type': string })['@type']);
    expect(types).toEqual(expect.arrayContaining(['ProfilePage', 'BreadcrumbList']));
  });

  test('llms.txt and llms-full.txt serve the facts as Markdown', async ({ request }) => {
    const short = await request.get('/llms.txt');
    expect(short.status()).toBe(200);
    expect(short.headers()['content-type']).toContain('text/markdown');
    const s = await short.text();
    expect(s).toMatch(/^# Bay Area Referral Partners/);
    expect(s).toContain(`${CANONICAL}/visit`);
    const full = await (await request.get('/llms-full.txt')).text();
    expect(full).toContain('## At a glance');
    expect(full).toContain('no membership fees');
    expect(full).toContain('## Member businesses');
    expect(full).not.toMatch(/zoom\.us|@/i);
  });

  test('robots.txt names the AI crawlers, keeps member pages out and points to the sitemap', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    for (const bot of ['OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot', 'Bingbot']) expect(robots).toContain(`User-Agent: ${bot}`);
    expect(robots).toContain('Disallow: /admin');
    expect(robots).not.toMatch(/Disallow: \/members\b|Disallow: \/visit\b|Disallow: \/llms/);
    expect(robots).toContain(`Sitemap: ${CANONICAL}/sitemap.xml`);
  });

  test('the sitemap gives the public pages with dates', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    expect(xml).toContain(`<loc>${CANONICAL}/visit</loc>`);
    expect(xml).toContain('<lastmod>2026-');
    expect(xml).not.toContain('/admin');
  });
});
