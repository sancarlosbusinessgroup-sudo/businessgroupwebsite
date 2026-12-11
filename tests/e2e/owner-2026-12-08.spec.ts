import { expect, test } from '@playwright/test';
import { PASSWORD, STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-08:
// - an application submitted online reaches the Membership Committee as a PDF (every question, answers, date and time);
// - Management (Laura, Bob) can get the guest update emails without being on the committee;
// - admins correct "Late" on Attendance;
// - "Member Recap" is now "Follow Up Email";
// - on a meeting day, members get a pop-up with the Zoom link;
// - Meetings → Past Meeting Slides;
// - the Interview Guidelines page (members only);
// - new members get a welcome slide at the next meeting, and the Team Leader a reminder the day before.

const BREVO = 'http://127.0.0.1:54327';
type Sent = { subject: string; htmlContent: string; textContent: string; attachment?: { name: string; content: string }[] };

async function emailsTo(to: string, subject: RegExp, timeoutMs = 10_000): Promise<Sent[]> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const all = (await (await fetch(`${BREVO}/emails?to=${encodeURIComponent(to)}`)).json()) as Sent[];
    const hits = all.filter((e) => subject.test(e.subject));
    if (hits.length || Date.now() > end) return hits;
    await new Promise((r) => setTimeout(r, 250));
  }
}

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

