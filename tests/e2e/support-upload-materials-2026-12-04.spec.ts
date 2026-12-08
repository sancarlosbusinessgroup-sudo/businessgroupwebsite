import { expect, test } from '@playwright/test';
import { STACK, db, expectAccessible, login, serviceKey, users } from './support';

// Admin → Presentation Materials (owner, 2026-12-04): the support team (Super Admins) uploads a presentation for a
// member. It goes to the member's 5- or 10-minute presentation, and the member sees it as "added by an admin".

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

test('a Super Admin uploads a member’s presentation from Presentation Materials; other admins don’t get the upload list', async ({ page }) => {
  const stamp = Date.now();
  const start = new Date(stamp + 20 * 86400000);
  const [m] = await rest('meetings', 'POST', {
    slug: `support-upload-${stamp}`,
    title: 'Support upload test meeting',
    category: 'Networking',
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 90 * 60_000).toISOString(),
  });
  const meetingId = m!.id as string;
  const [admin, member] = await Promise.all([idOf(users.admin), idOf(users.member)]);
  await rest('meeting_speakers', 'POST', { meeting_id: meetingId, slot: 'presentation', profile_id: member, display_name: 'Morgan Member' });
  const deck = `Morgan support deck ${stamp.toString(36)}`;

  try {
    await login(page, users.admin, undefined, '/admin/materials');
    const section = page.getByRole('region', { name: 'Upload for a presenter' });
    await expect(section).toBeVisible();
    const row = section.getByRole('listitem').filter({ has: page.locator(`a[href="/present/${m!.slug as string}"]`) });
    await row.getByRole('button', { name: /Upload presentation for the 10-Minute/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Upload presentation' });
    await expect(dialog).toContainText('Morgan Member');
    const form = dialog.getByRole('form', { name: 'Upload for the 10-minute presentation' });
    await form.getByLabel('File').setInputFiles('tests/e2e/fixtures/two-pages.pdf');
    await form.getByLabel('Title (optional)').fill(deck);
    await form.getByRole('button', { name: 'Add to slides' }).click();
    await expect(dialog.getByText('PDF added (2 pages).')).toBeVisible();
    await expect(dialog.getByRole('button', { name: `Remove ${deck}` })).toBeVisible();
    await expectAccessible(page);
    await dialog.getByRole('button', { name: 'Close' }).click();

    // Stored on that meeting's 10-minute presentation, and listed in the materials table.
    const rows = await db<{ after_slide: string; kind: string }>(`meeting_slide_media?select=after_slide,kind&meeting_id=eq.${meetingId}`);
    expect(rows).toEqual([{ after_slide: 'ten_minute', kind: 'pdf' }]);
    await page.reload();
    const table = page.getByRole('region', { name: 'Presentation materials table' });
    await expect(table.getByRole('row').filter({ hasText: deck })).toContainText('PDF · 2 pages');
    await expect(
      section
        .getByRole('listitem')
        .filter({ has: page.locator(`a[href="/present/${m!.slug as string}"]`) })
        .getByRole('button', { name: /\(1 added\)/ }),
    ).toBeVisible();

    // The member sees it on their Meetings page as added by an admin.
    await page.context().clearCookies();
    await login(page, users.member, undefined, '/meetings');
    await page.getByRole('button', { name: /Upload presentation for the 10-Minute Presentation on .*\(1 added\)/ }).click();
    const mine = page.getByRole('dialog', { name: 'Upload presentation' }).filter({ visible: true });
    await expect(mine.getByText(deck, { exact: true })).toBeVisible();
    await expect(mine.getByText(/added by an admin/)).toBeVisible();

    // A regular admin keeps the read-only page.
    await rest(`profiles?id=eq.${admin}`, 'PATCH', { is_owner: false });
    try {
      await page.context().clearCookies();
      await login(page, users.admin, undefined, '/admin/materials');
      await expect(page.getByRole('heading', { name: 'Presentation Materials', level: 1 })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Upload for a presenter' })).toHaveCount(0);
    } finally {
      await rest(`profiles?id=eq.${admin}`, 'PATCH', { is_owner: true });
    }
  } finally {
    await rest(`meeting_slide_media?meeting_id=eq.${meetingId}`, 'DELETE');
    await rest(`meetings?id=eq.${meetingId}`, 'DELETE');
  }
});

test('a pasted Canva link is stored as Canva’s embed link and opens Canva in a new tab from the presentation slide (owner, 2026-12-07)', async ({ page }) => {
  const stamp = Date.now();
  const start = new Date(stamp + 21 * 86400000);
  const [m] = await rest('meetings', 'POST', {
    slug: `canva-${stamp}`,
    title: 'Canva test meeting',
    category: 'Networking',
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 90 * 60_000).toISOString(),
  });
  const meetingId = m!.id as string;
  const member = await idOf(users.member);
  await rest('meeting_speakers', 'POST', { meeting_id: meetingId, slot: 'presentation', profile_id: member, display_name: 'Morgan Member' });
  const title = `Morgan Canva ${stamp.toString(36)}`;
  const embed = 'https://www.canva.com/design/DAGtest1234/AbcToken_99/view?embed';

  try {
    await login(page, users.admin, undefined, '/admin/materials');
    const section = page.getByRole('region', { name: 'Upload for a presenter' });
    const row = section.getByRole('listitem').filter({ has: page.locator(`a[href="/present/${m!.slug as string}"]`) });
    await row.getByRole('button', { name: /Upload presentation for the 10-Minute/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Upload presentation' });
    const form = dialog.getByRole('form', { name: 'Video or website for the 10-minute presentation' });
    await form
      .getByLabel('YouTube, Canva or website link')
      .fill('https://www.canva.com/design/DAGtest1234/AbcToken_99/edit?utm_content=DAG&utm_source=sharebutton');
    await form.getByLabel('Title (optional)').fill(title);
    await form.getByRole('button', { name: 'Add link' }).click();
    await expect(dialog.getByText('Canva presentation added.')).toBeVisible();
    await expect(dialog.getByText(/^Canva presentation ·/)).toBeVisible();
    const rows = await db<{ url: string }>(`meeting_slide_links?select=url&meeting_id=eq.${meetingId}`);
    expect(rows).toEqual([{ url: embed }]);

    // In the deck: a button on the 10-minute presentation slide that opens the design in Canva, in a new tab.
    await page.goto(`/present/canva-${stamp}`);
    const deck = page.getByRole('region', { name: 'Meeting slides' });
    await page.keyboard.press('Home');
    const heading = deck.getByRole('heading', { name: '10-Minute Presentation' });
    for (let i = 0; i < 40 && !(await heading.isVisible()); i++) await page.keyboard.press('ArrowRight');
    await expect(heading).toBeVisible();
    const open = deck
      .getByRole('list', { name: 'Presentation materials' })
      .filter({ visible: true })
      .getByRole('link', { name: new RegExp(title) });
    await expect(open).toContainText('Canva presentation');
    await expect(open).toHaveAttribute('href', 'https://www.canva.com/design/DAGtest1234/AbcToken_99/view');
    await expect(open).toHaveAttribute('target', '_blank');
    await expect(deck.locator('iframe')).toHaveCount(0);
  } finally {
    await rest(`meeting_slide_links?meeting_id=eq.${meetingId}`, 'DELETE');
    await rest(`meetings?id=eq.${meetingId}`, 'DELETE');
  }
});
