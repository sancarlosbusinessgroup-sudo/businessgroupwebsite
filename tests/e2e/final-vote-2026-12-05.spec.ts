import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-09: the Final Vote is now "Voting", followed by the Membership Approval (Approve membership).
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

    // 4. Owner, 2026-12-08: Forward opens the Background Check (every item ticked here in the database first).
    const adminId = (await rest(`member_contacts?email=eq.${users.admin}&select=profile_id`))[0]!.profile_id as string;
    for (const item of ['website', 'linkedin', 'google', 'yelp', 'bbb', 'registered', 'licenses', 'years'])
      await rest('guest_background_checks', 'POST', { guest_id: g!.id, item, checked_by: adminId });
    await page.reload();
    await expect(forward()).toHaveText(/^Forward: Background Check →/);
    await forward().click();
    const bg = page.getByRole('dialog', { name: `Background Check: ${name}` });
    await expect(bg).toContainText('Checked 8 of 8');
    await bg.getByLabel('Approve or Disapprove').selectOption('approve');
    await bg.getByRole('button', { name: 'Confirm the Background Check decision' }).click();
    // Owner, 2026-12-10: the Background Check and the Interviews run at the same time; Voting waits for both.
    await expect(page.getByRole('status').filter({ hasText: 'Background Check approved. Voting opens once two interviews are approved.' })).toBeVisible();
    // The "form came back" update has the same step in its subject now, so wait for the approval's own update.
    const approvedUpdate = async () =>
      (await emailsTo(committee, new RegExp(`^Guest update: ${name}, Background Check and Interviews$`))).find((e) =>
        e.textContent.includes('Background Check: APPROVED.'),
      );
    await expect.poll(approvedUpdate).toBeTruthy();
    const checked = await approvedUpdate();
    expect(checked?.textContent).toContain('Background Check: APPROVED.');
    // Emails about interviews link to the Interview Guidelines.
    expect(checked?.htmlContent).toContain('/interview-guidelines');
    await page.reload();
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 5 of 7: Interviews');

    // 5. Two interviews done and approved (written here), then Forward → the Voting pop-up ("Final Vote" until 2026-12-09). The test admin joins the
    //    Management list; the other voters' votes are written first, so the admin's vote decides.
    // Owner, 2026-12-11: only the people set to vote do (the test admin and Avery here), and all must approve.
    const [added] = await rest('leadership', 'POST', { name: 'Ada Admin', role: 'Test voter', sort_order: 99, profile_id: adminId, guest_vote: 'voter' });
    const avery = '00000000-0000-4000-8000-000000000001';
    await rest(`leadership?profile_id=eq.${avery}`, 'PATCH', { guest_vote: 'voter' });
    try {
      const leaders = await rest('leadership?select=profile_id,profile:profiles(role,status)&profile_id=not.is.null');
      const voters = [...new Set(leaders.filter((l) => (l.profile as { role: string } | null)?.role === 'admin').map((l) => l.profile_id as string))];
      const now = new Date().toISOString();
      for (const [n, id] of voters.slice(0, 2).entries())
        await rest('guest_interviews', 'POST', { guest_id: g!.id, seat: n + 1, interviewer_id: id, done_at: now, decision: 'approve', decided_at: now });
      await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { one_on_ones_done_at: now });
      const committee3 = (await rest('leadership?select=profile_id&guest_vote=eq.voter')).map((l) => l.profile_id as string);
      for (const v of committee3.filter((x) => x !== adminId))
        await rest('guest_final_votes', 'POST', { guest_id: g!.id, voter_id: v, seat_id: v, vote: 'approve' });
      await page.reload();
      await expect(forward()).toHaveText(/^Forward: Voting →/);
      await forward().click();
      const voteDialog = page.getByRole('dialog', { name: `Voting: ${name}` });
      await voteDialog.getByLabel('Your vote').selectOption('approve');
      await voteDialog.getByRole('button', { name: `Confirm my vote for ${name}` }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Your vote decided it: approved.' })).toBeVisible();
      const [voted] = await emailsTo(committee, new RegExp(`^Guest update: ${name}, Membership Approval$`));
      expect(voted?.textContent).toContain('Voting: APPROVED by all of the Membership Committee.');
      await voteDialog.getByRole('button', { name: 'Close' }).click();
      // Owner, 2026-12-09: then the Membership Approval, where someone presses Approve membership.
      await page.reload();
      await expect(forward()).toHaveText(/^Forward: Approve membership →/);
      await forward().click();
      await page.getByRole('dialog', { name: 'Approve Fern’s membership?' }).getByRole('button', { name: 'Approve membership' }).click();
      await page.getByRole('dialog', { name: 'Email Fern that their membership is approved?' }).getByRole('button', { name: 'Send email' }).click();
      await page.getByRole('dialog', { name: 'Email all members to welcome Fern?' }).getByRole('button', { name: 'Not now' }).click();
    } finally {
      await rest(`leadership?id=eq.${added!.id}`, 'DELETE');
      await rest(`leadership?profile_id=eq.${avery}`, 'PATCH', { guest_vote: null });
    }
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
    expect(vote?.textContent).toContain('Membership APPROVED. They are now a member.');
    await page.reload();
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Member');
    await expect(forward()).toHaveCount(0);
  } finally {
    const [c] = await rest(`member_contacts?email=eq.${encodeURIComponent(email)}&select=profile_id`);
    if (c)
      await fetch(`${STACK}/auth/v1/admin/users/${c.profile_id as string}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } });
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
  await rest('email_log', 'POST', {
    kind: 'apply_invite',
    dedupe_key: `${g!.id}:2027-03-04`,
    recipient: email,
    status: 'sent',
    created_at: '2027-03-04T18:00:00Z',
  });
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