async function deleteUser(id: string) {
  const key = await serviceKey();
  await fetch(`${STACK}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } });
}

test('an application submitted online is emailed to the committee as a PDF; Management can opt in to the guest updates', async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const email = `pdf.${stamp}@example.org`;
  // Admin → Management: Morgan (a member) is added with "Gets the guest update emails" ticked; not on the committee.
  await login(page, users.admin, undefined, '/admin/leadership');
  const add = page.getByRole('form', { name: 'Add a person' });
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill(`Morgan Updates${stamp}`);
  await add.getByRole('textbox', { name: 'Role', exact: true }).fill('Visitor Reception');
  await add.getByRole('combobox', { name: 'Member profile' }).selectOption(await profileOf(users.member));
  await add.getByRole('textbox', { name: 'Sort order' }).fill('98');
  await add.getByLabel(/Gets the guest update emails/).check();
  await add.getByRole('button', { name: 'Add person' }).click();
  await expect(add.getByText('Added.')).toBeVisible();
  const [row] = await rest(`leadership?name=eq.${encodeURIComponent(`Morgan Updates${stamp}`)}&select=id,guest_updates`);
  expect(row?.guest_updates).toBe(true);
  try {
    await page.context().clearCookies();
    await page.goto('/join');
    const you = page.getByRole('group', { name: 'Business information' });
    await you.getByLabel('First name').fill('Penny');
    await you.getByLabel('Last name').fill(`Pdf${stamp}`);
    await you.getByLabel('Email').fill(email);
    await you.getByLabel('Business phone').fill('(650) 555-0163');
    await you.getByLabel(/^Password/).fill(PASSWORD);
    await you.getByLabel('Business name').fill('Penny Paper Goods');
    const category = you.getByLabel('Category');
    const firstOpen = await category.locator('option:not([disabled])').nth(1).getAttribute('value');
    await category.selectOption(firstOpen!);
    await you.getByLabel('How long have you been in this business?').fill('6 years');
    await you.getByLabel('Describe your product or service').fill('Custom stationery and invitations.');
    for (const [n, name] of [
      ['1', 'Lee Client'],
      ['2', 'Sam Partner'],
    ] as const) {
      const ref = page.getByRole('group', { name: `Business reference ${n}` });
      await ref.getByLabel(/^Name/).fill(name);
      await ref.getByLabel('Phone').fill('(650) 555-0100');
    }
    await page.getByLabel('Meetings attended as a guest').selectOption('1');
    await page.getByLabel(/I agree to the terms above/).check();
    await page.getByLabel('Signature').fill(`Penny Pdf${stamp}`);
    await page.getByRole('button', { name: 'Submit application' }).click();
    await expect(page.getByRole('heading', { name: 'Application received' })).toBeVisible();

    const [l] = await rest(`leadership?role=eq.Membership%20Committee&select=profile_id`);
    const committee = (await rest(`member_contacts?profile_id=eq.${l!.profile_id as string}&select=email`))[0]!.email as string;
    for (const to of [committee, users.member]) {
      const [mail] = await emailsTo(to, new RegExp(`^New membership application: Penny Pdf${stamp}$`));
      expect(mail?.textContent).toContain('Penny Paper Goods');
      expect(mail?.textContent).toMatch(/Submitted: \w+day, \w+ \d{1,2}, \d{4} at \d{1,2}:\d{2} (AM|PM) \(Pacific time\)/);
      const file = mail?.attachment?.[0];
      expect(file?.name).toMatch(new RegExp(`^Application - Penny Pdf${stamp} - \\d{4}-\\d{2}-\\d{2}\\.pdf$`));
      expect(Buffer.from(file!.content, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
    }
  } finally {
    await rest(`leadership?id=eq.${row!.id}`, 'DELETE');
    const [c] = await rest(`member_contacts?email=eq.${encodeURIComponent(email)}&select=profile_id`);
    if (c) await deleteUser(c.profile_id as string);
  }
});

test('Attendance: admins change a member’s Late status; Follow Up Email is the new name of the Member Recap', async ({ page }) => {
  const stamp = Date.now();
  const [m] = await rest('meetings', 'POST', {
    slug: `late-${stamp}`,
    title: 'Late test meeting',
    category: 'Networking',
    starts_at: '2026-11-02T16:15:00Z',
    ends_at: '2026-11-02T17:45:00Z',
  });
  const morganId = await profileOf(users.member);
  // Joined on Zoom at 8:40 AM Pacific: late by the Zoom times.
  await rest('attendance', 'POST', {
    meeting_id: m!.id,
    profile_id: morganId,
    status: 'present',
    zoom: true,
    joined_at: '2026-11-02T16:40:00Z',
    left_at: '2026-11-02T17:46:00Z',
    minutes: 66,
    method: 'admin',
  });
  try {
    await login(page, users.admin, undefined, `/admin/attendance?m=${m!.id}`);
    const late = page.getByLabel('Late: Morgan Member');
    await expect(late).toHaveValue('auto');
    await expect(late.locator('option[value="auto"]')).toHaveText('From Zoom: late');
    const zoomCell = page
      .getByRole('row', { name: /Morgan Member/ })
      .getByRole('cell')
      .first();
    await expect(zoomCell.getByText('Late', { exact: true })).toBeVisible();
    await late.selectOption('no');
    await page.getByRole('button', { name: 'Save attendance' }).click();
    await expect(page.getByText('Saved 1 change.')).toBeVisible();
    expect((await rest(`attendance?meeting_id=eq.${m!.id}&profile_id=eq.${morganId}&select=late_override`))[0]?.late_override).toBe('no');
    await page.reload();
    await expect(page.getByLabel('Late: Morgan Member')).toHaveValue('no');
    await expect(zoomCell.getByText('Late', { exact: true })).toHaveCount(0);
    await expectAccessible(page);

    // Follow Up Email (was Member Recap).
    await page.goto('/admin/recap');
    await expect(page.getByRole('heading', { name: 'Follow Up Email', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/^Follow Up Email/);
  } finally {
    await rest(`meetings?id=eq.${m!.id}`, 'DELETE');
  }
});

test('meeting day: members get a pop-up with the Zoom link once per visit; not on the slides; visitors never', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  const now = Date.now();
  const [m] = await rest('meetings', 'POST', {
    slug: `today-${stamp}`,
    title: `Today's meeting ${stamp}`,
    category: 'Networking',
    starts_at: new Date(now + 20 * 60_000).toISOString(),
    ends_at: new Date(now + 110 * 60_000).toISOString(),
    is_online: true,
  });
  await rest('meeting_links', 'POST', { meeting_id: m!.id, join_url: 'https://zoom.example.test/j/123456?pwd=today' });
  try {
    // Visitors: no pop-up.
    await page.goto('/about');
    await page.waitForTimeout(800);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await login(page, users.member, undefined, '/dashboard');
    const pop = page.getByRole('dialog', { name: `Today's meeting ${stamp}` });
    // The site's "next meeting" is cached for up to a minute: reload until the new meeting shows.
    await expect(async () => {
      await page.reload();
      await expect(pop).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 90_000 });
    await expect(pop.getByRole('button', { name: /^(Join now on Zoom|Open the Zoom link)$/ })).toBeVisible();
    await expectAccessible(page);
    await pop.getByRole('button', { name: 'Close' }).click();
    await expect(pop).toHaveCount(0);
    // Once per visit: other pages don't show it again.
    await page.goto('/members');
    await page.waitForTimeout(800);
    await expect(pop).toHaveCount(0);

    // A new visit (new tab session) shows it again.
    const ctx = await browser.newContext({ storageState: await page.context().storageState() });
    const again = await ctx.newPage();
    await again.goto('/meetings');
    await expect(again.getByRole('dialog', { name: `Today's meeting ${stamp}` })).toBeVisible();
    // Never over the meeting slides.
    await again.goto(`/present/${m!.slug as string}`);
    await again.waitForTimeout(800);
    await expect(again.getByRole('dialog', { name: `Today's meeting ${stamp}` })).toHaveCount(0);
    await ctx.close();
  } finally {
    await rest(`meetings?id=eq.${m!.id}`, 'DELETE');
  }
});

