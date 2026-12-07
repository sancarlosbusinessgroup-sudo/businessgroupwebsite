import { expect, test } from '@playwright/test';
import { STACK, db, expectAccessible, login, serviceKey, users } from './support';

// Owner 2026-12-07: on the 2027 schedule Speaker 1 sometimes gives a 10-minute business presentation instead of the
// 5-minute educator talk. Admins set it per meeting (Admin → Meetings → a meeting → "Length of this slot"); the Meetings
// page, My Presentations, the meeting page and the slides then call it a 10-minute (business) presentation.

async function rest(path: string, method = 'GET', body?: unknown) {
  const key = await serviceKey();
  const res = await fetch(`${STACK}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : []) as Record<string, unknown>[];
}

test('admin makes the first slot a 10-minute business presentation; members, the meeting page and the slides follow', async ({ page }) => {
  const [me] = await db<{ profile_id: string }>(`member_contacts?email=eq.${users.member}&select=profile_id`);
  const stamp = Date.now();
  const startsAt = new Date(stamp + 11 * 86400000);
  startsAt.setUTCHours(16, 15, 0, 0);
  const [m] = await rest('meetings', 'POST', {
    slug: `ten-minute-first-${stamp}`,
    title: 'Ten minute first slot test meeting',
    category: 'Networking',
    starts_at: startsAt.toISOString(),
    ends_at: new Date(startsAt.getTime() + 90 * 60000).toISOString(),
  });
  await rest('meeting_speakers', 'POST', { meeting_id: m?.id, slot: 'education', profile_id: me?.profile_id, display_name: 'Morgan Member' });
  try {
    // Admin switches the slot length.
    await login(page, users.admin, undefined, `/admin/meetings/${m?.id}`);
    await expect(page.getByRole('heading', { level: 2, name: '5-Minute Member Education' })).toBeVisible();
    await page.getByLabel('Length of this slot').selectOption('10');
    await page.getByRole('button', { name: 'Save length' }).click();
    await expect(page.getByRole('heading', { level: 2, name: '10-Minute Business Presentation' })).toBeVisible();
    await expect(page.getByLabel('Length of this slot')).toHaveValue('10');
    await expect(page.getByRole('group', { name: 'Materials for the 10-minute presentation' }).first()).toBeVisible();
    await expectAccessible(page);
    const [row] = await db<{ education_minutes: number }>(`meetings?id=eq.${m?.id}&select=education_minutes`);
    expect(row?.education_minutes).toBe(10);

    // Admin → Meetings list.
    await page.goto('/admin/meetings');
    await expect(page.getByText('10-min business: Morgan Member').first()).toBeVisible();

    // The presenter's Meetings page and My Presentations.
    await page.context().clearCookies();
    await login(page, users.member, undefined, '/meetings');
    const item = page.getByRole('listitem').filter({ hasText: 'Ten minute first slot test meeting' }).first();
    await expect(item.getByText('10-minute: Morgan Member')).toBeVisible();
    await expect(item.getByRole('form', { name: /^Topic of my 10-minute presentation/ })).toBeVisible();
    await expect(item.getByRole('button', { name: 'Release my 10-minute slot' })).toBeVisible();
    await page.goto('/profile?tab=presentations');
    await expect(
      page.getByRole('listitem', { name: /^10-Minute Business Presentation on / }).filter({ hasText: 'Ten minute first slot test meeting' }),
    ).toBeVisible();

    // The public meeting page.
    await page.goto(`/events/ten-minute-first-${stamp}`);
    await expect(page.getByText('10-Minute Business Presentation', { exact: true })).toBeVisible();

    // The slides (admins only).
    await page.context().clearCookies();
    await login(page, users.admin, undefined, `/present/ten-minute-first-${stamp}`);
    const deck = page.getByRole('region', { name: 'Meeting slides' });
    const total = Number((await deck.getByText(/^Slide 1 of \d+$/).textContent())?.match(/of (\d+)/)?.[1]);
    const labels: string[] = [];
    let sawTitle = false;
    for (let i = 0; i < total; i++) {
      const g = deck.getByRole('group').filter({ visible: true });
      const label = ((await g.getAttribute('aria-label')) ?? '').replace(/ \(slide.*$/, '');
      labels.push(label);
      if (label === '10-minute business presentation') {
        await expect(g.getByRole('heading', { name: '10-Minute Business Presentation' })).toBeVisible();
        sawTitle = true;
      }
      await page.keyboard.press('ArrowRight');
    }
    expect(sawTitle).toBe(true);
    expect(labels).not.toContain('5-minute educational presentation');

    // Back to 5 minutes: the usual wording returns.
    await page.goto(`/admin/meetings/${m?.id}`);
    await page.getByLabel('Length of this slot').selectOption('5');
    await page.getByRole('button', { name: 'Save length' }).click();
    await expect(page.getByRole('heading', { level: 2, name: '5-Minute Member Education' })).toBeVisible();
  } finally {
    await rest(`meetings?id=eq.${m?.id}`, 'DELETE');
  }
});
