import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-09: in the Background Check pop-up (Admin → Guest Invites & Applications), admins attach screenshots
// and documents to each checklist item and under Findings, or add a link (for example to the team's Google Drive
// folder, which the pop-up links to). Files stay in private storage; only admins can open them.

async function rest(path: string, method = 'GET', body?: unknown) {
  const key = await serviceKey();
  const res = await fetch(`${STACK}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? [] : ((await res.json()) as Record<string, unknown>[]);
}

// A 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('Background Check: attach a screenshot to an item, a link for the whole check, View files, open and remove them; members cannot open them', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const [g] = await rest('guest_requests', 'POST', {
    first_name: 'Fiona',
    last_name: `Files${stamp}`,
    email: `files.${stamp}@example.org`,
    business_name: 'Files & Folders',
  });
  const name = `Fiona Files${stamp}`;
  // Inserted guests start at the beginning; move this one to the Background Check (application form back).
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { pipeline_stage: 'application_done', status: 'applied', accepted_at: new Date().toISOString() });
  try {
    await login(page, users.admin, undefined, '/admin/guests');
    const row = page.getByRole('row').filter({ hasText: name });
    await row.getByRole('button', { name: `Background Check for ${name}` }).click();
    const dialog = page.getByRole('dialog', { name: `Background Check: ${name}` });
    await expect(dialog.getByRole('link', { name: /Open the BARP Background Check folder in Google Drive/ })).toHaveAttribute(
      'href',
      /^https:\/\/drive\.google\.com\/drive\/folders\//,
    );
    await expectAccessible(page);

    // A screenshot on the Yelp item.
    await dialog.getByLabel('Attach a file to Yelp reviews').setInputFiles({ name: 'yelp page.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByRole('status').filter({ hasText: 'Added “yelp page.png” to Yelp reviews.' })).toBeVisible();
    const yelp = dialog.getByRole('list', { name: 'Files attached to Yelp reviews' });
    const shot = yelp.getByRole('link', { name: /yelp page\.png/ });
    await expect(shot).toBeVisible();
    await expect(yelp).toContainText('Ada Admin');
    const href = (await shot.getAttribute('href'))!;
    expect(href).toMatch(/^\/admin\/background-files\/[0-9a-f-]{36}$/);
    const opened = await page.request.get(href);
    expect(opened.status()).toBe(200);
    expect(Buffer.from(await opened.body()).equals(PNG)).toBe(true);
    const [stored] = await rest(`guest_background_files?guest_id=eq.${g?.id}&select=item,storage_path,content_type,size_bytes`);
    expect(stored).toMatchObject({ item: 'yelp', content_type: 'image/png', size_bytes: PNG.length });
    expect(String(stored?.storage_path)).toMatch(new RegExp(`^${g?.id}/[0-9a-f-]{36}\\.png$`));

    // A link for the whole check.
    await dialog.getByRole('button', { name: 'Add a link for the whole check' }).click();
    await dialog.getByLabel(/^Link/).fill('https://drive.google.com/file/d/abc123/view');
    await dialog.getByRole('button', { name: 'Add link for the whole check' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Added the link to Findings.' })).toBeVisible();
    await expect(dialog.getByRole('list', { name: 'Files attached to Findings' }).getByRole('link', { name: /Google Drive file/ })).toHaveAttribute(
      'href',
      'https://drive.google.com/file/d/abc123/view',
    );

    // The step shows the count; the guest's history records both.
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await expect(row.getByText('2 files attached')).toBeVisible();

    // View files under the applicant's name: only their files, grouped by item, the screenshot previewed.
    await row.getByRole('button', { name: `View files (2) for ${name}` }).click();
    const files = page.getByRole('dialog', { name: `Background Check files: ${name}` });
    const yelpGroup = files.getByRole('region', { name: 'Yelp reviews' });
    await expect(yelpGroup.getByRole('link', { name: /yelp page\.png/ })).toHaveAttribute('href', href);
    await expect.poll(() => yelpGroup.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
    await expect(files.getByRole('region', { name: 'Whole check (Findings)' }).getByRole('link', { name: /Google Drive file/ })).toBeVisible();
    await expect(files).toContainText('Nothing attached for: Website, LinkedIn');
    await expectAccessible(page);
    await files.getByRole('button', { name: 'Close' }).last().click();

    // A member cannot open the file.
    const ctx = await browser.newContext();
    const member = await ctx.newPage();
    await login(member, users.member);
    expect((await member.request.get(href, { maxRedirects: 0 })).status()).toBe(404);
    await ctx.close();

    // Removing asks once more, then the file is gone from storage too.
    await row.getByRole('button', { name: `Background Check for ${name}` }).click();
    await dialog.getByRole('button', { name: 'Remove yelp page.png' }).click();
    await dialog.getByRole('button', { name: 'Yes, remove yelp page.png' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Removed “yelp page.png”.' })).toBeVisible();
    await expect(dialog.getByRole('list', { name: 'Files attached to Yelp reviews' })).toHaveCount(0);
    expect((await page.request.get(href, { maxRedirects: 0 })).status()).toBe(404);
  } finally {
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});
