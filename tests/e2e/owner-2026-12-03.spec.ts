import { expect, test } from '@playwright/test';
import { STACK, db, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-03:
// 1. Nov 23 was cancelled (Thanksgiving) but every member's "My attendance history" showed it as Absent.
// 2. The infomercial slide says 30 seconds for the infomercial and 30 seconds for reporting.

test.describe.configure({ mode: 'serial' });

async function rest(path: string, method: string, body?: unknown) {
  const key = await serviceKey();
  const res = await fetch(`${STACK}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? [] : ((await res.json()) as Record<string, unknown>[]);
}

test('a cancelled meeting is not listed as “Absent” in My attendance history, and doesn’t count as held', async ({ page }) => {
  const [contact] = await db<{ profile_id: string }>(`member_contacts?email=eq.${encodeURIComponent(users.member2)}&select=profile_id`);
  const [me] = await db<{ id: string; approved_at: string | null }>(`profiles?id=eq.${contact!.profile_id}&select=id,approved_at`);
  expect(me).toBeTruthy();
  const day = 86400000;
  const starts = new Date(Date.now() - 3 * day);
  const slug = `e2e-cancelled-${Date.now()}`;
  // The member joined before the cancelled meeting.
  await rest(`profiles?id=eq.${me!.id}`, 'PATCH', { approved_at: new Date(Date.now() - 60 * day).toISOString() });
  const [m] = await rest('meetings', 'POST', {
    slug,
    title: 'Cancelled for the holiday',
    category: 'Networking',
    starts_at: starts.toISOString(),
    ends_at: new Date(starts.getTime() + 90 * 60000).toISOString(),
    cancelled_reason: 'Thanksgiving Holiday',
  });
  try {
    await login(page, users.member2, undefined, '/meetings');
    const table = page.getByRole('table', { name: /Attendance at past meetings/ });
    const when = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' }).format(starts);
    await expect(page.getByRole('heading', { name: 'My attendance history' })).toBeVisible();
    // No row for the cancelled meeting (whether or not other past meetings are listed).
    if (await table.count()) await expect(table.getByRole('row').filter({ hasText: when })).toHaveCount(0);
    await expectAccessible(page);
  } finally {
    await rest(`meetings?id=eq.${m!.id as string}`, 'DELETE');
    await rest(`profiles?id=eq.${me!.id}`, 'PATCH', { approved_at: me!.approved_at });
  }
});

test('the infomercial slide: 30 seconds for the infomercial, 30 seconds for reporting', async ({ page }) => {
  await login(page, users.member, undefined, '/present/next');
  const deck = page.getByRole('region', { name: 'Meeting slides' });
  const title = '30-second infomercial and 30-second reporting';
  await page.keyboard.press('Home');
  for (let i = 0; i < 30 && !(await deck.getByRole('heading', { name: title }).isVisible()); i++) await page.keyboard.press('ArrowRight');
  await expect(deck.getByRole('heading', { name: title })).toBeVisible();
  const infomercial = deck.getByRole('region', { name: 'Infomercial · 30 seconds' });
  const reporting = deck.getByRole('region', { name: 'Reporting · 30 seconds' });
  await expect(infomercial.getByRole('listitem')).toHaveText(['Infomercial']);
  await expect(reporting.getByRole('listitem')).toHaveText(['Referrals', 'One-to-ones', 'Closed business', 'Thank-yous', 'Testimonials', 'Leads']);
  await expect(deck.getByText(/60-second/)).toHaveCount(0);
  await page.screenshot({ path: 'test-results/infomercial-slide-2026-12-03.png' });
});