test('Meetings → Past Meeting Slides: past meetings with their slides, presenters and materials @responsive', async ({ page }) => {
  const stamp = Date.now();
  const [m] = await rest('meetings', 'POST', {
    slug: `past-${stamp}`,
    title: 'Past slides meeting',
    category: 'Networking',
    starts_at: '2026-11-16T16:15:00Z',
    ends_at: '2026-11-16T17:45:00Z',
  });
  await rest('meeting_speakers', 'POST', { meeting_id: m!.id, slot: 'presentation', display_name: `Tara Talk${stamp}`, topic: 'Selling with stories' });
  await rest('meeting_slide_links', 'POST', {
    meeting_id: m!.id,
    url: 'https://www.canva.com/design/DAF0000000/view',
    title: 'Tara’s deck',
    after_slide: 'ten_minute',
  });
  try {
    await login(page, users.member, undefined, '/dashboard');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const meetings = nav.getByRole('button', { name: 'Meetings' });
    if (await meetings.isVisible()) {
      await meetings.click();
      await nav.getByRole('link', { name: 'Past Meeting Slides' }).click();
    } else await page.goto('/past-meeting-slides');
    await expect(page.getByRole('heading', { name: 'Past Meeting Slides', level: 1 })).toBeVisible();
    const card = page.getByRole('listitem').filter({ hasText: `Tara Talk${stamp}` });
    await expect(card).toContainText('Monday, Nov 16');
    await expect(card).toContainText('“Selling with stories”');
    await expect(card.getByRole('link', { name: /^View slides/ })).toHaveAttribute('href', `/present/past-${stamp}`);
    await expect(card.getByRole('link', { name: /^Tara’s deck ↗/ })).toHaveAttribute('href', 'https://www.canva.com/design/DAF0000000/view');
    await expect(card.getByRole('link', { name: /^Tara’s deck ↗/ })).toHaveAttribute('target', '_blank');
    await expectAccessible(page);
  } finally {
    await rest(`meetings?id=eq.${m!.id}`, 'DELETE');
  }
});

