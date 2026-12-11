import { expect, test } from '@playwright/test';
import { PASSWORD, STACK, expectAccessible, login, serviceKey, users } from './support';

// Owner, 2026-12-08: seven columns with the Background Check; interviews and votes in pop-ups; Management votes.
// Guest invite requests on Admin (owner, 2026-10-24; reworked 2026-11-25): the five guest steps as columns, every email
// confirmed in a pop-up, the three interviews, membership approval and its undo, and adding a guest by hand.
// Owner, 2026-12-05: the fourth column is "Interviews", with three interviewers (dropdown, Interview Done, Approve or
// Disapprove + Confirm). The interviews are separate: there is no panel interview to schedule any more. Later that day: a
// sixth column, "Final Vote" (Approve / Disapprove + Confirm), takes over the decision from "Membership Approved", which
// now only shows the result; First Zoom Done asks about the form email. Owner, 2026-12-09: "Final Vote" is now "Voting",
// before "Membership Approval", where someone presses Approve membership after the vote; and a voting invitation email
// to all of Management.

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

/** Everyone who votes in Voting (owner, 2026-12-11: the Management list's admins set to vote, "Votes on new members"). */
async function voterIds(): Promise<string[]> {
  const rows = await rest('leadership?select=profile_id,sort_order,profile:profiles(role,status)&profile_id=not.is.null&guest_vote=eq.voter&order=sort_order');
  const ids: string[] = [];
  for (const r of rows) {
    const p = r.profile as { role: string; status: string } | null;
    if (p?.role === 'admin' && p.status === 'approved' && !ids.includes(r.profile_id as string)) ids.push(r.profile_id as string);
  }
  return ids;
}

/** The seeded admin on the Management list (Avery), who votes alongside the test admin. */
const AVERY = '00000000-0000-4000-8000-000000000001';

/**
 * Puts the test admin on the Management list (so they interview and vote) for the length of a test. Owner,
 * 2026-12-11: only the people set to vote do, so the test admin and Avery are both set to vote.
 */
async function adminOnManagement() {
  const adminId = (await rest(`member_contacts?email=eq.${users.admin}&select=profile_id`))[0]!.profile_id as string;
  const [added] = await rest('leadership', 'POST', { name: 'Ada Admin', role: 'Test interviewer', sort_order: 99, profile_id: adminId, guest_vote: 'voter' });
  await rest(`leadership?profile_id=eq.${AVERY}`, 'PATCH', { guest_vote: 'voter' });
  return {
    adminId,
    remove: async () => {
      await rest(`leadership?id=eq.${added!.id}`, 'DELETE');
      await rest(`leadership?profile_id=eq.${AVERY}`, 'PATCH', { guest_vote: null });
    },
  };
}

/**
 * The other voters' votes, written straight to the database, so the test admin's own vote is the one that decides
 * (owner, 2026-12-11: all voters must approve).
 */
async function othersVote(guestId: string, adminId: string, vote: 'approve' | 'disapprove') {
  const ids = (await voterIds()).filter((x) => x !== adminId);
  for (const voter of ids) await rest('guest_final_votes', 'POST', { guest_id: guestId, voter_id: voter, seat_id: voter, vote });
}

