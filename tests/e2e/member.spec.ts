import { expect, test } from '@playwright/test';
import { STACK, db, expectAccessible, login, serviceKey, trackConsole, users, closeFilingNotice } from './support';

test.describe('member area', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, users.member);
  });

  test('every member page renders without console errors and passes axe @responsive', async ({ page }) => {
    const errors = trackConsole(page);
    for (const [path, heading] of [
      ['/dashboard', /, Morgan$/],
      ['/meetings', 'Meetings & attendance'],
      ['/referrals', 'Referral tracker'],
      ['/referrals?tab=business', 'Referral tracker'],
      ['/one-on-ones', 'One-to-one reporting'],
      ['/profile', 'Morgan Member'],
      ['/profile?tab=edit', 'My profile'],
      ['/gallery', 'Gallery'],
      ['/video-guides', 'Video Guides'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeAttached();
      await expectAccessible(page);
    }
    expect(errors).toEqual([]);
  });

  test('members see contact details and member navigation', async ({ page }) => {
    await page.goto('/members/harbor-lane-realty');
    await expect(page.getByRole('link', { name: 'avery.lindqvist@example.com' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dashboard' })).toBeVisible();
  });

  test("RSVP dropdown: can attend, can't attend, sending someone, and back to no answer, saved each time", async ({ page }) => {
    await page.goto('/meetings');
    const first = page.getByRole('combobox', { name: /^RSVP for / }).first();
    // Owner, 2026-12-11 (David Flaig's suggestion): also "sending a team member" or "an outside substitute".
    await expect(first.locator('option')).toHaveText(['RSVP', 'Can attend', 'Can’t attend', 'Sending a team member', 'Sending an outside substitute']);
    await first.selectOption('yes');
    await expect.poll(async () => (await db('rsvps?select=attending')).map((r) => r.attending)).toEqual([true]);
    await page.reload();
    await expect(page.getByRole('combobox', { name: /^RSVP for / }).first()).toHaveValue('yes');
    await page
      .getByRole('combobox', { name: /^RSVP for / })
      .first()
      .selectOption('no');
    await expect.poll(async () => (await db('rsvps?select=attending')).map((r) => r.attending)).toEqual([false]);
    await page
      .getByRole('combobox', { name: /^RSVP for / })
      .first()
      .selectOption('substitute');
    await expect.poll(async () => (await db('rsvps?select=attending,sending')).map((r) => [r.attending, r.sending])).toEqual([[false, 'substitute']]);
    // An outside substitute still needs the Zoom link: the Invite A Guest form is linked.
    await expect(page.getByRole('link', { name: /Send your substitute the Zoom link/ }).first()).toHaveAttribute('href', '/invite-guest');
    await page
      .getByRole('combobox', { name: /^RSVP for / })
      .first()
      .selectOption('team_member');
    await expect.poll(async () => (await db('rsvps?select=attending,sending')).map((r) => [r.attending, r.sending])).toEqual([[false, 'team_member']]);
    await page
      .getByRole('combobox', { name: /^RSVP for / })
      .first()
      .selectOption('');
    await expect.poll(async () => (await db('rsvps?select=attending')).length).toBe(0);
  });

  test('claim a speaker slot with a topic, then release it', async ({ page }) => {
    await page.goto('/meetings');
    const claim = page.getByRole('form', { name: /^Claim the 5-minute slot/ }).first();
    await claim.getByRole('button', { name: 'Claim' }).click();
    await expect(claim.getByText('Add a topic')).toBeVisible();
    await claim.getByLabel('Topic').fill('Three pricing mistakes');
    await claim.getByRole('button', { name: 'Claim' }).click();
    await expect(page.getByText('Three pricing mistakes').first()).toBeVisible();
    // The presenter can change the title later; it is what the slides show (owner, 2026-10-24).
    const edit = page.getByRole('form', { name: /^Topic of my 5-minute presentation/ }).first();
    await expect(edit.getByLabel('Topic')).toHaveValue('Three pricing mistakes');
    await edit.getByLabel('Topic').fill('x');
    await edit.getByRole('button', { name: 'Save topic' }).click();
    await expect(edit.getByText('Use at least 3 characters')).toBeVisible();
    await edit.getByLabel('Topic').fill('Four pricing mistakes');
    await edit.getByRole('button', { name: 'Save topic' }).click();
    await expect(edit.getByText('Topic saved.')).toBeVisible();
    await expect(page.getByText('“Four pricing mistakes”').first()).toBeVisible();
    await expectAccessible(page);
    const release = page.getByRole('button', { name: /^Release my / }).first();
    await expect(release).toBeVisible();
    await release.click();
    await expect(page.getByRole('button', { name: /^Release my / })).toHaveCount(0);
  });

  test('opening the Zoom link goes to the stored join URL', async ({ page }) => {
    await page.route('https://zoom.us/**', (route) => route.fulfill({ status: 200, body: 'zoom' }));
    await page.goto('/meetings');
    const req = page.waitForRequest((r) => r.url().startsWith('https://zoom.us/'));
    await page
      .getByRole('button', { name: /Open Zoom link|Join now/ })
      .first()
      .click();
    expect((await req).url()).toContain('zoom.us/j/');
  });

  test('attendance correction request validates and saves', async ({ page }) => {
    await page.goto('/meetings');
    await page.getByRole('button', { name: 'Request an attendance correction' }).click();
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Tell us what needs fixing')).toBeVisible();
    await page.getByLabel('What needs fixing?').fill('I attended but joined from my phone app.');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('An admin will review your attendance')).toBeVisible();
  });

  test('report a one-to-one: invalid then valid, appears in my list, counted at once for the partner too (no confirming)', async ({ page }) => {
    await page.goto('/one-on-ones');
    await page.getByRole('button', { name: 'Report one-to-one' }).click();
    await expect(page.getByText('Choose who you met with')).toBeVisible();
    await page.getByLabel('Who did you meet with?').selectOption({ label: 'Riley Second · Second Test Bakery' });
    await page.getByLabel('Private note').fill('Great fit for catering referrals.');
    await page.getByRole('button', { name: 'Report one-to-one' }).click();
    await expect(page.getByText(/One-to-one reported/)).toBeVisible();
    await closeFilingNotice(page);
    await expect(page.getByText('Morgan Member had a one-to-one with Riley Second.').first()).toBeVisible();

    await page.getByRole('button', { name: 'Log out' }).click();
    await login(page, users.member2, undefined, '/one-on-ones');
    // Since 2026-12-03 there is nothing to confirm: no "Pending confirmations" box, and it already shows as confirmed.
    await expect(page.getByRole('heading', { name: 'Pending confirmations' })).toHaveCount(0);
    await expect(page.getByText(/CONFIRMED/).first()).toBeVisible();
  });

  test('file a referral slip with a dollar value (invalid then valid); receiver marks it a closed deal and updates the value', async ({ page }) => {
    await page.goto('/referrals');
    await expect(page.getByRole('heading', { name: 'Give a referral' })).toBeVisible();
    await page.getByRole('button', { name: 'Send referral slip' }).click();
    await expect(page.getByText('Choose a member to refer to')).toBeVisible();
    await page.getByLabel('Refer to member').selectOption({ label: 'Riley Second · Second Test Bakery' });
    await page.getByLabel('Prospect name').fill('Wedding cake client');
    await page.getByLabel('Prospect phone').fill('(650) 555-0199');
    await page.getByLabel('Prospect email').fill('bride@example.org');
    await page.getByLabel('Notes').fill('Wants a three-tier cake for June.');
    await expect(page.getByLabel('Temperature')).toHaveCount(0);
    await expect(page.getByLabel('The prospect has agreed to be contacted')).toHaveCount(0);
    await page.getByLabel('Referral value ($)').fill('abc');
    await page.getByRole('button', { name: 'Send referral slip' }).click();
    await expect(page.getByText('Enter a dollar amount, like 1250 or 1,250.50')).toBeVisible();
    await page.getByLabel('Referral value ($)').fill('3,000');
    await page.getByRole('button', { name: 'Send referral slip' }).click();
    await expect(page.getByText('Referral slip sent.')).toBeVisible();
    await closeFilingNotice(page);
    // Labelled details, including the note, on the giver's record (owner, 2026-10-24).
    const labelled = async (slip: import('@playwright/test').Locator) => {
      await expect(slip.getByText('Name of Referral:')).toBeVisible();
      await expect(slip.getByText('Phone:')).toBeVisible();
      await expect(slip.getByText('Email:')).toBeVisible();
      await expect(slip.getByText('Note:')).toBeVisible();
      await expect(slip.getByText('Wants a three-tier cake for June.')).toBeVisible();
      await expect(slip.getByRole('link', { name: 'bride@example.org' })).toBeVisible();
    };
    await labelled(page.getByRole('region', { name: 'Referrals I gave' }).getByRole('listitem').filter({ hasText: 'Wedding cake client' }));

    await page.getByRole('button', { name: 'Log out' }).click();
    await login(page, users.member2, undefined, '/referrals');
    await labelled(page.getByRole('region', { name: 'Referrals I received' }).getByRole('listitem').filter({ hasText: 'Wedding cake client' }));
    await expectAccessible(page);
    const form = page.getByRole('form', { name: 'Update referral: Wedding cake client' });
    await expect(page.getByText('(650) 555-0199')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Wedding cake client' }).getByText('$3,000')).toBeVisible();
    await form.getByLabel('Status').selectOption('closed_deal');
    await form.getByLabel('Value ($)').fill('3500');
    await form.getByRole('button', { name: 'Save' }).click();
    // Marking it closed business opens the "counts now" pop-up (owner, 2026-11-26).
    await closeFilingNotice(page);
    await expect(form.getByText('Saved')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('listitem').filter({ hasText: 'Wedding cake client' }).locator('.pill', { hasText: 'Closed business' })).toBeVisible();
    const [row] = await db<{ status: string; closed_at: string | null; amount: number }>(
      'referrals?contact_name=eq.Wedding%20cake%20client&select=status,closed_at,amount',
    );
    expect(row).toMatchObject({ status: 'closed_deal', amount: 3500 });
    expect(row?.closed_at).not.toBeNull();
  });

  test('invite link is shown and copyable', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/dashboard');
    const link = page.getByLabel('Your invite link');
    await expect(link).toContainText('/visit?ref=');
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('button', { name: '✓ Copied' })).toBeVisible();
  });

  test('edit profile: invalid website shows an error; valid save updates the public profile', async ({ page }) => {
    await page.goto('/profile?tab=edit');
    await page.getByLabel('Website').fill('not a url');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Website must start with http:// or https://')).toBeVisible();
    await page.getByLabel('Website').fill('https://morgan.example.org');
    await page.getByLabel('About').fill('Brand strategy for local businesses.');
    await page.getByLabel('Services').fill('Branding, Websites');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Profile saved.')).toBeVisible();
    await page.goto('/profile');
    await expect(page.getByText('Brand strategy for local businesses.')).toBeVisible();
    await expect(page.getByText('Websites', { exact: true })).toBeVisible();
  });
});

test.describe('admin', () => {
  test('non-admins are sent away from /admin', async ({ page }) => {
    await login(page, users.member, undefined, '/admin');
    await expect(page).toHaveURL(/\/dashboard/);
  });

  // Owner, 2026-11-25: "Mark visited" is now "First Zoom Done" (button and status).
  test('admin can mark a guest’s first Zoom as done', async ({ page }) => {
    const key = await serviceKey();
    const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
    const stamp = Date.now();
    const [g] = (await (
      await fetch(`${STACK}/rest/v1/guest_requests`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ first_name: 'Zed', last_name: `Zoom${stamp}`, email: `zed.${stamp}@example.org` }),
      })
    ).json()) as { id: string }[];
    await fetch(`${STACK}/rest/v1/guest_requests?id=eq.${g!.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ pipeline_stage: 'zoom_sent', accepted_at: new Date().toISOString() }),
    });
    try {
      await login(page, users.admin, undefined, '/admin/guests');
      await page
        .getByRole('table', { name: 'Guest invite requests, one column per step' })
        .getByRole('button', { name: `First Zoom Done for Zed Zoom${stamp}` })
        .click();
      await expect(page.getByRole('status').filter({ hasText: 'First Zoom done.' })).toBeVisible();
    } finally {
      await fetch(`${STACK}/rest/v1/guest_requests?id=eq.${g!.id}`, { method: 'DELETE', headers });
    }
  });
});
