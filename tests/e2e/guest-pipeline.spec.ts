import { expect, test } from '@playwright/test';
import { PASSWORD, STACK, expectAccessible, login, serviceKey, users } from './support';

// Guest invite requests on Admin (owner, 2026-10-24; reworked 2026-11-25): the five guest steps as columns, every email
// confirmed in a pop-up, the panel interview scheduler, membership approval and its undo, and adding a guest by hand.
// Owner, 2026-12-05: the fourth column is "Interviews", with three interviewers (dropdown, Interview Done, Approve or
// Disapprove + Confirm). Later that day: a sixth column, "Final Vote" (Approve / Disapprove + Confirm), takes over the
// decision from "Membership Approved", which now only shows the result; First Zoom Done asks about the form email.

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

// Owner, 2026-11-25: the guest list has the board's five steps as columns, contact details under the name, a progress
// bar, and every email waits for a confirm in a pop-up.
test('guest row: six steps, details under the name, each email confirmed in a pop-up, panel interview, approve, undo', async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const email = `pipeline.${stamp}@example.org`;
  const [m] = await rest('meetings', 'POST', {
    slug: `pipeline-${stamp}`,
    title: 'Pipeline test meeting',
    category: 'Networking',
    starts_at: '2027-04-05T15:15:00Z',
    ends_at: '2027-04-05T16:30:00Z',
  });
  await rest('meeting_links', 'POST', { meeting_id: m?.id, join_url: 'https://zoom.example.test/j/777?pwd=guest', passcode: '246810' });
  const [g] = await rest('guest_requests', 'POST', {
    first_name: 'Paula',
    last_name: 'Pipeline',
    email,
    phone: '650-555-0199',
    business_name: 'Pipeline Plumbing',
    invited_by_text: 'Morgan Member',
    meeting_id: m?.id,
  });
  const key = await serviceKey();
  let userId: string | undefined;
  try {
    await login(page, users.admin, undefined, '/admin/guests');
    const table = page.getByRole('table', { name: 'Guest invite requests, one column per step' });
    for (const h of ['Guest', 'Accept or Reject', 'Zoom Link', 'Application Form', 'Interviews', 'Membership Approved', 'Final Vote'])
      await expect(table.getByRole('columnheader', { name: h, exact: true })).toBeVisible();
    for (const h of ['Email', 'Phone', 'Invited by', 'Requested', 'Panel Interview'])
      await expect(table.getByRole('columnheader', { name: h, exact: true })).toHaveCount(0);
    const row = table.getByRole('row').filter({ hasText: 'Paula Pipeline' });
    await expect(row.getByRole('progressbar', { name: 'Paula Pipeline: progress' })).toHaveAttribute('aria-valuetext', 'Step 1 of 6: Accept or Reject');
    await row.getByText('Details', { exact: true }).click();
    await expect(row).toContainText('Phone: 650-555-0199');
    await expect(row).toContainText('Invited by: Morgan Member');
    await expectAccessible(page);

    // Accept → pop-up → Send email: the Zoom link goes out only now.
    await row.getByRole('button', { name: 'Accept Paula Pipeline' }).click();
    await page.getByRole('dialog', { name: 'Send the Zoom link email to Paula?' }).getByRole('button', { name: 'Send email' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Zoom link sent.' })).toBeVisible();
    const [zoom] = await emailsTo(email, /^Your Zoom link for Bay Area Referral Partners/);
    expect(zoom?.htmlContent).toContain('href="https://zoom.example.test/j/777?pwd=guest"');
    await page.reload();
    // The sender's name follows the date (owner, 2026-12-04).
    await expect(row.getByText(/^Link sent .+ by Ada Admin$/)).toBeVisible();

    // First Zoom Done, then the pop-up asks about the application form email (owner, 2026-12-05). Not now leaves a
    // reminder; Send Form asks again.
    await row.getByRole('button', { name: 'First Zoom Done for Paula Pipeline' }).click();
    await page.getByRole('dialog', { name: 'Email the application form to Paula?' }).getByRole('button', { name: 'Not now' }).click();
    await expect(row.getByText('Application form not sent yet.')).toBeVisible();
    await row.getByRole('button', { name: 'Send Form to Paula Pipeline' }).click();
    await page.getByRole('dialog', { name: 'Email the application form to Paula?' }).getByRole('button', { name: 'Send email' }).click();
    const [invite] = await emailsTo(email, /^You're invited to apply/);
    // 30 days to send it back (owner, 2026-12-05).
    expect(invite?.textContent).toMatch(/Please send it back by \w{3} \d{1,2}, \d{4} \(30 days from today\)/);
    await page.reload();
    await expect(row.getByText(/^Form sent /)).toBeVisible();
    await expect(row.getByText(/^Due .+ · reminder every Monday$/)).toBeVisible();

    // The guest applies (a pending account with the same email).
    const res = await fetch(`${STACK}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: { first_name: 'Paula', last_name: 'Pipeline', business_name: 'Pipeline Plumbing', agreed_commitments: 'true' },
      }),
    });
    userId = ((await res.json()) as { id: string }).id;
    const existing = await rest(`member_applications?profile_id=eq.${userId}&select=profile_id`);
    if (!existing.length)
      await rest('member_applications', 'POST', { profile_id: userId, product_service: 'Plumbing', signature_name: 'Paula Pipeline', years_in_business: '5' });
    await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { status: 'applied' });
    await page.reload();
    await expect(row.getByText('Application returned')).toBeVisible();
    await row.getByRole('link', { name: 'See application of Paula Pipeline' }).click();
    await expect(page).toHaveURL(new RegExp(`#application-${userId}$`));

    // Schedule the panel interview: the test admin plus two others from Management.
    const leaders = await rest('leadership?select=profile_id&profile_id=not.is.null');
    const adminId = (await rest(`member_contacts?email=eq.${users.admin}&select=profile_id`))[0]!.profile_id as string;
    const others = leaders.map((l) => l.profile_id as string).filter((x) => x !== adminId);
    const promoted = others.slice(0, 2);
    for (const id of promoted) await rest(`profiles?id=eq.${id}`, 'PATCH', { role: 'admin' });
    const addedLeader = await rest('leadership', 'POST', { name: 'Ada Admin', role: 'Test panelist', sort_order: 99, profile_id: adminId });
    try {
      await page.reload();
      await row.getByRole('button', { name: 'Schedule Panel Interview for Paula Pipeline' }).click();
      const sched = page.getByRole('dialog', { name: 'Schedule Paula’s panel interview' });
      await sched.getByLabel('Panelist 1').selectOption(adminId);
      await sched.getByLabel('Panelist 2').selectOption(promoted[0]!);
      await sched.getByLabel('Panelist 3').selectOption(promoted[1]!);
      await sched.getByLabel('Time option 1').fill('2027-03-02T10:00');
      await sched.getByLabel('Time option 2').fill('2027-03-03T11:30');
      await sched.getByRole('button', { name: 'Remove time option 3' }).click();
      await sched.getByRole('button', { name: 'Start scheduling' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Panel interview started.' })).toBeVisible();
      await page.reload();
      await expect(row).toContainText('Choosing a time · 0 of 3 answered');
      await expect(row.getByRole('progressbar', { name: 'Paula Pipeline: progress' })).toHaveAttribute('aria-valuetext', 'Step 4 of 6: Interviews');
      // The three panelists are the three interviewers.
      await expect(row.getByLabel('Interviewer 1 for Paula Pipeline')).toHaveValue(adminId);
      await expect(row.getByLabel('Interviewer 2 for Paula Pipeline')).toHaveValue(promoted[0]!);
      await expect(row.getByLabel('Interviewer 3 for Paula Pipeline')).toHaveValue(promoted[1]!);

      // The interview page: answer as a panelist, confirm, then confirm the email.
      await row.getByRole('link', { name: /Open the scheduler for Paula Pipeline/ }).click();
      await expect(page.getByRole('heading', { name: 'Panel interview: Paula Pipeline' })).toBeVisible();
      await page.getByRole('group', { name: 'Can you make Tue, Mar 2, 10:00 AM?' }).getByRole('button', { name: 'Yes' }).click();
      await expect(page.getByRole('group', { name: 'Can you make Tue, Mar 2, 10:00 AM?' }).getByRole('button', { name: 'Yes' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expectAccessible(page);
      await page.getByRole('button', { name: 'Confirm this time (Tue, Mar 2, 10:00 AM)' }).click();
      const mailAsk = page.getByRole('dialog', { name: 'Email Paula the interview time?' });
      await expect(mailAsk.getByRole('checkbox', { name: 'Also email the three panelists the confirmed time' })).toBeChecked();
      await mailAsk.getByRole('button', { name: 'Not now' }).click();
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Set for Tue, Mar 2, 10:00 AM' })).toBeVisible();
      expect(await emailsTo(email, /^Your membership interview/, 1500)).toHaveLength(0);
      await page.getByRole('button', { name: 'Email Paula the time' }).click();
      await page.getByRole('dialog', { name: 'Email Paula the interview time?' }).getByRole('button', { name: 'Send email' }).click();
      const [iv] = await emailsTo(email, /^Your membership interview with Bay Area Referral Partners/);
      expect(iv?.textContent).toContain('Tue, Mar 2, 10:00 AM');

      // Back on the list: each interviewer's interview is marked done, then the membership is approved; the welcome
      // email waits for its pop-up.
      await page.goto('/admin/guests#guests');
      await expect(row.getByText('Interviews done: 0 of 3')).toBeVisible();
      for (const n of [1, 2, 3]) {
        await row.getByRole('button', { name: `Interview Done (interviewer ${n} of Paula Pipeline)` }).click();
        await expect(page.getByRole('status').filter({ hasText: n === 3 ? 'All three interviews are done.' : 'Interview done.' })).toBeVisible();
        if (n < 3) await expect(row.getByText(`Interviews done: ${n} of 3`)).toBeVisible();
      }
      await expect(row.getByText('All three interviews done')).toBeVisible();
      // The Final Vote (owner, 2026-12-05): Membership Approved has no buttons; the vote is a dropdown + Confirm.
      await page.reload();
      await expect(row.getByRole('progressbar', { name: 'Paula Pipeline: progress' })).toHaveAttribute('aria-valuetext', 'Step 6 of 6: Final Vote');
      await expect(row.getByRole('button', { name: 'Approve membership of Paula Pipeline' })).toHaveCount(0);
      await expect(row.getByText('After the Final Vote')).toBeVisible();
      const vote = row.getByLabel('Final Vote for Paula Pipeline');
      await expect(row.getByRole('button', { name: 'Confirm the Final Vote for Paula Pipeline' })).toBeDisabled();
      await vote.selectOption('approve');
      await row.getByRole('button', { name: 'Confirm the Final Vote for Paula Pipeline' }).click();
      await page.getByRole('dialog', { name: 'Email Paula that their membership is approved?' }).getByRole('button', { name: 'Not now' }).click();
      await page.reload();
      expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('approved');
      expect(await emailsTo(email, /^Your membership is approved/, 1500)).toHaveLength(0);
      await expect(row.getByText('Approval email not sent yet.')).toBeVisible();
      await expect(row.getByRole('progressbar', { name: 'Paula Pipeline: progress' })).toHaveAttribute('aria-valuetext', 'Member');

      // Undo the approval (confirmed): back to pending at the Final Vote; approve again and send the email.
      await row.getByRole('button', { name: /^↩ Undo: back to Final Vote/ }).click();
      await page.getByRole('dialog', { name: 'Undo: take back Paula’s membership approval?' }).getByRole('button', { name: 'Undo approval' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Moved back to Final Vote.' })).toBeVisible();
      expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('pending');
      await page.reload();
      await row.getByLabel('Final Vote for Paula Pipeline').selectOption('approve');
      await row.getByRole('button', { name: 'Confirm the Final Vote for Paula Pipeline' }).click();
      await page.getByRole('dialog', { name: 'Email Paula that their membership is approved?' }).getByRole('button', { name: 'Send email' }).click();
      const [approved] = await emailsTo(email, /^Your membership is approved, Paula!/);
      // She applied online: she logs in with her own password (no "choose a password" step).
      expect(approved?.textContent).toContain('Log in with the email and password you used to apply.');
      await page.reload();
      await expect(row.getByText(/^Approval email sent /)).toBeVisible();
    } finally {
      for (const id of promoted) await rest(`profiles?id=eq.${id}`, 'PATCH', { role: 'member' });
      await rest(`leadership?id=eq.${addedLeader[0]!.id}`, 'DELETE');
    }
  } finally {
    if (userId) await fetch(`${STACK}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } });
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
    await rest(`meetings?id=eq.${m?.id}`, 'DELETE');
  }
});

// Owner, 2026-12-05: the Interviews column has three interviewers. Each has a dropdown of everyone on the Management
// list, an Interview Done button, and Approve or Disapprove in a dropdown with a Confirm button.
test('Interviews: three interviewers from Management, Interview Done, then Approve or Disapprove with Confirm', async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const name = `Ivy Interviews${stamp}`;
  const [g] = await rest('guest_requests', 'POST', { first_name: 'Ivy', last_name: `Interviews${stamp}`, email: `interviews.${stamp}@example.org` });
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { status: 'applied', pipeline_stage: 'application_done' });
  const leaders = await rest('leadership?select=name,profile_id,sort_order,profile:profiles(first_name,last_name)&profile_id=not.is.null&order=sort_order');
  const people = [...new Map(leaders.map((l) => [l.profile_id as string, l.profile as { first_name: string; last_name: string }])).entries()].map(
    ([id, p]) => ({ id, name: `${p.first_name} ${p.last_name}` }),
  );
  expect(people.length).toBeGreaterThanOrEqual(3);
  const [a, b, c] = people as [(typeof people)[number], (typeof people)[number], (typeof people)[number]];
  const seats = () => rest(`guest_interviews?guest_id=eq.${g?.id}&select=seat,interviewer_id,done_at,decision&order=seat`);
  try {
    await login(page, users.admin, undefined, '/admin/guests#guests');
    const row = page.getByRole('table', { name: 'Guest invite requests, one column per step' }).getByRole('row').filter({ hasText: name });
    const said = (text: string | RegExp) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();
    for (const n of [1, 2, 3]) await expect(row.getByRole('group', { name: `Interviewer ${n}`, exact: true })).toBeVisible();
    await expect(row.getByText('Interviews done: 0 of 3')).toBeVisible();

    // The dropdown lists everyone on the Management list, in the list's order.
    const pick1 = row.getByLabel(`Interviewer 1 for ${name}`);
    await expect(pick1.getByRole('option')).toHaveText(['Choose…', ...people.map((p) => p.name)]);
    // Nothing can be marked before an interviewer is chosen, or decided before the interview is done.
    const done1 = row.getByRole('button', { name: `Interview Done (interviewer 1 of ${name})` });
    const decide1 = row.getByLabel(`Approve or Disapprove, interviewer 1 of ${name}`);
    await expect(done1).toBeDisabled();
    await expect(decide1).toBeDisabled();
    await expectAccessible(page);

    await pick1.selectOption(a.id);
    await said(`Interviewer 1: ${a.name}.`);
    await expect(row.getByRole('progressbar', { name: `${name}: progress` })).toHaveAttribute('aria-valuetext', 'Step 4 of 6: Interviews');
    // The same person cannot be chosen twice.
    await expect(row.getByLabel(`Interviewer 2 for ${name}`).locator(`option[value="${a.id}"]`)).toBeDisabled();
    await row.getByLabel(`Interviewer 2 for ${name}`).selectOption(b.id);
    await said(`Interviewer 2: ${b.name}.`);
    await row.getByLabel(`Interviewer 3 for ${name}`).selectOption(c.id);
    await said(`Interviewer 3: ${c.name}.`);

    // Interview Done, then Approve or Disapprove + Confirm.
    await expect(decide1).toBeDisabled();
    await done1.click();
    await said('Interview done.');
    await expect(row.getByText('Interviews done: 1 of 3')).toBeVisible();
    const one = row.getByRole('group', { name: 'Interviewer 1', exact: true });
    await expect(one).toContainText(a.name);
    await expect(one.getByText('Interview done', { exact: true })).toBeVisible();
    const confirm1 = one.getByRole('button', { name: /^Confirm/ });
    await expect(confirm1).toBeDisabled();
    await decide1.selectOption('approve');
    expect((await seats())[0]?.decision).toBeNull();
    await confirm1.click();
    await said(`Approved by ${a.name}.`);
    await expect(one.getByText('Approved', { exact: true })).toBeVisible();
    expect((await seats())[0]).toMatchObject({ seat: 1, interviewer_id: a.id, decision: 'approve' });

    // Disapprove for the second interviewer; "Change" takes a decision back, "Undo" the done mark.
    await row.getByRole('button', { name: `Interview Done (interviewer 2 of ${name})` }).click();
    await expect(row.getByText('Interviews done: 2 of 3')).toBeVisible();
    const two = row.getByRole('group', { name: 'Interviewer 2', exact: true });
    await row.getByLabel(`Approve or Disapprove, interviewer 2 of ${name}`).selectOption('disapprove');
    await two.getByRole('button', { name: /^Confirm/ }).click();
    await said(`Disapproved by ${b.name}.`);
    await expect(two.getByText('Disapproved', { exact: true })).toBeVisible();
    await two.getByRole('button', { name: /^Change/ }).click();
    await said('Decision taken back.');
    await expect(row.getByLabel(`Approve or Disapprove, interviewer 2 of ${name}`)).toBeEnabled();
    await two.getByRole('button', { name: /^Undo/ }).click();
    await said('Marked as not done yet.');
    await expect(row.getByText('Interviews done: 1 of 3')).toBeVisible();
    await expect(row.getByLabel(`Interviewer 2 for ${name}`)).toHaveValue(b.id);

    // All three done: the guest's interviews are done.
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=one_on_ones_done_at`))[0]?.one_on_ones_done_at).toBeNull();
    await row.getByRole('button', { name: `Interview Done (interviewer 2 of ${name})` }).click();
    await expect(row.getByText('Interviews done: 2 of 3')).toBeVisible();
    await row.getByRole('button', { name: `Interview Done (interviewer 3 of ${name})` }).click();
    await said('All three interviews are done.');
    await expect(row.getByText('All three interviews done')).toBeVisible();
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=one_on_ones_done_at`))[0]?.one_on_ones_done_at).toBeTruthy();
    expect((await seats()).map((x) => [x.seat, x.interviewer_id, !!x.done_at, x.decision])).toEqual([
      [1, a.id, true, 'approve'],
      [2, b.id, true, null],
      [3, c.id, true, null],
    ]);
    await expectAccessible(page);
  } finally {
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});

test('Final Vote disapproved: no email, a reminder to call with their phone number; undo', async ({ page }) => {
  const stamp = Date.now();
  const email = `notapproved.${stamp}@example.org`;
  const [g] = await rest('guest_requests', 'POST', { first_name: 'Nora', last_name: `Nope${stamp}`, email, phone: '650-555-0142' });
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { pipeline_stage: 'interview', status: 'visited', one_on_ones_done_at: new Date().toISOString() });
  const key = await serviceKey();
  const res = await fetch(`${STACK}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { first_name: 'Nora', last_name: 'Nope', business_name: 'Nope Co' },
    }),
  });
  const userId = ((await res.json()) as { id: string }).id;
  try {
    await login(page, users.admin, undefined, '/admin/guests#guests');
    const row = page
      .getByRole('table', { name: 'Guest invite requests, one column per step' })
      .getByRole('row')
      .filter({ hasText: `Nora Nope${stamp}` });
    await row.getByLabel(`Final Vote for Nora Nope${stamp}`).selectOption('disapprove');
    await row.getByRole('button', { name: `Confirm the Final Vote for Nora Nope${stamp}` }).click();
    await page.getByRole('dialog', { name: 'Final Vote: disapprove Nora?' }).getByRole('button', { name: 'Disapprove' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Final Vote: disapproved. No email was sent: please call them on 650-555-0142.' }),
    ).toBeVisible();
    await page.reload();
    await expect(row).toContainText(`Call Nora Nope${stamp} on 650-555-0142: the Final Vote did not approve them`);
    await expect(row.getByText('Disapproved', { exact: true })).toBeVisible();
    expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('declined');
    expect(await emailsTo(email, /./, 1500)).toHaveLength(0);
    await row.getByRole('button', { name: /^↩ Undo the “disapprove”/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /waiting for the Final Vote again/ })).toBeVisible();
    expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('pending');
  } finally {
    await fetch(`${STACK}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } });
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});

test('Add a guest by hand: straight into Send Application Form, no email', async ({ page }) => {
  const stamp = Date.now();
  const email = `byhand.${stamp}@example.org`;
  await login(page, users.admin, undefined, '/admin/guests');
  await page.getByRole('button', { name: '+ Add a guest' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a guest' });
  await expect(dialog.getByRole('radio', { name: /^Send Application Form \(usual\)/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Add guest' }).click();
  await expect(dialog.getByText('First name is required.')).toBeVisible();
  await dialog.getByLabel('First name').fill('Hank');
  await dialog.getByLabel('Last name').fill(`Hand${stamp}`);
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Phone').fill('650-555-0177');
  await dialog.getByLabel('Invited by (member)').selectOption({ label: 'Morgan Member' });
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Add guest' }).click();
  await expect(dialog.getByRole('status')).toHaveText(`Hank Hand${stamp} was added to Send Application Form. No email was sent.`);
  const [g] = await rest(`guest_requests?email=eq.${email}&select=id,status,pipeline_stage,invited_by_text,added_by,referrer_id`);
  try {
    expect(g).toMatchObject({ status: 'visited', pipeline_stage: 'send_application', invited_by_text: 'Morgan Member' });
    expect(g!.added_by).toBeTruthy();
    expect(g!.referrer_id).toBeTruthy();
    await page.reload();
    const row = page
      .getByRole('table', { name: 'Guest invite requests, one column per step' })
      .getByRole('row')
      .filter({ hasText: `Hank Hand${stamp}` });
    await row.getByText('Details', { exact: true }).click();
    await expect(row.getByText('Added by hand')).toBeVisible();
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 3 of 6: Application Form');
    expect(await emailsTo(email, /./, 1500)).toHaveLength(0);
  } finally {
    await rest(`guest_requests?id=eq.${g!.id}`, 'DELETE');
  }
});

test('the guest invite form asks for a phone number', async ({ page }) => {
  await page.goto('/visit');
  await expect(page.getByLabel('Phone')).toHaveAttribute('aria-required', 'true');
});
