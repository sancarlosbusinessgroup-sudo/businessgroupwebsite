import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-11 (after the Membership Committee walkthrough): a QR code to save a member's contact on their
// profile (members only), and who votes on new members set on Admin → Management (three voters at most).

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

test('member profile: a QR code to save the contact, for members only', async ({ page }) => {
  await page.goto('/members/harbor-lane-realty');
  await expect(page.getByRole('heading', { name: /^Save .+ contact$/ })).toHaveCount(0);
  await login(page, users.member, undefined, '/members/harbor-lane-realty');
  await expect(page.getByRole('heading', { name: 'Save Avery’s contact' })).toBeVisible();
  const qr = page.getByRole('img', { name: 'QR code: save Avery Lindqvist’s contact' });
  await expect(qr).toBeVisible();
  await expect(qr).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
  await expectAccessible(page);
});

test('Admin → Management: "Votes on new members", three voters at most', async ({ page }) => {
  const added = await rest('leadership', 'POST', [
    { name: 'Vote One', role: 'Test', sort_order: 91, profile_id: '00000000-0000-4000-8000-000000000002', guest_vote: 'voter' },
    { name: 'Vote Two', role: 'Test', sort_order: 92, profile_id: '00000000-0000-4000-8000-000000000004', guest_vote: 'voter' },
    { name: 'Vote Three', role: 'Test', sort_order: 93, profile_id: '00000000-0000-4000-8000-000000000005', guest_vote: 'voter' },
  ]);
  try {
    await login(page, users.admin, undefined, '/admin/leadership');
    const avery = page.getByRole('form', { name: 'Edit Avery Lindqvist' });
    await avery.getByLabel('Votes on new members').selectOption('voter');
    await avery.getByRole('button', { name: 'Save' }).click();
    await expect(avery.getByRole('alert')).toContainText('Only 3 people vote.');
    expect((await rest('leadership?profile_id=eq.00000000-0000-4000-8000-000000000001&select=guest_vote'))[0]?.guest_vote).toBeNull();
    await avery.getByLabel('Votes on new members').selectOption('sub');
    await avery.getByRole('button', { name: 'Save' }).click();
    await expect(avery.getByRole('status')).toHaveText('Saved');
    expect((await rest('leadership?profile_id=eq.00000000-0000-4000-8000-000000000001&select=guest_vote'))[0]?.guest_vote).toBe('sub');
  } finally {
    await rest('leadership?profile_id=eq.00000000-0000-4000-8000-000000000001', 'PATCH', { guest_vote: null });
    for (const a of added) await rest(`leadership?id=eq.${a.id}`, 'DELETE');
  }
});
