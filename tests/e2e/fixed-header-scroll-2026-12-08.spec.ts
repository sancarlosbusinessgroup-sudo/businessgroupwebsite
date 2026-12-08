import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-08: "find a better way to display [the wide guest table] … floating left and right buttons in desktop
// ala carousel, and a fixed floating swipe icon in mobile … the navigation menu on top … make it fixed. And in desktop,
// when you scroll down, decrease the height of the fixed menu while still maintaining the menus visible."

async function addGuest(name: string) {
  const key = await serviceKey();
  const stamp = Date.now();
  const res = await fetch(`${STACK}/rest/v1/guest_requests`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ first_name: name, last_name: `Scroll${stamp}`, email: `scroll.${stamp}@example.org` }),
  });
  expect(res.ok).toBeTruthy();
}

test('desktop: the header stays on top and gets shorter when scrolled, menus still visible', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await addGuest('Hank');
  await login(page, users.admin, undefined, '/admin/guests');
  // Wait for the page to finish arriving (Next.js scrolls to the top when it does).
  await expect(page.getByRole('region', { name: 'Guest invite requests table' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const header = page.locator('header.site-header');
  const full = (await header.boundingBox())!.height;
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(header).toHaveAttribute('data-compact', '');
  await expect.poll(async () => (await header.boundingBox())!.height).toBeLessThan(full - 20);
  expect((await header.boundingBox())!.y).toBe(0);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'My profile' })).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(header).not.toHaveAttribute('data-compact', '');
});

test('desktop: the guest table scrolls with big ◀ ▶ buttons and keeps the guest column in place', async ({ page }) => {
  await addGuest('Wendy');
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page, users.admin, undefined, '/admin/guests');
  const region = page.getByRole('region', { name: 'Guest invite requests table' });
  await region.scrollIntoViewIfNeeded();
  const right = page.getByRole('button', { name: 'Scroll right' }).first();
  await expect(right).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scroll left' })).toHaveCount(0);
  // The buttons stay within the table box.
  const r = (await region.boundingBox())!;
  const b = (await right.boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(r.y);
  expect(b.y + b.height).toBeLessThanOrEqual(r.y + r.height + 1);
  const guestCol = region.locator('th[data-sticky-col]');
  const before = (await guestCol.boundingBox())!.x;
  await right.click();
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  await expect(page.getByRole('button', { name: 'Scroll left' }).first()).toBeVisible();
  expect((await guestCol.boundingBox())!.x).toBeCloseTo(before, 0);
  await expectAccessible(page);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

  test('the header stays on top and wide tables show a swipe hint until swiped @responsive', async ({ page }) => {
    await addGuest('Penny');
    await login(page, users.admin, undefined, '/admin/guests');
    const region = page.getByRole('region', { name: 'Guest invite requests table' });
    await region.scrollIntoViewIfNeeded();
    await expect(page.locator('header.site-header')).toBeInViewport();
    expect((await page.locator('header.site-header').boundingBox())!.y).toBe(0);
    const hint = page.getByText('Swipe to see more').first();
    await expect(hint).toBeVisible();
    await region.evaluate((el) => el.scrollBy({ left: 200 }));
    await expect(hint).toBeHidden();
    // No sideways scroll for the page itself.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});
