import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner 2026-12-08: a Changelog page in the Admin dropdown listing every change to the website with its date,
// visible only to Super Admins.

async function setSuperAdmin(on: boolean) {
  const key = await serviceKey();
  const res = await fetch(`${STACK}/rest/v1/profiles?first_name=eq.Ada&last_name=eq.Admin`, {
    method: 'PATCH',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_owner: on }),
  });
  if (!res.ok) throw new Error(`is_owner: ${res.status}`);
}

test.describe.configure({ mode: 'serial' });

test('a Super Admin opens Changelog from the Admin dropdown, sees every change by date and can filter', async ({ page }) => {
  await login(page, users.admin, undefined, '/admin');
  await page.locator('header').getByRole('button', { name: 'Admin', exact: true }).click();
  await page.locator('#admin-menu').getByRole('link', { name: 'Changelog' }).click();
  await expect(page).toHaveURL(/\/admin\/changelog$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Changelog' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Changelog' })).toHaveAttribute('aria-current', 'page');

  // Grouped by month and day, newest first, back to the first build.
  await expect(page.getByRole('heading', { level: 2, name: 'December 2026' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'October 2026' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Thursday, Oct 15, 2026' })).toBeVisible();
  await expect(page.getByText('Website built and launched')).toBeVisible();
  await expect(page.getByText('Changelog page for Super Admins')).toBeVisible();
  const months = await page.getByRole('heading', { level: 2 }).allTextContents();
  expect(months.filter((m) => /\d{4}$/.test(m))).toEqual(['December 2026', 'November 2026', 'October 2026']);
  await expectAccessible(page);

  // Search and label filter.
  await page.getByLabel('Search changes').fill('PowerPoint');
  await expect(page.getByText('PowerPoint files as presentation materials')).toBeVisible();
  await expect(page.getByText('Website built and launched')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: /of \d+ changes/ })).toBeVisible();
  await page.getByLabel('Search changes').fill('');
  await page.getByLabel('Show', { exact: true }).selectOption('data');
  await expect(page.getByText('2027 speaker schedule loaded')).toBeVisible();
  await expect(page.getByText('Website built and launched')).toHaveCount(0);
  await page.getByLabel('Search changes').fill('zzzz no such change');
  await expect(page.getByText('No changes match.')).toBeVisible();
});

test('other admins and members do not see Changelog and are sent away from it', async ({ page }) => {
  await setSuperAdmin(false);
  try {
    await login(page, users.admin, undefined, '/admin');
    await expect(page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Changelog' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Admin tabs' }).getByRole('heading', { name: 'Changelog' })).toHaveCount(0);
    await page.locator('header').getByRole('button', { name: 'Admin', exact: true }).click();
    await expect(page.locator('#admin-menu').getByRole('link', { name: 'Changelog' })).toHaveCount(0);
    await page.goto('/admin/changelog');
    await expect(page).toHaveURL(/\/admin$/);
  } finally {
    await setSuperAdmin(true);
  }
});

test('a member cannot open the Changelog', async ({ page }) => {
  await login(page, users.member, undefined, '/dashboard');
  await page.goto('/admin/changelog');
  await expect(page).not.toHaveURL(/\/admin\/changelog/);
  await expect(page.getByText('Website built and launched')).toHaveCount(0);
});
