import { expect, test } from '@playwright/test';
import { PASSWORD, expectAccessible, login, users } from './support';

// Owner 2026-12-09: "Links to single chapters". Each chapter (and the full tour) on both Video Guides pages has a
// "Copy link" that copies /…/video-guides?chapter=<slug>; opening it scrolls to that chapter and outlines it, also after
// the log-in page.

test.describe('video guide chapter links (2026-12-09)', () => {
  test('Copy link copies the chapter address; opening it goes to the chapter @responsive', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await login(page, users.admin, undefined, '/admin/video-guides');
    const guests = page.locator('li#guests');
    await expect(guests.getByRole('heading')).toHaveText('10. Guest Invites & Applications');
    await guests.getByRole('button', { name: 'Copy link to “Guest Invites & Applications”' }).click();
    await expect(guests.getByRole('button', { name: /Copy link to/ })).toHaveText('✓ Link copied');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(`${new URL(baseURL!).origin}/admin/video-guides?chapter=guests`);

    // Every chapter and the full tour has one.
    const shown = await page.locator('section[aria-labelledby="admin-chapters-h"] ol > li').count();
    await expect(page.getByRole('button', { name: /^Copy link to/ })).toHaveCount(shown + 1);
    await expectAccessible(page);

    await page.goto('/admin/video-guides?chapter=guests');
    await expect(guests).toHaveAttribute('data-linked', '');
    await expect(guests).toBeInViewport();
    await expect(page.locator('[data-linked]')).toHaveCount(1);
  });

  test('a chapter link survives the log-in page; unknown chapters are ignored', async ({ page }) => {
    await page.goto('/admin/video-guides?chapter=members');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fvideo-guides%3Fchapter%3Dmembers/);
    await page.getByLabel('Email').first().fill(users.admin);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/admin\/video-guides\?chapter=members$/);
    await expect(page.locator('li#members')).toHaveAttribute('data-linked', '');
    await expect(page.locator('li#members')).toBeInViewport();

    await page.goto('/admin/video-guides?chapter=nope');
    await expect(page.getByRole('heading', { level: 1, name: 'Admin Video Guides' })).toBeVisible();
    await expect(page.locator('[data-linked]')).toHaveCount(0);
  });

  test('members’ Video Guides have chapter links too', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await login(page, users.member, undefined, '/video-guides?chapter=meetings');
    await expect(page).toHaveURL(/\/video-guides\?chapter=meetings$/);
    const meetings = page.locator('li#meetings');
    await expect(meetings).toHaveAttribute('data-linked', '');
    await expect(meetings).toBeInViewport();
    await page
      .locator('#full-tour')
      .getByRole('button', { name: /^Copy link to/ })
      .click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(baseURL!).origin}/video-guides?chapter=full-tour`);
  });
});
