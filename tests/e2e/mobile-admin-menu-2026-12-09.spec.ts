import { expect, test } from '@playwright/test';
import { expectAccessible, login, users } from './support';

// Owner 2026-12-09: on phones, tapping a link in the Admin dropdown opened the page but left the whole phone menu
// open over it, so the page couldn't be scrolled until the menu was closed. Main menu links already closed it.
// Now any link in the phone menu (Admin dropdown, name, My profile) closes it, like the main menu links.

test.use({ viewport: { width: 375, height: 800 } });

test('phones: a link in the Admin dropdown closes the menu so the page can be read', async ({ page }) => {
  await login(page, users.admin, undefined, '/dashboard');
  // The button reads "Close" while the menu is open.
  const menuButton = page.locator('button[aria-controls="site-nav"]');
  const siteNav = page.locator('#site-nav');

  await menuButton.click();
  await expect(siteNav).toBeVisible();
  await page.locator('header').getByRole('button', { name: 'Admin Menu', exact: true }).click();
  await page.locator('#admin-menu').getByRole('link', { name: 'Overview', exact: true }).click();

  await expect(page).toHaveURL(/\/admin$/);
  await expect(siteNav).toBeHidden();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();

  // Opening the menu again shows the Admin list closed, and the other account links close the menu too.
  await menuButton.click();
  await expect(page.locator('#admin-menu')).toBeHidden();
  await siteNav.getByRole('link', { name: 'My profile' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(siteNav).toBeHidden();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
});

test('phones: opening the Admin dropdown (a button, not a link) keeps the menu open', async ({ page }) => {
  await login(page, users.admin, undefined, '/dashboard');
  await page.getByRole('button', { name: 'Menu' }).click();
  // Owner 2026-12-09: on phones the button reads "Admin Menu" and says it opens a list ("Tap to see all … admin pages").
  const admin = page.locator('header').getByRole('button', { name: 'Admin Menu', exact: true });
  await expect(admin).toContainText(/Tap to see all \d+ admin pages/);
  await admin.click();
  await expect(admin).toContainText('Tap to close');
  await expectAccessible(page);
  await expect(page.locator('#site-nav')).toBeVisible();
  await expect(page.locator('#admin-menu').getByRole('link', { name: 'Overview', exact: true })).toBeVisible();
});

test('computers: the header tab still reads just "Admin"', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page, users.admin, undefined, '/dashboard');
  const header = page.locator('header');
  await expect(header.getByRole('button', { name: 'Admin', exact: true })).toBeVisible();
  await expect(header.getByText('Tap to see all', { exact: false })).toBeHidden();
});

// Owner 2026-12-09: the big row of admin tabs at the top of the admin pages repeats the Admin Menu, so it is hidden on
// phones and kept on computers.
test('phones: admin pages have no tab row; the Admin Menu still lists the pages', async ({ page }) => {
  await login(page, users.admin, undefined, '/admin');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('main').getByRole('navigation', { name: 'Admin sections' })).toBeHidden();
  await page.locator('button[aria-controls="site-nav"]').click();
  await page.locator('header').getByRole('button', { name: 'Admin Menu', exact: true }).click();
  await expect(page.locator('#admin-menu').getByRole('link', { name: 'Meetings', exact: true })).toBeVisible();
});

test('computers: admin pages still show the tab row', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page, users.admin, undefined, '/admin');
  const tabs = page.getByRole('navigation', { name: 'Admin sections' });
  await expect(tabs).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute('aria-current', 'page');
});