// Owner, 2026-11-25: the guest list has the board's steps as columns, contact details under the name, a progress bar,
// and every email waits for a confirm in a pop-up. Owner, 2026-12-08: seven steps, with the Background Check before the
// Interviews; the interviews and the Final Vote are worked in pop-ups. Owner, 2026-12-11: the voters set on the
// Management list vote, and all must approve (was: all of Management, majority).
test('guest row: seven steps, each email confirmed in a pop-up, Background Check, two approved interviews, the committee vote, undo', async ({ page }) => {
  test.setTimeout(180_000);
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
    website: 'https://pipeline.example.org',
    invited_by_text: 'Morgan Member',
    meeting_id: m?.id,
  });
  const key = await serviceKey();
  let userId: string | undefined;
  const mgmt = await adminOnManagement();
  try {
    await login(page, users.admin, undefined, '/admin/guests');
    const table = page.getByRole('table', { name: 'Guest invite requests, one column per step' });
    for (const h of ['Guest', 'Accept or Reject', 'Zoom Link', 'Application Form', 'Background Check', 'Interviews', 'Voting', 'Membership Approval'])
      await expect(table.getByRole('columnheader', { name: h, exact: true })).toBeVisible();
    for (const h of ['Email', 'Phone', 'Invited by', 'Requested', 'Panel Interview', 'Final Vote', 'Membership Approved'])
      await expect(table.getByRole('columnheader', { name: h, exact: true })).toHaveCount(0);
    const row = table.getByRole('row').filter({ hasText: 'Paula Pipeline' });
    const progress = row.getByRole('progressbar', { name: 'Paula Pipeline: progress' });
    await expect(progress).toHaveAttribute('aria-valuetext', 'Step 1 of 7: Accept or Reject');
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
    await expect(row.getByText(/^Link sent .+ by Ada Admin$/)).toBeVisible();

    // First Zoom Done, then the application form email (Not now leaves a reminder; Send Form asks again).
    await row.getByRole('button', { name: 'First Zoom Done for Paula Pipeline' }).click();
    await page.getByRole('dialog', { name: 'Email the application form to Paula?' }).getByRole('button', { name: 'Not now' }).click();
    await expect(row.getByText('Application form not sent yet.')).toBeVisible();
    await row.getByRole('button', { name: 'Send Form to Paula Pipeline' }).click();
    await page.getByRole('dialog', { name: 'Email the application form to Paula?' }).getByRole('button', { name: 'Send email' }).click();
    const [invite] = await emailsTo(email, /^You're invited to apply/);
    expect(invite?.textContent).toMatch(/Please send it back by \w{3} \d{1,2}, \d{4} \(30 days from today\)/);
    await page.reload();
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
    // Owner, 2026-12-10: the form is back, so the Background Check and the Interviews both start, at the same time.
    await expect(progress).toHaveAttribute('aria-valuetext', 'Steps 4–5 of 7: Background Check and Interviews');
    await expect(row.getByText('Checked 0 of 8')).toBeVisible();
    await expect(row.getByText('After the Background Check', { exact: true })).toHaveCount(0);
    await expect(row.getByRole('button', { name: 'Background Check for Paula Pipeline' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Interviews for Paula Pipeline' })).toBeVisible();

    // Interviews first, before the Background Check: three interviewers; two done and approved (no email). Voting waits
    // for the Background Check.
    const others = (await voterIds()).filter((x) => x !== mgmt.adminId);
    const leaders = await rest('leadership?select=profile_id&profile_id=not.is.null');
    const pool = [...new Set(leaders.map((l) => l.profile_id as string))].filter((x) => x !== mgmt.adminId);
    await row.getByRole('button', { name: 'Interviews for Paula Pipeline' }).click();
    const iv = page.getByRole('dialog', { name: 'Interviews: Paula Pipeline' });
    await expect(iv.getByRole('link', { name: /Interview Guidelines/ }).first()).toHaveAttribute('href', '/interview-guidelines');
    for (const [n, id] of [mgmt.adminId, pool[0]!, pool[1]!].entries()) {
      await iv.getByLabel(`Interviewer ${n + 1} for Paula Pipeline`).selectOption(id);
      await expect(page.getByRole('status').filter({ hasText: `Interviewer ${n + 1}: ` })).toBeVisible();
    }
    await expect(iv).toContainText('Approved 0 of 2 needed');
    for (const n of [1, 2]) {
      await iv.getByRole('button', { name: `Interview Done (interviewer ${n} of Paula Pipeline)` }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Interview done. Now choose Approve or Disapprove.' })).toBeVisible();
      await iv.getByLabel(`Approve or Disapprove, interviewer ${n} of Paula Pipeline`).selectOption('approve');
      await iv.getByRole('button', { name: `Confirm (approve, interviewer ${n} of Paula Pipeline)` }).click();
      await expect(
        page
          .getByRole('status')
          .filter({ hasText: n === 2 ? 'Two interviews approved: Voting opens once the Background Check is approved.' : /^Paula Pipeline: Approved by / }),
      ).toBeVisible();
    }
    await expect(iv).toContainText('Interviews passed: waiting for the Background Check');
    expect(await emailsTo(email, /interview/i, 1500)).toHaveLength(0);
    await iv.getByRole('button', { name: 'Close' }).click();
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=one_on_ones_done_at`))[0]?.one_on_ones_done_at).toBeNull();
    await page.reload();
    await expect(progress).toHaveAttribute('aria-valuetext', 'Step 4 of 7: Background Check');
    await expect(row.getByText('Two interviews are approved. Approve the Background Check to move them on to Voting.')).toBeVisible();

    // Background Check pop-up: each item links to where to look; ticking saves who and when; approve needs all eight.
    await row.getByRole('button', { name: 'Background Check for Paula Pipeline' }).click();
    const bg = page.getByRole('dialog', { name: 'Background Check: Paula Pipeline' });
    await expect(bg.getByRole('link', { name: /^Look it up ↗ \(Website/ })).toHaveAttribute('href', 'https://pipeline.example.org');
    await expect(bg.getByRole('link', { name: /^Look it up ↗ \(Yelp reviews/ })).toHaveAttribute('href', /yelp\.com\/search\?find_desc=Pipeline%20Plumbing/);
    await expectAccessible(page);
    await bg.getByLabel('Note for Yelp reviews (optional)').fill('No Yelp page');
    await bg.getByRole('button', { name: 'Mark as checked : Yelp reviews' }).click();
    await expect(bg.getByText(/^Checked by Ada Admin, .+ (AM|PM)$/)).toBeVisible();
    await expect(bg).toContainText('“No Yelp page”');
    // Owner, 2026-12-11: every item is optional; one ticked is enough to approve.
    await expect(bg.getByRole('option', { name: 'Approve', exact: true })).toBeEnabled();
    for (const label of [
      'Website',
      'LinkedIn',
      'Google Business profile and reviews',
      'Better Business Bureau',
      'Registered business',
      'Licenses, insurance and certifications',
      'Time in business',
    ]) {
      await bg.getByRole('button', { name: `Mark as checked : ${label}` }).click();
      await expect(bg.getByRole('button', { name: `Untick ${label}` })).toBeVisible();
    }
    await expect(bg).toContainText('Checked 8 of 8');
    await bg.getByLabel('Findings (only admins see them)').fill('Licensed plumber, 5 years, good reviews.');
    await bg.getByRole('button', { name: 'Save findings' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Findings saved.' })).toBeVisible();
    await bg.getByLabel('Approve or Disapprove').selectOption('approve');
    await bg.getByRole('button', { name: 'Confirm the Background Check decision' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Background Check approved. Two interviews are approved too: on to Voting.' })).toBeVisible();
    await expect(bg).toHaveCount(0);
    const [g1] = await rest(`guest_requests?id=eq.${g?.id}&select=pipeline_stage,background_decision,background_notes,one_on_ones_done_at`);
    expect(g1).toMatchObject({ pipeline_stage: 'interview', background_decision: 'approve', background_notes: 'Licensed plumber, 5 years, good reviews.' });
    expect(g1?.one_on_ones_done_at).toBeTruthy();
    await page.reload();
    await expect(row.getByText(/^By Ada Admin, /)).toBeVisible();
    await expect(progress).toHaveAttribute('aria-valuetext', 'Step 6 of 7: Voting');

    // Owner, 2026-12-09: the voting invitation, confirmed in a pop-up; nothing to the guest. Owner, 2026-12-11: to the
    // Membership Committee's voters only.
    await expect(row.getByText('Voting invitation not sent to the Membership Committee yet.')).toBeVisible();
    await row.getByRole('button', { name: 'Send Voting Invitation to the Membership Committee (Paula Pipeline)' }).click();
    const voteInvite = page.getByRole('dialog', { name: 'Send Voting Invitation to the Membership Committee?' });
    await expectAccessible(page);
    await voteInvite.getByRole('button', { name: 'Send to the Membership Committee' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: /^Paula Pipeline: Voting invitation sent to all \d+ voters of the Membership Committee\./ }),
    ).toBeVisible();
    const [invited] = await emailsTo(users.admin, /^Please vote: Paula Pipeline for membership$/);
    expect(invited?.textContent).toContain('is up for the Membership Committee’s vote');
    expect(invited?.textContent).toContain('must approve');
    expect(await emailsTo(email, /^Please vote/, 1000)).toHaveLength(0);
    await page.reload();
    await expect(row.getByText(/^Voting invitation sent /)).toBeVisible();
    await expect(row.getByText('Voting invitation not sent to the Membership Committee yet.')).toHaveCount(0);

    // Voting: every voter is listed; the test admin's vote is the last approval needed.
    await othersVote(g!.id as string, mgmt.adminId, 'approve');
    await page.reload();
    await row.getByRole('button', { name: 'Vote for Paula Pipeline' }).click();
    const vote = page.getByRole('dialog', { name: 'Voting: Paula Pipeline' });
    await expect(vote.getByRole('list', { name: 'Who votes' }).getByRole('listitem')).toHaveCount(others.length + 1);
    await expect(vote.getByText('Ada Admin (you)')).toBeVisible();
    await expectAccessible(page);
    await vote.getByLabel('Your vote').selectOption('approve');
    await vote.getByRole('button', { name: 'Confirm my vote for Paula Pipeline' }).click();
    // Owner, 2026-12-09: the vote does not make them a member; the Membership Approval does.
    await expect(page.getByRole('status').filter({ hasText: 'Your vote decided it: approved. All the voters approved. Next: press Approve membership' })).toBeVisible();
    expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('pending');
    await vote.getByRole('button', { name: 'Close' }).click();
    await page.reload();
    await expect(progress).toHaveAttribute('aria-valuetext', 'Step 7 of 7: Membership Approval');
    await expect(row.getByText('The vote approved them: press Approve membership.')).toBeVisible();
    await row.getByRole('button', { name: 'Approve membership for Paula Pipeline' }).click();
    await page.getByRole('dialog', { name: 'Approve Paula’s membership?' }).getByRole('button', { name: 'Approve membership' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Membership approved. They are now a member.' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Email Paula that their membership is approved?' }).getByRole('button', { name: 'Not now' }).click();
    expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('approved');
    await page.reload();
    await expect(row.getByText('Approval email not sent yet.')).toBeVisible();
    await expect(row.getByText('Members not told about them yet.')).toBeVisible();
    await expect(progress).toHaveAttribute('aria-valuetext', 'Member');

    // Undo the approval (confirmed): back to the Membership Approval; the votes stay.
    await row.getByRole('button', { name: /^↩ Undo: take back the membership approval/ }).click();
    await page.getByRole('dialog', { name: 'Undo: take back Paula’s membership approval?' }).getByRole('button', { name: 'Undo approval' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Moved back to Membership Approval.' })).toBeVisible();
    expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('pending');
    expect((await rest(`guest_final_votes?guest_id=eq.${g?.id}`)).length).toBeGreaterThan(0);

    // Undo again: back to Voting, the votes cleared.
    await page.reload();
    await row.getByRole('button', { name: /^↩ Undo: back to Voting/ }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Moved back to Voting: the votes were cleared' })).toBeVisible();
    expect(await rest(`guest_final_votes?guest_id=eq.${g?.id}`)).toHaveLength(0);

    // Vote again, approve the membership; the welcome email, then the "please welcome" email to all members.
    await othersVote(g!.id as string, mgmt.adminId, 'approve');
    await page.reload();
    await row.getByRole('button', { name: 'Vote for Paula Pipeline' }).click();
    await vote.getByLabel('Your vote').selectOption('approve');
    await vote.getByRole('button', { name: 'Confirm my vote for Paula Pipeline' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Your vote decided it: approved.' })).toBeVisible();
    await vote.getByRole('button', { name: 'Close' }).click();
    await row.getByRole('button', { name: 'Approve membership for Paula Pipeline' }).click();
    await page.getByRole('dialog', { name: 'Approve Paula’s membership?' }).getByRole('button', { name: 'Approve membership' }).click();
    await page.getByRole('dialog', { name: 'Email Paula that their membership is approved?' }).getByRole('button', { name: 'Send email' }).click();
    const [approved] = await emailsTo(email, /^Your membership is approved, Paula!/);
    expect(approved?.textContent).toContain('Log in with the email and password you used to apply.');
    const ask = page.getByRole('dialog', { name: 'Email all members to welcome Paula?' });
    await ask.getByRole('button', { name: 'Email all members' }).click();
    await expect(page.getByRole('status').filter({ hasText: /^Paula Pipeline: Emailed \d+ members\./ })).toBeVisible();
    const [hello] = await emailsTo(users.member, /^Please welcome our new member, Paula Pipeline!/);
    expect(hello?.textContent).toContain('Pipeline Plumbing');
    expect(await emailsTo(email, /^Please welcome our new member/, 1000)).toHaveLength(0);
    await page.reload();
    await expect(row.getByText(/^Approval email sent /)).toBeVisible();
    await expect(row.getByText(/^Members told /)).toBeVisible();
  } finally {
    await mgmt.remove();
    if (userId) await fetch(`${STACK}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } });
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
    await rest(`meetings?id=eq.${m?.id}`, 'DELETE');
  }
});

