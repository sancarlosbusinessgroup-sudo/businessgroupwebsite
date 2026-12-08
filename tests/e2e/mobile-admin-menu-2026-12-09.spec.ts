import { expect, test } from '@playwright/test';
import { login, users } from './support';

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
  await page.locator('header').getByRole('button', { name: 'Admin', exact: true }).click();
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
  await page.locator('header').getByRole('button', { name: 'Admin', exact: true }).click();
  await expect(page.locator('#site-nav')).toBeVisible();
  await expect(page.locator('#admin-menu').getByRole('link', { name: 'Overview', exact: true })).toBeVisible();
});
