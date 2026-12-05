import { expect, test } from '@playwright/test';
import { expectAccessible, login, users } from './support';

// Admin → Email Blast (owner, 2026-12-05): admins write a custom email in the site's design, preview it, send a test to
// themselves, then send it to a group after a confirm. The local Brevo stand-in (54327) records what was sent.
const BREVO = 'http://127.0.0.1:54327';
type Sent = {
  subject: string;
  htmlContent: string;
  textContent: string;
  to: { email: string }[];
  sender?: { name?: string; email?: string };
  replyTo?: { email: string; name?: string };
  at: number;
};

async function sentTo(to: string, subject: string): Promise<Sent[]> {
  const all = (await (await fetch(`${BREVO}/emails?to=${encodeURIComponent(to)}`)).json()) as Sent[];
  return all.filter((m) => m.subject === subject);
}

test.describe.configure({ mode: 'serial' });

test.describe('email blast', () => {
  test('admin previews, tests and sends to picked members only; Sent emails lists it', async ({ page }) => {
    const subject = `Holiday mixer ${Date.now()}`;
    await login(page, users.admin, undefined, '/admin/email');
    await expect(page.getByRole('heading', { name: 'Email Blast', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Email Blast' })).toHaveAttribute('aria-current', 'page');

    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByLabel('Subject').fill(subject);
    await page.getByLabel('Message').fill('Join us on **Dec 18**.\n\n## Bring\n- Business cards\n- A friend\n\nQuestions: https://example.com/faq');
    await page.getByLabel('Button text (optional)').fill('RSVP');
    await page.getByLabel('Button link').fill('/events');

    // Live preview in the site's email design, with the admin's own first name.
    const frame = page.frameLocator('iframe[title="Email preview"]');
    await expect(frame.getByRole('heading', { name: subject })).toBeVisible();
    await expect(frame.getByText('Hi Ada,')).toBeVisible();
    await expect(frame.locator('strong', { hasText: 'Dec 18' })).toBeVisible();
    await expect(frame.getByRole('listitem').filter({ hasText: 'A friend' })).toBeVisible();
    await expect(frame.getByRole('link', { name: 'RSVP' })).toHaveAttribute('href', 'http://localhost:3000/events');
    await expect(frame.getByRole('link', { name: 'https://example.com/faq' })).toBeVisible();

    // A test goes to the admin only.
    await page.getByRole('button', { name: 'Send me a test' }).click();
    await expect(page.getByText(`Test sent to ${users.admin}`)).toBeVisible();
    await expect.poll(async () => (await sentTo(users.admin, `[Test] ${subject}`)).length).toBe(1);
    expect(await sentTo(users.member, `[Test] ${subject}`)).toHaveLength(0);

    // Pick one member, confirm, send.
    await page.getByLabel('Only the members I pick').check();
    await page.getByLabel('Find a member').fill('Morgan');
    await page.getByRole('checkbox', { name: /Morgan Member/ }).check();
    await expectAccessible(page, ['iframe[title="Email preview"]']);
    await page.getByRole('button', { name: 'Send email' }).click();
    await expect(page.getByText(/Goes to 1 person/)).toBeVisible();
    await page.getByRole('button', { name: 'Yes, send to 1 person' }).click();
    await expect(page.getByText('Sent to 1 person.')).toBeVisible();

    await expect.poll(async () => (await sentTo(users.member, subject)).length).toBe(1);
    const [mail] = await sentTo(users.member, subject);
    expect(mail?.htmlContent).toContain('Hi Morgan,');
    expect(mail?.htmlContent).toContain('barp-logo-mark.png');
    // From Bay Area Referral Partners, not the admin (owner, 2026-12-05); replies still reach the admin.
    expect(mail?.sender?.name).toBe('Bay Area Referral Partners');
    expect(mail?.htmlContent).toContain('Warm regards,<br><strong>Bay Area Referral Partners</strong>');
    expect(mail?.htmlContent).not.toContain('Ada Admin');
    expect(mail?.replyTo).toEqual({ email: users.admin, name: 'Bay Area Referral Partners' });
    expect(await sentTo(users.member2, subject)).toHaveLength(0);

    // The form is empty again and the email is in the history.
    await expect(page.getByLabel('Subject')).toHaveValue('');
    const sent = page.getByRole('region', { name: 'Sent emails' }).getByRole('listitem').filter({ hasText: subject });
    await expect(sent).toBeVisible();
    await expect(sent.getByText('Sent 1 of 1')).toBeVisible();
    await expect(sent.getByText(/by Ada Admin · Only the members I pick/)).toBeVisible();

    // "Use again" fills the form with the old email.
    await sent.getByRole('link', { name: 'Use again' }).click();
    await expect(page.getByLabel('Subject')).toHaveValue(subject);
    await expect(page.getByLabel('Only the members I pick')).toBeChecked();
  });

  test('nothing goes out without the confirm, and an empty message is refused', async ({ page }) => {
    await login(page, users.admin, undefined, '/admin/email');
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByRole('button', { name: 'Send email' })).toBeDisabled();
    await page.getByLabel('Subject').fill('Only a subject');
    await expect(page.getByRole('button', { name: 'Send email' })).toBeDisabled();
    await page.getByLabel('Management Team (admins)').check();
    await page.getByLabel('Message').fill('Hello team');
    await page.getByRole('button', { name: 'Send email' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Send email' })).toBeVisible();
    expect(await sentTo(users.admin, 'Only a subject')).toHaveLength(0);
    await page.getByRole('button', { name: 'Clear' }).click();
  });

  test('members cannot open Email Blast @responsive', async ({ page }) => {
    await login(page, users.member, undefined, '/admin/email');
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