// Owner, 2026-12-08: the interviewers are in a pop-up. Each interview: interviewer, Interview Done, Approve or Disapprove
// with Confirm, and comments. Two interviews done and approved move the guest on; otherwise they stay.
test('Interviews pop-up: interviewers from Management, Interview Done, decisions, comments, two approvals to pass', async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const name = `Ivy Interviews${stamp}`;
  const [g] = await rest('guest_requests', 'POST', { first_name: 'Ivy', last_name: `Interviews${stamp}`, email: `interviews.${stamp}@example.org` });
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { status: 'applied', pipeline_stage: 'interview', background_decision: 'approve' });
  const leaders = await rest('leadership?select=name,profile_id,sort_order,profile:profiles(first_name,last_name)&profile_id=not.is.null&order=sort_order');
  const people = [...new Map(leaders.map((l) => [l.profile_id as string, l.profile as { first_name: string; last_name: string }])).entries()].map(
    ([id, p]) => ({ id, name: `${p.first_name} ${p.last_name}` }),
  );
  expect(people.length).toBeGreaterThanOrEqual(3);
  const [a, b, c] = people as [(typeof people)[number], (typeof people)[number], (typeof people)[number]];
  const seats = () => rest(`guest_interviews?guest_id=eq.${g?.id}&select=seat,interviewer_id,done_at,decision,comment&order=seat`);
  try {
    await login(page, users.admin, undefined, '/admin/guests#guests');
    const row = page.getByRole('table', { name: 'Guest invite requests, one column per step' }).getByRole('row').filter({ hasText: name });
    const said = (text: string | RegExp) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();
    // The column shows a summary and a button; the blocks are in the pop-up.
    await expect(row.getByText('Approved 0 of 2 needed')).toBeVisible();
    await expect(row.getByRole('group', { name: 'Interviewer 1', exact: true })).toHaveCount(0);
    await row.getByRole('button', { name: `Interviews for ${name}` }).click();
    const iv = page.getByRole('dialog', { name: `Interviews: ${name}` });
    for (const n of [1, 2, 3]) await expect(iv.getByRole('group', { name: `Interviewer ${n}`, exact: true })).toBeVisible();

    const pick1 = iv.getByLabel(`Interviewer 1 for ${name}`);
    await expect(pick1.getByRole('option')).toHaveText(['Choose…', ...people.map((p) => p.name)]);
    const done1 = iv.getByRole('button', { name: `Interview Done (interviewer 1 of ${name})` });
    const decide1 = iv.getByLabel(`Approve or Disapprove, interviewer 1 of ${name}`);
    await expect(done1).toBeDisabled();
    await expect(decide1).toBeDisabled();
    await expectAccessible(page);

    await pick1.selectOption(a.id);
    await said(`Interviewer 1: ${a.name}.`);
    await expect(iv.getByLabel(`Interviewer 2 for ${name}`).locator(`option[value="${a.id}"]`)).toBeDisabled();
    await iv.getByLabel(`Interviewer 2 for ${name}`).selectOption(b.id);
    await said(`Interviewer 2: ${b.name}.`);
    await iv.getByLabel(`Interviewer 3 for ${name}`).selectOption(c.id);
    await said(`Interviewer 3: ${c.name}.`);

    // Comments, with the guidelines linked beside them.
    const one = iv.getByRole('group', { name: 'Interviewer 1', exact: true });
    await one.getByLabel(`Comments, interviewer 1 of ${name}`).fill('Clear about good referrals; givers gain mindset.');
    await one.getByRole('button', { name: `Save comments (interviewer 1 of ${name})` }).click();
    await said('Comments saved.');
    expect((await seats())[0]?.comment).toBe('Clear about good referrals; givers gain mindset.');

    await done1.click();
    await said('Interview done. Now choose Approve or Disapprove.');
    await decide1.selectOption('approve');
    await one.getByRole('button', { name: /^Confirm/ }).click();
    await said(`Approved by ${a.name}.`);
    await expect(iv).toContainText('Approved 1 of 2 needed');

    // A disapproval, then "Change" and "Undo" take it back.
    const two = iv.getByRole('group', { name: 'Interviewer 2', exact: true });
    await iv.getByRole('button', { name: `Interview Done (interviewer 2 of ${name})` }).click();
    await iv.getByLabel(`Approve or Disapprove, interviewer 2 of ${name}`).selectOption('disapprove');
    await two.getByRole('button', { name: /^Confirm/ }).click();
    await said(`Disapproved by ${b.name}.`);
    await two.getByRole('button', { name: /^Change/ }).click();
    await said('Decision taken back.');
    await two.getByRole('button', { name: /^Undo/ }).click();
    await said('Marked as not done yet.');

    // Three done, one approved: they stay in Interviews.
    await iv.getByRole('button', { name: `Interview Done (interviewer 2 of ${name})` }).click();
    await iv.getByRole('button', { name: `Interview Done (interviewer 3 of ${name})` }).click();
    await iv.getByLabel(`Approve or Disapprove, interviewer 3 of ${name}`).selectOption('disapprove');
    await iv
      .getByRole('group', { name: 'Interviewer 3', exact: true })
      .getByRole('button', { name: /^Confirm/ })
      .click();
    await said(`Disapproved by ${c.name}.`);
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=one_on_ones_done_at`))[0]?.one_on_ones_done_at).toBeNull();
    // The second approval moves them on.
    await iv.getByLabel(`Approve or Disapprove, interviewer 2 of ${name}`).selectOption('approve');
    await two.getByRole('button', { name: /^Confirm/ }).click();
    await said('Two interviews approved: on to Voting.');
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=one_on_ones_done_at`))[0]?.one_on_ones_done_at).toBeTruthy();
    expect((await seats()).map((x) => [x.seat, x.interviewer_id, !!x.done_at, x.decision])).toEqual([
      [1, a.id, true, 'approve'],
      [2, b.id, true, 'approve'],
      [3, c.id, true, 'disapprove'],
    ]);
    await iv.getByRole('button', { name: 'Close' }).click();
    await page.reload();
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 6 of 7: Voting');
    // The saved comments come back when the pop-up is opened again.
    await row.getByRole('button', { name: `Interviews for ${name}` }).click();
    await expect(iv.getByLabel(`Comments, interviewer 1 of ${name}`)).toHaveValue('Clear about good referrals; givers gain mindset.');
    await iv.getByRole('button', { name: 'Close' }).click();
    await expectAccessible(page);
  } finally {
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});

