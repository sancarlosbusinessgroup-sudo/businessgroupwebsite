import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-05: "Forward" on every guest (the step's decision in a pop-up, then the email option), the Final Vote
// column, an update email to the Membership Committee at every step, application forms kept from paper or PDF (the
// Final Vote then makes the member account), and a 30-day deadline with a reminder every Monday.

const BREVO = 'http://127.0.0.1:54327';
type Sent = { subject: string; htmlContent: string; textContent: string };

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

/** The seeded Membership Committee member (Priya Raman) and her email. */
async function committeeEmail() {
  const [l] = await rest(`leadership?role=eq.Membership%20Committee&select=profile_id`);
  const [c] = await rest(`member_contacts?profile_id=eq.${l!.profile_id as string}&select=email`);
  return c!.email as string;
}

test('Forward through every step: decision pop-ups, the email options, committee updates, a paper application, the Final Vote', async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const email = `forward.${stamp}@example.org`;
  const name = `Fern Forward${stamp}`;
  const committee = await committeeEmail();
  const [g] = await rest('guest_requests', 'POST', {
    first_name: 'Fern',
    last_name: `Forward${stamp}`,
    email,
    phone: '650-555-0123',
    business_name: 'Forward Florals',
  });
  const key = await serviceKey();
  try {
    await login(page, users.admin, undefined, '/admin/guests');
    const row = page.getByRole('table', { name: 'Guest invite requests, one column per step' }).getByRole('row').filter({ hasText: name });
    const forward = () => row.getByRole('button', { name: new RegExp(`^Forward: .+ \\(${name}\\)$`) });

    // 1. Accept or Reject.
    await expect(forward()).toHaveText(/^Forward: accept or reject →/);
    await forward().click();
    await expectAccessible(page);
    await page.getByRole('dialog', { name: 'Accept or reject Fern?' }).getByRole('button', { name: 'Accept' }).click();
    await page.getByRole('dialog', { name: 'Send the Zoom link email to Fern?' }).getByRole('button', { name: 'Not now' }).click();
    const [accepted] = await emailsTo(committee, new RegExp(`^Guest update: ${name}, Zoom Link$`));
    expect(accepted?.textContent).toContain('Accepted for a visit.');
    expect(accepted?.textContent).toContain('By: Ada Admin');
    // Guests get no committee updates.
    expect(await emailsTo(email, /^Guest update/, 500)).toHaveLength(0);

    // 2. Zoom Link → First Zoom Done → the application form email.
    await page.reload();
    await forward().click();
    await page.getByRole('dialog', { name: 'Has Fern joined their first Zoom?' }).getByRole('button', { name: 'Yes, First Zoom Done' }).click();
    await page.getByRole('dialog', { name: 'Email the application form to Fern?' }).getByRole('button', { name: 'Send email' }).click();
    expect(await emailsTo(email, /^You're invited to apply/)).toHaveLength(1);
    expect(await emailsTo(committee, new RegExp(`^Guest update: ${name}, Application Form$`))).not.toHaveLength(0);

    // 3. The form came back as a PDF: the answers are stored, then Forward → "Yes, it came back" → the "received" email.
    await rest('guest_applications', 'POST', {
      guest_id: g!.id,
      years_in_business: '4 years',
      product_service: 'Wedding and event flowers',
      signature_name: 'Fern Forward',
      source: 'email',
      references: [{ name: 'Rita Reference', phone: '650-555-0111' }],
    });
    await page.reload();
    await forward().click();
    await page.getByRole('dialog', { name: 'Has Fern’s application form come back?' }).getByRole('button', { name: 'Yes, it came back' }).click();
    await page.getByRole('dialog', { name: 'Email Fern that their application was received?' }).getByRole('button', { name: 'Send email' }).click();
    expect(await emailsTo(email, /^We received your Bay Area Referral Partners application/)).toHaveLength(1);
    await page.reload();
    await expect(row.getByText('Application returned')).toBeVisible();
    await row.getByText(`See application of ${name}`).click();
    await expect(row).toContainText('Wedding and event flowers');
    await expect(row).toContainText('As a PDF by email');

    // 4. Start the interviews: offered the panel scheduler (Cancel = not now).
    await forward().click();
    await page.getByRole('dialog', { name: 'Start Fern’s interviews?' }).getByRole('button', { name: 'Move to Interviews' }).click();
    await page.getByRole('dialog', { name: 'Schedule Fern’s panel interview' }).getByRole('button', { name: 'Cancel' }).click();
    await page.reload();
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 4 of 6: Interviews');

    // 5. Interviews done → the Final Vote pop-up: Approve + Confirm → the "membership approved" email.
    await forward().click();
    await page.getByRole('dialog', { name: 'Are Fern’s interviews done?' }).getByRole('button', { name: 'Yes, on to the Final Vote' }).click();
    const voteDialog = page.getByRole('dialog', { name: 'Final Vote for Fern' });
    await voteDialog.getByLabel(`Final Vote for ${name}`).selectOption('approve');
    await voteDialog.getByRole('button', { name: `Confirm the Final Vote for ${name}` }).click();
    await page.getByRole('dialog', { name: 'Email Fern that their membership is approved?' }).getByRole('button', { name: 'Send email' }).click();
    const [approved] = await emailsTo(email, /^Your membership is approved, Fern!/);
    // Their account was made at the vote, so they choose a password first.
    expect(approved?.htmlContent).toContain('/forgot-password');
    expect(approved?.textContent).toContain('choose your password');
    const [contact] = await rest(`member_contacts?email=eq.${encodeURIComponent(email)}&select=profile_id`);
    const pid = contact!.profile_id as string;
    expect((await rest(`profiles?id=eq.${pid}&select=status`))[0]?.status).toBe('approved');
    // The paper answers became their member application.
    expect((await rest(`member_applications?profile_id=eq.${pid}&select=product_service`))[0]?.product_service).toBe('Wedding and event flowers');
    const [vote] = await emailsTo(committee, new RegExp(`^Guest update: ${name}, Membership Approved$`));
    expect(vote?.textContent).toContain('Final Vote: APPROVED.');
    await page.reload();
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Member');
    await expect(forward()).toHaveCount(0);
  } finally {
    const [c] = await rest(`member_contacts?email=eq.${encodeURIComponent(email)}&select=profile_id`);
    if (c) await fetch(`${STACK}/auth/v1/admin/users/${c.profile_id as string}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } });
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});

test('application form: a reminder every Monday for 30 days, then one note to the committee', async ({ request }) => {
  const stamp = Date.now();
  const email = `monday.${stamp}@example.org`;
  const committee = await committeeEmail();
  const [g] = await rest('guest_requests', 'POST', { first_name: 'Monty', last_name: `Monday${stamp}`, email });
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { status: 'visited', pipeline_stage: 'send_application' });
  // The form went out on Thursday, March 4, 2027: due Saturday, April 3.
  await rest('email_log', 'POST', { kind: 'apply_invite', dedupe_key: `${g!.id}:2027-03-04`, recipient: email, status: 'sent', created_at: '2027-03-04T18:00:00Z' });
  const auth = { authorization: 'Bearer local-cron-secret' };
  try {
    // Tuesday: nothing. Monday: the reminder, once even if the job runs twice.
    await request.get('/api/cron/daily?now=2027-03-09T15:00:00Z', { headers: auth });
    expect(await emailsTo(email, /^Reminder: your Bay Area Referral Partners application form/, 1000)).toHaveLength(0);
    const monday = await (await request.get('/api/cron/daily?now=2027-03-08T15:00:00Z', { headers: auth })).json();
    expect(monday.applicationReminders).toBeGreaterThanOrEqual(1);
    await request.get('/api/cron/daily?now=2027-03-08T16:00:00Z', { headers: auth });
    const reminders = await emailsTo(email, /^Reminder: your Bay Area Referral Partners application form/);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.textContent).toContain('Apr 3, 2027');
    expect(reminders[0]?.htmlContent).toContain(`/join?invite=${g!.id}`);

    // After the 30 days: no reminder; the committee is told once.
    const after = await (await request.get('/api/cron/daily?now=2027-04-05T15:00:00Z', { headers: auth })).json();
    expect(after.applicationDeadlines).toBe(1);
    expect(await emailsTo(email, /^Reminder:/)).toHaveLength(1);
    const [note] = await emailsTo(committee, new RegExp(`^Guest update: Monty Monday${stamp}, Application Form$`));
    expect(note?.textContent).toContain('The 30 days to send back the application form ended on Apr 3, 2027');
    const again = await (await request.get('/api/cron/daily?now=2027-04-06T15:00:00Z', { headers: auth })).json();
    expect(again.applicationDeadlines).toBe(0);
  } finally {
    await rest(`email_log?dedupe_key=like.${g!.id}*`, 'DELETE');
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});
