import { expect, test } from '@playwright/test';
import { STACK, db, expectAccessible, login, serviceKey, users } from './support';

// Past members (owner, 2026-12-04): a profile kept only so business they gave a member can be recorded.
// Listed for admins under Admin → Members → "Past members"; never in the members directory.

const EMAIL = 'e2e.pastmember@example.test'; // @example.test users are removed by global setup

async function addPastMemberWithSlip(): Promise<string> {
  const key = await serviceKey();
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  const existing = await db<{ id: string }>(`member_contacts?select=id:profile_id&email=eq.${encodeURIComponent(EMAIL)}`);
  if (existing[0]) return existing[0].id;
  const res = await fetch(`${STACK}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: EMAIL, email_confirm: true, user_metadata: { first_name: 'Lena', last_name: 'Formerly', business_name: 'Formerly Realty' } }),
  });
  if (!res.ok) throw new Error(await res.text());
  const { id } = (await res.json()) as { id: string };
  const upd = await fetch(`${STACK}/rest/v1/profiles?id=eq.${id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status: 'inactive', is_past_member: true, show_in_directory: false }),
  });
  if (!upd.ok) throw new Error(await upd.text());
  const [member] = await db<{ profile_id: string }>(`member_contacts?select=profile_id&email=eq.${encodeURIComponent(users.member)}`);
  const slip = await fetch(`${STACK}/rest/v1/referrals`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      from_id: id,
      to_id: member!.profile_id,
      contact_name: '12 Past Member Way',
      status: 'closed_deal',
      amount: 5000,
      closed_at: '2026-04-10T19:00:00Z',
      created_at: '2026-04-10T19:00:00Z',
    }),
  });
  if (!slip.ok) throw new Error(await slip.text());
  return id;
}

test.describe('past members', () => {
  test('admins find them under "Past members"; the directory leaves them out; the receiver sees their name', async ({ page }) => {
    await addPastMemberWithSlip();

    await login(page, users.admin, undefined, '/admin/members');
    const filters = page.getByRole('group', { name: 'Filter by status' });
    await filters.getByRole('link', { name: 'Past members' }).click();
    await expect(page).toHaveURL(/status=past/);
    const row = page.getByRole('row', { name: /Lena Formerly/ });
    await expect(row).toBeVisible();
    await expect(row.getByText('Past member')).toBeVisible();
    await expectAccessible(page);
    // Not under Inactive, which is for members who may come back.
    await filters.getByRole('link', { name: 'Inactive' }).click();
    await expect(page.getByRole('row', { name: /Lena Formerly/ })).toHaveCount(0);
    // Their admin page says what a past member is.
    await page.goto('/admin/members?status=past');
    await page.getByRole('link', { name: 'Edit Lena Formerly' }).click();
    await expect(page.getByText(/Past member: kept so business they gave members can be recorded/)).toBeVisible();

    // The members directory, for visitors and for members.
    await page.goto('/members');
    await expect(page.getByText('Lena Formerly')).toHaveCount(0);
    await page.context().clearCookies();
    await page.goto('/members');
    await expect(page.getByText('Lena Formerly')).toHaveCount(0);

    // The member who received the business sees who gave it.
    await login(page, users.member, undefined, '/closed-business');
    await expect(page.getByText('12 Past Member Way').first()).toBeVisible();
    await expect(page.getByText(/Lena Formerly/).first()).toBeVisible();
  });
});
