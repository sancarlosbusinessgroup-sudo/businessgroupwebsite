import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// DONE on the admin notifications (owner, 2026-12-09: "put a small button after each notification saying DONE so people
// can mark the task as DONE"). Marking one done hides it from the bell and the Overview for every admin; Undo (in the
// bell right after, or under "Marked done" on the Overview) puts it back.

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

const stamp = Date.now().toString(36);
const title = `Accept or reject Dee Done${stamp}`;
let guestId = '';

test.describe('notifications: DONE', () => {
  test.beforeAll(async () => {
    const [g] = await rest('guest_requests', 'POST', {
      first_name: 'Dee',
      last_name: `Done${stamp}`,
      email: `dee.done.${stamp}@example.org`,
      phone: '555-0198',
      business_name: 'Done Deals Co',
      business_description: 'Checklists and to-do lists',
    });
    guestId = g!.id as string;
  });

  test.afterAll(async () => {
    if (!guestId) return;
    await rest(`action_items_done?item_key=eq.guest-${guestId}`, 'DELETE');
    await rest(`guest_requests?id=eq.${guestId}`, 'DELETE');
  });

  test('DONE in the bell hides it for every admin; Undo brings it back @responsive', async ({ page }) => {
    await login(page, users.admin, undefined, '/dashboard');
    const menu = page.getByRole('button', { name: 'Menu' });
    if (await menu.isVisible()) await menu.click();
    const bell = page.getByRole('button', { name: /^Notifications/ });
    await bell.click();
    const list = page.getByRole('list', { name: 'Items that need attention' });
    await expect(list.getByRole('link', { name: new RegExp(title) })).toBeVisible();

    const done = list.getByRole('button', { name: `Mark done: ${title}` });
    await expect(done).toHaveText('DONE');
    // Fits beside the notification on every screen size.
    const box = await done.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await done.click();
    await expect(list.getByRole('link', { name: new RegExp(title) })).toHaveCount(0);
    const status = page.locator('#admin-notifications').getByRole('status');
    await expect(status).toContainText(`Marked done: ${title}`);
    await expect.poll(async () => (await rest(`action_items_done?item_key=eq.guest-${guestId}&select=item_title,done_by_name`)).length).toBe(1);
    expect((await rest(`action_items_done?item_key=eq.guest-${guestId}&select=item_title,done_by_name`))[0]).toEqual({
      item_title: title,
      done_by_name: 'Ada Admin',
    });
    await expectAccessible(page);

    // Gone from what any admin's bell loads.
    const api = (await (await page.request.get('/api/admin/action-items')).json()) as { items: { title: string }[] };
    expect(api.items.map((i) => i.title)).not.toContain(title);

    await status.getByRole('button', { name: 'Undo' }).click();
    await expect(list.getByRole('link', { name: new RegExp(title) })).toBeVisible();
    await expect.poll(async () => (await rest(`action_items_done?item_key=eq.guest-${guestId}`)).length).toBe(0);
  });

  test('the Overview has DONE too, and lists what was marked done with Undo', async ({ page }) => {
    await login(page, users.admin, undefined, '/admin');
    const todo = page.locator('#action-items');
    const row = todo.getByRole('listitem').filter({ hasText: title });
    await row.getByRole('button', { name: `Mark done: ${title}` }).click();

    const doneBox = page.locator('#action-items-done');
    await doneBox.getByText(/^Marked done \(\d+\)$/).click();
    const doneRow = doneBox.getByRole('list', { name: 'Marked done' }).getByRole('listitem').filter({ hasText: title });
    await expect(doneRow).toContainText(/Done by Ada Admin, \w{3} \d{1,2}, \d{4} · Guest Invites & Applications/);
    await expect(todo.locator('> ul').getByText(title, { exact: true })).toHaveCount(0);
    await expectAccessible(page);

    await doneRow.getByRole('button', { name: `Undo done: ${title}` }).click();
    await expect(todo.locator('> ul').getByText(title, { exact: true })).toBeVisible();
    await expect.poll(async () => (await rest(`action_items_done?item_key=eq.guest-${guestId}`)).length).toBe(0);
  });

  test('members can’t mark anything done', async ({ page }) => {
    await login(page, users.member, undefined, '/dashboard');
    const r = await page.request.post('/api/admin/action-items', { data: { key: `guest-${guestId}`, title, done: true } });
    expect(r.status()).toBe(403);
  });
});