// Owner, 2026-12-08: nobody skips ahead. Forward opens the step's own pop-up; the vote is only for the Management list.
test('no skipping: Forward opens the Background Check, Interviews and Voting pop-ups; Archive and Bring back', async ({ page }) => {
  const stamp = Date.now();
  const name = `Sam Skip${stamp}`;
  const [g] = await rest('guest_requests', 'POST', { first_name: 'Sam', last_name: `Skip${stamp}`, email: `skip.${stamp}@example.org` });
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { status: 'applied', pipeline_stage: 'application_done' });
  try {
    await login(page, users.admin, undefined, '/admin/guests#guests');
    const row = page.getByRole('table', { name: 'Guest invite requests, one column per step' }).getByRole('row').filter({ hasText: name });
    const forward = row.getByRole('button', { name: new RegExp(`^Forward: .+ \\(${name}\\)$`) });
    await expect(forward).toHaveText(/^Forward: Background Check →/);
    await forward.click();
    const bg = page.getByRole('dialog', { name: `Background Check: ${name}` });
    await expect(bg).toBeVisible();
    // Approving before any item is ticked is refused (owner, 2026-12-11: at least one).
    await expect(bg.getByRole('option', { name: 'Approve (tick at least one item first)' })).toBeDisabled();
    await bg.getByLabel('Approve or Disapprove').selectOption('disapprove');
    await bg.getByRole('button', { name: 'Confirm the Background Check decision' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Background Check not approved. No email was sent: please call them.' })).toBeVisible();
    await bg.getByRole('button', { name: 'Close' }).click();
    await page.reload();
    await expect(row).toContainText(`Background Check not approved. Call ${name}, or archive them.`);
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=pipeline_stage`))[0]?.pipeline_stage).toBe('application_done');

    // Interviews: Forward opens the pop-up, it does not move them on.
    await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { pipeline_stage: 'interview', background_decision: 'approve' });
    await page.reload();
    await expect(forward).toHaveText(/^Forward: Interviews →/);
    await forward.click();
    await expect(page.getByRole('dialog', { name: `Interviews: ${name}` })).toBeVisible();
    await page
      .getByRole('dialog', { name: `Interviews: ${name}` })
      .getByRole('button', { name: 'Close' })
      .click();
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=one_on_ones_done_at`))[0]?.one_on_ones_done_at).toBeNull();

    // Voting: an admin who is not set to vote (owner, 2026-12-11) sees the votes but cannot vote.
    await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', { one_on_ones_done_at: new Date().toISOString() });
    await page.reload();
    await expect(forward).toHaveText(/^Forward: Voting →/);
    await forward.click();
    const vote = page.getByRole('dialog', { name: `Voting: ${name}` });
    await expect(vote.getByText('Only the Membership Committee’s voters, or their subs, vote.')).toBeVisible();
    await expect(vote.getByLabel('Your vote')).toHaveCount(0);
    await vote.getByRole('button', { name: 'Close' }).click();

    // Archive puts them away; Bring back returns them.
    await row.getByRole('button', { name: `Archive ${name}` }).click();
    await expect(row).toHaveCount(0);
    const archived = page.locator('details').filter({ hasText: /^Archived guests \(\d+\)/ });
    await archived.getByText(/^Archived guests/).click();
    await expect(archived).toContainText(name);
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=archived_at`))[0]?.archived_at).toBeTruthy();
    await archived.getByRole('button', { name: `Bring back ${name}` }).click();
    await expect(row).toBeVisible();
    expect((await rest(`guest_requests?id=eq.${g?.id}&select=archived_at`))[0]?.archived_at).toBeNull();
  } finally {
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});

// Owner, 2026-12-10: the Background Check and the Interviews run at the same time, so Undo from there goes back to the
// Application Form and takes back both decisions (the ticked items and the chosen interviewers stay).
test('Undo from the Background Check and Interviews: back to the Application Form, both decisions taken back', async ({ page }) => {
  const stamp = Date.now();
  const name = `Una Undo${stamp}`;
  const [g] = await rest('guest_requests', 'POST', { first_name: 'Una', last_name: `Undo${stamp}`, email: `undo.${stamp}@example.org` });
  const leaders = await rest('leadership?select=profile_id&profile_id=not.is.null');
  const interviewer = leaders[0]!.profile_id as string;
  const now = new Date().toISOString();
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', {
    status: 'applied',
    pipeline_stage: 'interview',
    background_decision: 'approve',
    background_decided_at: now,
  });
  await rest('guest_interviews', 'POST', { guest_id: g!.id, seat: 1, interviewer_id: interviewer, done_at: now, decision: 'approve', decided_at: now });
  try {
    await login(page, users.admin, undefined, '/admin/guests#guests');
    const row = page.getByRole('table', { name: 'Guest invite requests, one column per step' }).getByRole('row').filter({ hasText: name });
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 5 of 7: Interviews');
    await row.getByRole('button', { name: `↩ Undo: back to Application Form (${name})` }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Moved back to Application Form.' })).toBeVisible();
    const [after] = await rest(`guest_requests?id=eq.${g?.id}&select=pipeline_stage,background_decision,one_on_ones_done_at`);
    expect(after).toMatchObject({ pipeline_stage: 'send_application', background_decision: null, one_on_ones_done_at: null });
    const [seat] = await rest(`guest_interviews?guest_id=eq.${g?.id}&select=interviewer_id,done_at,decision`);
    expect(seat).toMatchObject({ interviewer_id: interviewer, done_at: null, decision: null });
  } finally {
    await rest(`guest_requests?id=eq.${g?.id}`, 'DELETE');
  }
});

// Owner, 2026-12-11: all voters must approve, so one Disapprove decides it.
test('Voting: one Disapprove decides it: no email, a reminder to call with their phone number; undo clears the votes', async ({ page }) => {
  const stamp = Date.now();
  const email = `notapproved.${stamp}@example.org`;
  const [g] = await rest('guest_requests', 'POST', { first_name: 'Nora', last_name: `Nope${stamp}`, email, phone: '650-555-0142' });
  await rest(`guest_requests?id=eq.${g?.id}`, 'PATCH', {
    pipeline_stage: 'interview',
    status: 'visited',
    background_decision: 'approve',
    one_on_ones_done_at: new Date().toISOString(),
  });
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
  const mgmt = await adminOnManagement();
  try {
    await othersVote(g!.id as string, mgmt.adminId, 'approve');
    await login(page, users.admin, undefined, '/admin/guests#guests');
    const row = page
      .getByRole('table', { name: 'Guest invite requests, one column per step' })
      .getByRole('row')
      .filter({ hasText: `Nora Nope${stamp}` });
    await row.getByRole('button', { name: `Vote for Nora Nope${stamp}` }).click();
    const vote = page.getByRole('dialog', { name: `Voting: Nora Nope${stamp}` });
    await vote.getByLabel('Your vote').selectOption('disapprove');
    await vote.getByRole('button', { name: `Confirm my vote for Nora Nope${stamp}` }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Your vote decided it: disapproved. No email was sent: please call them on 650-555-0142.' }),
    ).toBeVisible();
    await page.reload();
    await expect(row).toContainText(`Call Nora Nope${stamp} on 650-555-0142: the vote did not approve them`);
    await expect(row.getByText('Disapproved', { exact: true })).toBeVisible();
    expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('declined');
    expect(await emailsTo(email, /./, 1500)).toHaveLength(0);
    await row.getByRole('button', { name: /^↩ Undo the “disapprove”/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /Membership Committee votes again/ })).toBeVisible();
    expect((await rest(`profiles?id=eq.${userId}&select=status`))[0]?.status).toBe('pending');
    expect(await rest(`guest_final_votes?guest_id=eq.${g?.id}`)).toHaveLength(0);
  } finally {
    await mgmt.remove();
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
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 3 of 7: Application Form');
    expect(await emailsTo(email, /./, 1500)).toHaveLength(0);
  } finally {
    await rest(`guest_requests?id=eq.${g!.id}`, 'DELETE');
  }
});

test('the guest invite form asks for a phone number', async ({ page }) => {
  await page.goto('/visit');
  await expect(page.getByLabel('Phone')).toHaveAttribute('aria-required', 'true');
});
