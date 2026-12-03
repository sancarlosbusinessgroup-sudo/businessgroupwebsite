import { expect, test } from '@playwright/test';
import { STACK, db, login, serviceKey, users } from './support';

// Closed business is confidential (owner, 2026-12-04): only the giver, the receiver and the Super Admins see a closed
// business entry. Other admins see open referral slips but no closed business, and no per-member closed figures.

test.describe.configure({ mode: 'serial' });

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
const idOf = async (email: string) =>
  (await db<{ profile_id: string }>(`member_contacts?select=profile_id&email=eq.${encodeURIComponent(email)}`))[0]!.profile_id;

test('a regular admin sees open slips but no closed business; a Super Admin sees both', async ({ page }) => {
  const [admin, member, member2] = await Promise.all([idOf(users.admin), idOf(users.member), idOf(users.member2)]);
  const tag = Date.now().toString(36);
  await rest('referrals', 'POST', {
    from_id: member,
    to_id: member2,
    contact_name: `Confidential client ${tag}`,
    status: 'closed_deal',
    amount: 7777,
    closed_at: new Date().toISOString(),
  });
  await rest('referrals', 'POST', { from_id: member, to_id: member2, contact_name: `Open lead ${tag}` });

  await rest(`profiles?id=eq.${admin}`, 'PATCH', { is_owner: false });
  try {
    await login(page, users.admin, undefined, '/admin/activity');
    await expect(page.getByText(`Open lead ${tag}`).first()).toBeVisible();
    await expect(page.getByText(`Confidential client ${tag}`)).toHaveCount(0);
    await expect(page.getByText('only the Super Admins see closed business entries here').first()).toBeVisible();

    await page.goto(`/admin/members/${member}`);
    await expect(page.getByText(`Open lead ${tag}`).first()).toBeVisible();
    await expect(page.getByText(`Confidential client ${tag}`)).toHaveCount(0);

    await page.goto('/admin/stats?closed=1');
    await expect(page.getByLabel('Show closed business (confidential)')).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: /Business given/ })).toHaveCount(0);
    const csv = await (await page.request.get('/admin/stats/export')).text();
    expect(csv.split('\n')[0]).not.toMatch(/Closed business|Business given/);

    await page.goto('/admin/champion');
    await expect(page.getByRole('columnheader', { name: 'Closed business' })).toHaveCount(0);
  } finally {
    await rest(`profiles?id=eq.${admin}`, 'PATCH', { is_owner: true });
  }

  // Super Admin (the test admin's normal setting).
  await page.context().clearCookies();
  await login(page, users.admin, undefined, '/admin/activity');
  await expect(page.getByText(`Confidential client ${tag}`).first()).toBeVisible();
  await expect(page.getByText('only the Super Admins see closed business entries here')).toHaveCount(0);
  await page.goto('/admin/stats?closed=1');
  await expect(page.getByLabel('Show closed business (confidential)')).toBeChecked();
  await expect(page.getByRole('columnheader', { name: /Business given/ })).toBeVisible();

  // The receiver still sees it.
  await page.context().clearCookies();
  await login(page, users.member2, undefined, '/closed-business');
  await expect(page.getByText(`Confidential client ${tag}`).first()).toBeVisible();
});
