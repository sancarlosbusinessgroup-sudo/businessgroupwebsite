import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-08: "Suggest a Website Change": a button leading to a pop-up, in the best place for it. It is in the
// Support menu (so it opens on any page) and on Contact Us. Saved for the website team's daily check; no email is sent.

async function rest(path: string) {
  const key = await serviceKey();
  const res = await fetch(`${STACK}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()) as Record<string, unknown>[];
}

test('a member sends a suggestion from Support → Suggest a Website Change on any page', async ({ page }) => {
  const text = `Please make the RSVP button bigger (${Date.now()})`;
  await login(page, users.member, undefined, '/meetings');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Support' }).click();
  await page.getByRole('button', { name: 'Suggest a Website Change' }).click();
  const dialog = page.getByRole('dialog', { name: 'Suggest a Website Change' });
  await expect(dialog).toBeVisible();
  // The page is filled in with the one the member is on.
  await expect(dialog.getByLabel('Which page or part of the website?')).toHaveValue('Meetings & attendance');
  await expectAccessible(page);

  // The suggestion is required.
  await dialog.getByRole('button', { name: 'Send suggestion' }).click();
  await expect(dialog.getByText('Your suggestion is required')).toBeVisible();

  await dialog.getByLabel('Something isn’t working').check();
  await dialog.getByLabel('What would you like changed?').fill(text);
  await dialog.getByRole('button', { name: 'Send suggestion' }).click();
  await expect(dialog.getByRole('status')).toContainText('sent to the website team');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();

  const [row] = await rest(`website_suggestions?suggestion=eq.${encodeURIComponent(text)}&select=kind,area,page_path,status,submitter_name`);
  expect(row).toMatchObject({ kind: 'problem', area: 'Meetings & attendance', page_path: '/meetings', status: 'new' });
  // No email for a suggestion.
  const emails = await rest(`email_log?created_at=gte.${new Date(Date.now() - 60_000).toISOString()}&kind=ilike.*suggest*`);
  expect(emails).toEqual([]);
});

test('Contact Us has a button that opens the same pop-up', async ({ page }) => {
  await login(page, users.member2, undefined, '/support');
  await page.getByRole('main').getByRole('button', { name: 'Suggest a Website Change' }).click();
  const dialog = page.getByRole('dialog', { name: 'Suggest a Website Change' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Which page or part of the website?')).toHaveValue('Support');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});
