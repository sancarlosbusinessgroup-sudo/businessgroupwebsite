import { PDFDocument } from 'pdf-lib';
import { expect, test, type Page } from '@playwright/test';
import { STACK, db, expectAccessible, login, serviceKey, trackConsole, users } from './support';
import { toolsListed } from '../../src/lib/tools/visibility';

// Owner, 2026-12-10: the members-only Tools tab. Email signature, business card designer, link page and digital card,
// Google review page, PDF toolkit, AI writing helpers (off until the keys are added) and the past-due recovery kit.
// Link and review pages are saved to the member's profile and editable; admins can switch any page off.
// Same day: Tools is a demo for now. While `toolsListed` is false the tab is not in the menu and the profile boxes are
// hidden, but every page still opens by its address. The checks below follow the switch, so they hold either way.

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

async function memberProfile(): Promise<{ id: string; slug: string }> {
  const [c] = await db<{ profile_id: string }>(`member_contacts?email=eq.${encodeURIComponent(users.member)}&select=profile_id`);
  const [p] = await db<{ id: string; slug: string }>(`profiles?id=eq.${c!.profile_id}&select=id,slug`);
  return p!;
}

async function clearMemberData(id: string) {
  await rest(`member_pages?profile_id=eq.${id}`, 'DELETE');
  await rest(`member_debts?profile_id=eq.${id}`, 'DELETE');
  await rest(`member_tool_settings?profile_id=eq.${id}`, 'DELETE');
}

async function twoPagePdf(): Promise<Buffer> {
  const d = await PDFDocument.create();
  d.addPage([300, 400]);
  d.addPage([300, 400]);
  return Buffer.from(await d.save());
}

