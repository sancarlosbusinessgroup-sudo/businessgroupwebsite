import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-08: "Group meeting ended" on the slides' bottom bar. Everyone sees it; it works only while the meeting
// is on (not when the slides are opened later for a recap). "Left early" is then judged against that time instead of
// the Zoom end, because Zoom often stays open for the management meeting. Admins can also type the time on Attendance.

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

const profileOf = async (email: string) => (await rest(`member_contacts?email=eq.${encodeURIComponent(email)}&select=profile_id`))[0]!.profile_id as string;

test('members press “Group meeting ended” on the slides while the meeting is on; it is disabled for a recap afterwards', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const [on] = await rest('meetings', 'POST', {
    slug: `group-end-on-${stamp}`,
    title: 'Group end (on now)',
    category: 'Networking',
    starts_at: new Date(stamp - 30 * 60_000).toISOString(),
    ends_at: new Date(stamp + 60 * 60_000).toISOString(),
  });
  const [past] = await rest('meetings', 'POST', {
    slug: `group-end-past-${stamp}`,
    title: 'Group end (past)',
    category: 'Networking',
    starts_at: '2026-11-09T16:15:00Z',
    ends_at: '2026-11-09T17:45:00Z',
  });
  try {
    await login(page, users.member, undefined, `/present/${on!.slug as string}`);
    const bar = page.getByRole('region', { name: 'Meeting slides' });
    const press = bar.getByRole('button', { name: 'Group meeting ended' });
    await expect(press).toBeEnabled();
    await expectAccessible(page);
    await press.click();
    await expect(bar.getByText(/^Group meeting ended \d{1,2}:\d{2} (AM|PM)$/)).toBeVisible();
    const [row] = await rest(`meeting_group_ends?meeting_id=eq.${on!.id}&select=ended_at,ended_by`);
    expect(row?.ended_by).toBe(await profileOf(users.member));
    expect(Math.abs(Date.parse(row!.ended_at as string) - Date.now())).toBeLessThan(60_000);

    // Undo (the person who pressed it), then press again.
    await bar.getByRole('button', { name: 'Undo' }).click();
    await expect(press).toBeEnabled();
    expect(await rest(`meeting_group_ends?meeting_id=eq.${on!.id}`)).toEqual([]);
    await press.click();
    await expect(bar.getByText(/^Group meeting ended \d/)).toBeVisible();

    // Another member sees the time, without Undo.
    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    await login(other, users.member2, undefined, `/present/${on!.slug as string}`);
    const otherBar = other.getByRole('region', { name: 'Meeting slides' });
    await expect(otherBar.getByText(/^Group meeting ended \d/)).toBeVisible();
    await expect(otherBar.getByRole('button', { name: 'Undo' })).toHaveCount(0);

    // Slides opened after the meeting, for a recap: the button shows but does nothing.
    await other.goto(`/present/${past!.slug as string}`);
    const off = otherBar.getByRole('button', { name: 'Group meeting ended' });
    await expect(off).toBeDisabled();
    await expect(off).toHaveAttribute('title', 'Works only while the meeting is on');
    await ctx.close();
    expect(await rest(`meeting_group_ends?meeting_id=eq.${past!.id}`)).toEqual([]);
  } finally {
    await rest(`meetings?id=in.(${on!.id},${past!.id})`, 'DELETE');
  }
});

test('Attendance: Left early is judged against the group meeting’s end, typed by an admin', async ({ page }) => {
  const stamp = Date.now();
  const [m] = await rest('meetings', 'POST', {
    slug: `group-end-att-${stamp}`,
    title: 'Group end attendance',
    category: 'Networking',
    starts_at: '2026-11-16T16:15:00Z',
    ends_at: '2026-11-16T17:45:00Z',
  });
  const morganId = await profileOf(users.member);
  // Left Zoom at 9:30 AM Pacific; Zoom stayed open until 10:07 for the management meeting.
  await rest('attendance', 'POST', {
    meeting_id: m!.id,
    profile_id: morganId,
    status: 'present',
    zoom: true,
    joined_at: '2026-11-16T16:20:00Z',
    left_at: '2026-11-16T17:30:00Z',
    minutes: 70,
    method: 'admin',
  });
  await rest('attendance_imports', 'POST', { meeting_id: m!.id, source: 'zoom', status: 'done', ended_at: '2026-11-16T18:07:00Z' });
  // A meeting on now (e.g. from the test above, cached for a minute) would show the meeting-day Zoom pop-up over the page:
  // treat it as already seen, as after the first page of a visit.
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith('barp-zoom-popup-') ? '1' : get.call(this, key);
    };
  });
  try {
    await login(page, users.admin, undefined, `/admin/attendance?m=${m!.id}`);
    const early = page.getByLabel('Left early: Morgan Member');
    await expect(early.locator('option[value="auto"]')).toHaveText('From Zoom: left early');
    const form = page.getByRole('form', { name: 'When the group meeting ended' });
    await form.getByLabel('Group meeting ended at (Pacific)').fill('09:30');
    await form.getByRole('button', { name: 'Save time' }).click();
    await expect(form.getByText('Saved: the group meeting ended at 9:30 AM.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Left early: Morgan Member').locator('option[value="auto"]')).toHaveText('From Zoom: stayed');
    await expect(form.getByText(/The group meeting ended at 9:30 AM \(set by Ada Admin/)).toBeVisible();
    await expectAccessible(page);

    // Cleared: back to the Zoom times.
    await form.getByRole('button', { name: 'Clear' }).click();
    await expect(form.getByText('Cleared. Left early goes by the Zoom times again.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Left early: Morgan Member').locator('option[value="auto"]')).toHaveText('From Zoom: left early');
  } finally {
    await rest(`meetings?id=eq.${m!.id}`, 'DELETE');
  }
});
