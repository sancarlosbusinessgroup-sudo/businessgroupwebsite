import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner 2026-12-05: a video tutorial channel for admins and the Management Team, like the members' Video Guides:
// Admin → Admin Video Guides, one full video plus a clip per admin tab. The Gallery chapter is for Super Admins only.

async function setOwner(on: boolean) {
  const key = await serviceKey();
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${STACK}/rest/v1/profiles?first_name=eq.Ada&last_name=eq.Admin`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ is_owner: on }),
  });
  if (!res.ok) throw new Error(await res.text());
}

test.describe.configure({ mode: 'serial' });

test.describe('admin video guides (2026-12-05)', () => {
  test('Super Admins see the full tour and all 19 chapters, every file playable', async ({ page, request }) => {
    await login(page, users.admin, undefined, '/admin');
    await page.getByRole('banner').getByRole('button', { name: 'Admin', exact: true }).click();
    await page.locator('#admin-menu').getByRole('link', { name: 'Admin Video Guides' }).click();
    await expect(page).toHaveURL(/\/admin\/video-guides$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Admin Video Guides' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The full tour' })).toBeVisible();
    const chapters = page.locator('section[aria-labelledby="admin-chapters-h"] ol > li');
    // 19 since the 2026-12-08 re-recording (new Changelog chapter, Super Admins only like Gallery).
    await expect(chapters).toHaveCount(19);
    await expect(chapters.first().getByRole('heading')).toHaveText('1. Getting to the Admin area');
    await expect(chapters.filter({ hasText: 'Gallery' })).toHaveCount(1);
    await expect(chapters.filter({ hasText: 'Changelog' })).toHaveCount(1);

    const sources = await page.locator('video source').evaluateAll((els) => els.map((e) => (e as HTMLSourceElement).getAttribute('src')));
    const posters = await page.locator('video').evaluateAll((els) => els.map((e) => (e as HTMLVideoElement).getAttribute('poster')));
    expect(sources).toHaveLength(20);
    for (const url of [...sources, ...posters]) {
      expect(url).toMatch(/^\/videos\/admins-guide\//);
      const res = await request.head(url!);
      expect(res.status(), url!).toBe(200);
    }
    await expectAccessible(page);
  });

  test('other admins don’t get the Gallery or Changelog chapters', async ({ page }) => {
    await setOwner(false);
    try {
      await login(page, users.admin, undefined, '/admin/video-guides');
      const chapters = page.locator('section[aria-labelledby="admin-chapters-h"] ol > li');
      await expect(chapters).toHaveCount(17);
      await expect(chapters.filter({ hasText: 'Gallery' })).toHaveCount(0);
      await expect(chapters.filter({ hasText: 'Changelog' })).toHaveCount(0);
    } finally {
      await setOwner(true);
    }
  });

  test('admins find it from the members’ Video Guides; members can’t open it @responsive', async ({ page }) => {
    await login(page, users.admin, undefined, '/video-guides');
    await expect(page.getByRole('link', { name: 'Admin → Admin Video Guides' })).toHaveAttribute('href', '/admin/video-guides');
    await page.context().clearCookies();
    await login(page, users.member, undefined, '/video-guides');
    await expect(page.getByRole('link', { name: 'Admin → Admin Video Guides' })).toHaveCount(0);
    await page.goto('/admin/video-guides');
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