test.describe('member tools', () => {
  let me: { id: string; slug: string };
  test.beforeAll(async () => {
    me = await memberProfile();
    await clearMemberData(me.id);
  });
  test.afterAll(async () => {
    await clearMemberData(me.id);
  });

  test('the Tools page is members only, opens by its address and lists every tool; the menu follows the switch @responsive', async ({ page }) => {
    await page.goto('/tools');
    await expect(page).toHaveURL(/\/login\?next=%2Ftools/);
    const errors = trackConsole(page);
    await login(page, users.member, undefined, '/tools');
    await expect(page.getByRole('heading', { name: 'Tools', level: 1 })).toBeVisible();
    // The members' menu is on the page (Events is in it); Tools is in it only when the switch is on.
    await expect(page.locator('#site-nav a[href="/events"]')).not.toHaveCount(0);
    await expect(page.locator('#site-nav a[href="/tools"]')).toHaveCount(toolsListed ? 1 : 0);
    for (const name of [
      'Email signature',
      'Business card designer',
      'Link page and digital card',
      'Google review page',
      'Past-due recovery kit',
      'PDF toolkit',
      'AI writing helpers',
    ])
      await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
    await expectAccessible(page);
    expect(errors).toEqual([]);
  });

  test('email signature: filled in from the profile, previewed, choices saved', async ({ page }) => {
    await login(page, users.member, undefined, '/tools/email-signature');
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Morgan Member');
    const preview = page.frameLocator('[data-testid="signature-preview"]');
    await expect(preview.getByText('Morgan Member')).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill('Morgan M. Member');
    await expect(preview.getByText('Morgan M. Member')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy signature' })).toBeVisible();
    await page.getByRole('button', { name: 'Save my choices' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Morgan M. Member');
    await expectAccessible(page, ['[data-testid="signature-preview"]']);
  });

  test('email signature designs: icons, handwritten name and photo as PNG pictures from the site (owner, 2026-12-10) @responsive', async ({
    page,
    request,
  }) => {
    // A tiny WebP headshot (profile pictures are WebP), so the photo picture can be checked.
    const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
    const key = await serviceKey();
    const h = { apikey: key, Authorization: `Bearer ${key}` };
    const path = `${me.id}/e2e-sig-avatar.webp`;
    await fetch(`${STACK}/storage/v1/object/profile-media/${path}`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'image/webp', 'x-upsert': 'true' },
      body: webp,
    });
    await rest(`profiles?id=eq.${me.id}`, 'PATCH', { avatar_path: path });
    try {
      await login(page, users.member, undefined, '/tools/email-signature');
      await page.getByLabel('Address (optional)').fill('123 Laurel St, San Carlos, CA');
      await page.locator('label.chip', { hasText: /^Elegant$/ }).click();
      // The page fits the screen at every size; only the preview box scrolls sideways (2026-12-11: on phones the
      // whole page had become wider than the screen, cutting off design buttons).
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(fits).toBe(true);
      await expect(page.locator('label.chip', { hasText: /^Centred$/ })).toBeInViewport();
      await expect(page.getByLabel('Name style')).toHaveValue('flowing');
      const preview = page.frameLocator('[data-testid="signature-preview"]');
      // Icons in circles, in the member's colour; the name becomes a handwritten picture with the name as alt text.
      await expect(preview.locator('img[src*="/sig/icon/circle-mail-008080.png"]')).toHaveCount(1);
      await expect(preview.locator('img[src*="/sig/icon/circle-pin-008080.png"]')).toHaveCount(1);
      await expect(preview.getByRole('img', { name: /^Morgan (M\. )?Member$/ }).first()).toBeVisible({ timeout: 10_000 });
      const nameSrc = await preview.locator('img[src*="/sig/name.png"]').getAttribute('src');
      expect(nameSrc).toContain('f=flowing');
      const photoSrc = await preview.locator('img[src*="/sig/member/"]').getAttribute('src');
      expect(photoSrc).toMatch(/\/sig\/member\/[a-z0-9-]+\/photo\.png\?shape=circle/);
      for (const src of [nameSrc!, photoSrc!, `/sig/icon/plain-web-123abc.png`]) {
        const res = await request.get(src);
        expect(res.status(), src).toBe(200);
        expect(res.headers()['content-type']).toBe('image/png');
      }
      // Pictures the site won't draw.
      for (const bad of [
        '/sig/name.png?t=%3Cb%3Ex&f=flowing&c=000000',
        '/sig/name.png?t=Ok&f=comic&c=000000',
        '/sig/icon/circle-phone-red.png',
        '/sig/member/no-such-member/photo.png',
      ])
        expect((await request.get(bad)).status(), bad).toBe(404);
      // A member hidden from the directory: no photo picture from the site.
      await rest(`profiles?id=eq.${me.id}`, 'PATCH', { show_in_directory: false });
      expect((await request.get(photoSrc!)).status()).toBe(404);
      await rest(`profiles?id=eq.${me.id}`, 'PATCH', { show_in_directory: true });
      // Fonts are web-safe; the choice is saved.
      await page.locator('#sig-font').selectOption('verdana');
      await expect(preview.locator('div').first()).toHaveAttribute('style', /Verdana, Geneva, sans-serif/);
      await page.getByRole('button', { name: 'Save my choices' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
      await page.reload();
      await expect(page.locator('#sig-font')).toHaveValue('verdana');
      await expect(page.getByLabel('Address (optional)')).toHaveValue('123 Laurel St, San Carlos, CA');
      await expectAccessible(page, ['[data-testid="signature-preview"]']);
    } finally {
      await rest(`profiles?id=eq.${me.id}`, 'PATCH', { avatar_path: null, show_in_directory: true });
      await rest(`member_tool_settings?profile_id=eq.${me.id}`, 'DELETE');
    }
  });

  test('business card: front and back preview, and a print-ready PDF download', async ({ page }) => {
    await login(page, users.member, undefined, '/tools/business-card');
    await expect(page.getByRole('img', { name: 'Front of the card' })).toBeVisible();
    await expect
      .poll(async () => page.getByRole('img', { name: 'Front of the card' }).evaluate((c) => (c as HTMLCanvasElement).width), { timeout: 15_000 })
      .toBeGreaterThan(100);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download print-ready PDF' }).click()]);
    expect(download.suggestedFilename()).toMatch(/card-print-ready\.pdf$/);
    const doc = await PDFDocument.load(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[])));
    expect(doc.getPageCount()).toBe(2);
    await expectAccessible(page);
  });

  test('business card designs: pick a new design and back, preview and download (owner, 2026-12-11) @responsive', async ({ page }) => {
    await login(page, users.member, undefined, '/tools/business-card');
    // The page fits the screen; the design buttons wrap.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const label of [
      'Big name',
      'Two-tone split',
      'Diagonal',
      'Ultra minimal',
      'Monogram',
      'Dark luxe',
      'Classic frame',
      'Dot pattern',
      'Blueprint',
      'Photo half',
      'Round photo',
      'Retro stripes',
      'Corner circle',
    ])
      await expect(page.locator('label.chip', { hasText: new RegExp(`^${label}$`) })).toBeVisible();
    await page.locator('label.chip', { hasText: /^Dark luxe$/ }).click();
    await page.getByLabel('Back', { exact: true }).selectOption('initials');
    const front = page.getByRole('img', { name: 'Front of the card' });
    await expect.poll(async () => front.evaluate((c) => (c as HTMLCanvasElement).width), { timeout: 15_000 }).toBeGreaterThan(100);
    // The dark design paints the card near-black: an empty part of the card in the preview is dark.
    await expect
      .poll(async () =>
        front.evaluate((c) => {
          const cv = c as HTMLCanvasElement;
          const px = cv.getContext('2d')!.getImageData(Math.round(cv.width * 0.8), Math.round(cv.height * 0.7), 1, 1).data;
          return px[0]! + px[1]! + px[2]!;
        }),
      )
      .toBeLessThan(120);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download print-ready PDF' }).click()]);
    const doc = await PDFDocument.load(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[])));
    expect(doc.getPageCount()).toBe(2);
    await page.getByRole('button', { name: 'Save my design' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Saved/ })).toBeVisible();
    await page.reload();
    await expect(page.locator('input[name="card-layout"][value="dark"]')).toBeChecked();
    await expect(page.getByLabel('Back', { exact: true })).toHaveValue('initials');
    await expectAccessible(page);
    await rest(`member_tool_settings?profile_id=eq.${me.id}&tool=eq.card`, 'DELETE');
  });

  test('link page: made, shown publicly, on the profile, switched off and on, admin switch-off @responsive', async ({ page, browser }) => {
    await login(page, users.member, undefined, '/tools/link-page');
    await page.getByLabel('Business name').fill('Test Member Studio');
    await page.getByLabel('One-line headline (optional)').fill('Photos that tell your story');
    await page.getByRole('button', { name: '+ Add a button' }).click();
    const last = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: /^Remove button/ }) })
      .last();
    await last.getByRole('textbox').first().fill('My portfolio');
    await last.getByRole('textbox').last().fill('not a link');
    await page.getByRole('button', { name: 'Make my page' }).click();
    await expect(page.getByText('Check the highlighted fields.')).toBeVisible();
    await last.getByRole('textbox').last().fill('https://portfolio.example');
    await page.getByRole('button', { name: 'Make my page' }).click();
    await expect(page.getByText('Your link page is ready.')).toBeVisible();
    await expect(page.getByText('On', { exact: true })).toBeVisible();
    // The page link box must be readable (2026-12-10: it was dark text on a dark box).
    await expectAccessible(page);

    // A visitor (not signed in) sees the page and can save the contact.
    const visitor = await browser.newContext();
    const v = await visitor.newPage();
    await v.goto(`/l/${me.slug}`);
    await expect(v.getByRole('heading', { name: 'Morgan Member' })).toBeVisible();
    await expect(v.getByText('Photos that tell your story')).toBeVisible();
    await expect(v.getByRole('link', { name: /My portfolio/ })).toHaveAttribute('href', 'https://portfolio.example');
    const vcf = await v.request.get(`/l/${me.slug}/contact`);
    expect(vcf.headers()['content-type']).toContain('text/vcard');
    expect(await vcf.text()).toContain('FN:Morgan Member');
    await expect(v).toHaveTitle(/Test Member Studio/);
    await expectAccessible(v);
    await expect
      .poll(async () => (await db<{ visits: number }>(`member_pages?profile_id=eq.${me.id}&kind=eq.links&select=visits`))[0]?.visits)
      .toBeGreaterThan(0);

    // With the switch on, the public profile shows "My links" and My profile shows My pages. While Tools is a demo,
    // neither is shown (the profile pages themselves still load).
    await v.goto(`/members/${me.slug}`);
    await expect(v.getByRole('heading', { name: 'Morgan Member' }).first()).toBeVisible();
    await page.goto('/profile');
    await expect(page.getByRole('link', { name: 'Edit profile' }).first()).toBeVisible();
    if (toolsListed) {
      await expect(v.getByRole('link', { name: 'My links' })).toHaveAttribute('href', `/l/${me.slug}`);
      await expect(page.getByRole('heading', { name: 'My pages' })).toBeVisible();
    } else {
      await expect(v.getByRole('link', { name: 'My links' })).toHaveCount(0);
      await expect(v.getByRole('link', { name: 'Leave a review' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'My pages' })).toHaveCount(0);
    }

    // Switched off: the link shows "not found" until it's switched back on.
    await page.goto('/tools/link-page');
    await page.getByRole('button', { name: 'Switch off' }).click();
    await expect(page.getByText(/Your page is off/)).toBeVisible();
    await v.goto(`/l/${me.slug}`);
    await expect(v.getByRole('heading', { name: 'Morgan Member' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Switch on' }).click();
    await expect(page.getByText('Your page is on.')).toBeVisible();

    // An admin switches it off; the member can't switch it back.
    const adminCtx = await browser.newContext();
    const a = await adminCtx.newPage();
    await login(a, users.admin, undefined, '/admin/member-pages');
    await a.getByRole('button', { name: /Switch off the link page of Morgan Member/ }).click();
    await a.getByRole('button', { name: /Yes, switch off the link page of Morgan Member/ }).click();
    await expect(a.getByText('Switched off by an admin', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Switched off by an admin', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Switch on' })).toHaveCount(0);
    await v.goto(`/l/${me.slug}`);
    await expect(v.getByRole('heading', { name: 'Morgan Member' })).toHaveCount(0);
    await a.getByRole('button', { name: /Switch on the link page of Morgan Member/ }).click();
    await expect(a.getByText('Page switched back on.')).toBeVisible();
    await expect(a).toHaveTitle(/Member Pages/);
    await expectAccessible(a);
    await visitor.close();
    await adminCtx.close();
  });

  test('Google review page: only Google links; clients write, rate and go to Google (no AI without keys)', async ({ page, browser }) => {
    await login(page, users.member, undefined, '/tools/review-page');
    await page.getByLabel('Your Google review link').fill('https://example.com/review');
    await page.getByRole('button', { name: 'Make my review page' }).click();
    await expect(page.getByText(/Paste the review link from your Google Business Profile/)).toBeVisible();
    await page.getByLabel('Your Google review link').fill('https://g.page/r/CbTest123/review');
    await page.getByRole('button', { name: 'Make my review page' }).click();
    await expect(page.getByText('Your review page is ready.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy message' })).toBeVisible();
    // The "Ask a client" message must be readable (2026-12-10: it was dark text on a dark box).
    await expectAccessible(page);

    const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.route('https://g.page/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Google</title>Google review form' }));
    const c = await ctx.newPage();
    await c.goto(`/r/${me.slug}`);
    await expect(c.getByRole('heading', { name: 'Leave a review for Test Member Studio' })).toBeVisible();
    await c.getByRole('button', { name: 'Next: see my review' }).click();
    await expect(c.getByText('Answer at least one question first.')).toBeVisible();
    await c.getByLabel('What did you come to us for?').fill('Family photos');
    await c.getByLabel('How did it go? What stood out, good or bad?').fill('Relaxed and fun, a bit late starting');
    await c.getByRole('button', { name: 'Next: see my review' }).click();
    await expect(c.getByText('Choose a star rating first.')).toBeVisible();
    await c.getByRole('radio', { name: '2 stars' }).click();
    await c.getByRole('button', { name: 'Next: see my review' }).click();
    await expect(c.getByLabel('Edit anything you like')).toHaveValue('Family photos. Relaxed and fun, a bit late starting.');
    // No AI keys in the test stack: no Tidy up button, and the client carries on with their own words.
    await expect(c.getByRole('button', { name: /Tidy up/ })).toHaveCount(0);
    // Same Google button whatever the rating.
    const [google] = await Promise.all([c.waitForEvent('popup'), c.getByRole('button', { name: 'Copy and open Google' }).click()]);
    await google.waitForURL('https://g.page/r/CbTest123/review');
    await expect(c.getByText('Google opened in a new tab. Three steps there:')).toBeVisible();
    expect(await c.evaluate(() => navigator.clipboard.readText())).toBe('Family photos. Relaxed and fun, a bit late starting.');
    await expect
      .poll(async () => (await db<{ taps: Record<string, number> }>(`member_pages?profile_id=eq.${me.id}&kind=eq.review&select=taps`))[0]?.taps?.google)
      .toBe(1);
    await expectAccessible(c);
    await ctx.close();
  });

  test('PDF toolkit: merges two PDFs in the browser', async ({ page }) => {
    await login(page, users.member, undefined, '/tools/pdf');
    await expect(page.getByRole('tab', { name: 'Merge' })).toHaveAttribute('aria-selected', 'true');
    const pdf = await twoPagePdf();
    await page.getByLabel('Choose two or more PDFs').setInputFiles([
      { name: 'one.pdf', mimeType: 'application/pdf', buffer: pdf },
      { name: 'two.pdf', mimeType: 'application/pdf', buffer: pdf },
    ]);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Merge and download' }).click()]);
    expect(download.suggestedFilename()).toBe('one-merged.pdf');
    await expect(page.getByText(/Merged 2 files/)).toBeVisible();
    for (const tab of ['Split or pick pages', 'Make smaller', 'Photos to PDF', 'Rotate', 'Sign']) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
    }
    await expectAccessible(page);
  });

  test('AI helpers: listed, checked, and say they are not switched on without keys', async ({ page }) => {
    await login(page, users.member, undefined, '/tools/ai');
    await expect(page.getByText(/The AI helpers aren’t switched on yet/)).toBeVisible();
    await page.getByRole('link', { name: /Email reply helper/ }).click();
    await page.getByRole('button', { name: 'Write a draft' }).click();
    await expect(page.getByText('Fill in “The email you received”')).toBeVisible();
    await page.getByLabel('The email you received').fill('Can you come Tuesday?');
    await page.getByRole('button', { name: 'Write a draft' }).click();
    await expect(page.getByRole('status').filter({ hasText: /aren’t switched on yet/ })).toBeVisible();
    await expectAccessible(page);
  });

  test('past-due kit: add an invoice, follow the ladder, record a payment, evidence pack @responsive', async ({ page }) => {
    await login(page, users.member, undefined, '/tools/past-due');
    await page.getByLabel(/Client’s name/).fill('Sam Example');
    await page.getByLabel(/What the work was/).fill('Headshots');
    await page.getByLabel(/Invoice total/).fill('abc');
    await page.getByLabel(/Date it was due/).fill('2026-11-01');
    await page.getByRole('button', { name: 'Add and start the ladder' }).click();
    await expect(page.getByText('Enter the amount, like 450 or 1,250.00')).toBeVisible();
    await page.getByLabel(/Invoice total/).fill('450');
    await page.getByLabel('Client’s email').fill('sam@example.test');
    await page.getByRole('button', { name: 'Add and start the ladder' }).click();
    await expect(page.getByRole('heading', { name: 'Sam Example', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Next: Friendly reminder' })).toBeVisible();
    await expect(page.getByText(/A friendly reminder that \$450\.00 for Headshots was due on November 1, 2026/)).toBeVisible();
    // The ready message must be readable (2026-12-10: it was dark text on a dark box).
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Sent by email' }).click();
    await expect(page.getByRole('heading', { name: 'Next: Second friendly reminder' })).toBeVisible();
    await expect(page.getByText(/one reminder a week/)).toBeVisible();
    const [pack] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the evidence pack (PDF)' }).click()]);
    expect(pack.suggestedFilename()).toBe('payment-record-Sam-Example.pdf');
    await page.getByLabel('Amount ($)').fill('450');
    await page.getByRole('button', { name: 'Record it' }).click();
    await expect(page.getByText('Paid', { exact: true })).toBeVisible();
    await expect(page.getByText(/Payment received: \$450\.00/)).toBeVisible();
    await expectAccessible(page);
    // Nobody else can open it, admins included.
    const [debt] = await db<{ id: string }>(`member_debts?profile_id=eq.${me.id}&select=id`);
    await page.context().clearCookies();
    await login(page, users.admin, undefined, `/tools/past-due/${debt!.id}`);
    await expect(page.getByRole('heading', { name: 'Sam Example' })).toHaveCount(0);
  });
});

test('signed-out visitors get "not found" for a page that does not exist', async ({ page }: { page: Page }) => {
  const res = await page.goto('/l/no-such-member');
  expect(res?.status()).toBeLessThan(500);
  await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible();
});