// Owner, 2026-12-11: Management only (was every member, 2026-12-08). Members go to their dashboard.
test('Interview Guidelines: one page for Management, linked from the interviews', async ({ page }) => {
  await page.goto('/interview-guidelines');
  await expect(page).toHaveURL(/\/login\?next=%2Finterview-guidelines/);
  await login(page, users.member, undefined, '/interview-guidelines');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/interview-guidelines');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.context().clearCookies();
  await login(page, users.admin, undefined, '/interview-guidelines');
  await expect(page.getByRole('heading', { name: 'Interview Guidelines', level: 1 })).toBeVisible();
  for (const h of ['1. Business legitimacy', '4. Commitment and availability', '7. Group culture fit', 'Suggested process'])
    await expect(page.getByRole('heading', { name: h })).toBeVisible();
  await expect(page.getByText('Has a “givers gain” mindset: asks what they can offer, not just what they can get')).toBeVisible();
  await expectAccessible(page);
});

test('new members: a welcome slide with photo and contact details, and the Team Leader’s reminder the day before', async ({ page, request }) => {
  const stamp = Date.now();
  const email = `newbie.${stamp}@example.org`;
  // A meeting on Tuesday, March 16, 2027 at 8:15 AM Pacific, the day after a regular Monday meeting (Mar 15).
  const [m] = await rest('meetings', 'POST', {
    slug: `welcome-${stamp}`,
    title: 'Welcome meeting',
    category: 'Networking',
    starts_at: '2027-03-16T15:15:00Z',
    ends_at: '2027-03-16T16:45:00Z',
  });
  const key = await serviceKey();
  const res = await fetch(`${STACK}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { first_name: 'Nina', last_name: `New${stamp}`, business_name: 'Nina’s Nursery', phone: '650-555-0177', agreed_commitments: 'true' },
    }),
  });
  const id = ((await res.json()) as { id: string }).id;
  // The Team Leader: the test admin, for this test.
  const adminId = await profileOf(users.admin);
  const [leader] = await rest('leadership', 'POST', { name: 'Ada Admin', role: 'Team Leader', sort_order: 97, profile_id: adminId });
  try {
    await rest(`profiles?id=eq.${id}`, 'PATCH', { status: 'approved', approved_at: '2027-03-15T18:00:00Z', website: 'https://nina.example.org' });
    await login(page, users.member, undefined, `/present/welcome-${stamp}`);
    const deck = page.getByRole('region', { name: 'Meeting slides' });
    for (let i = 0; i < 30; i++) {
      if (await deck.getByTestId('new-members-slide').isVisible()) break;
      await page.getByRole('button', { name: 'Next slide' }).click();
    }
    const slide = deck.getByTestId('new-members-slide');
    await expect(slide).toBeVisible();
    await expect(deck.getByRole('heading', { name: 'Please welcome our new member!' })).toBeVisible();
    await expect(slide).toContainText(`Nina New${stamp}`);
    await expect(slide).toContainText('Nina’s Nursery');
    await expect(slide).toContainText(email);
    await expect(slide).toContainText('650-555-0177');
    await expect(slide).toContainText('nina.example.org');
    // Owner, 2026-12-11: a QR code to save their contact.
    await expect(slide.getByRole('img', { name: `QR code: save Nina New${stamp}’s contact` })).toBeVisible();
    await expect(slide).toContainText('Scan to save contact');

    // The daily job the day before (Monday, March 15, 7 AM Pacific): one reminder to the Team Leader, not twice.
    const auth = { authorization: 'Bearer local-cron-secret' };
    const day = await (await request.get('/api/cron/daily?now=2027-03-15T14:00:00Z', { headers: auth })).json();
    expect(day.welcomeReminders).toBe(1);
    await request.get('/api/cron/daily?now=2027-03-15T15:00:00Z', { headers: auth });
    const reminders = await emailsTo(users.admin, new RegExp(`^Tomorrow: welcome .*Nina New${stamp}`));
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.textContent).toContain('Tuesday, Mar 16');
    expect(reminders[0]?.htmlContent).toContain(`/present/welcome-${stamp}`);
  } finally {
    await rest(`leadership?id=eq.${leader!.id}`, 'DELETE');
    await deleteUser(id);
    await rest(`meetings?id=eq.${m!.id}`, 'DELETE');
  }
});
