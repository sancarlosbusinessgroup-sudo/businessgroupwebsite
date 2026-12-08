import { expect, test } from '@playwright/test';
import { STACK, expectAccessible, login, serviceKey, users } from './support';

// Member Recap extras (owner, 2026-12-08): untick a visitor who didn't come (left out of the recap, the thank-you and
// the email list), and a message of the admin's own at the bottom with download links to uploaded forms.

const BREVO = 'http://127.0.0.1:54327';
type Sent = { subject: string; htmlContent: string; textContent: string };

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

async function emailsTo(to: string, subject: RegExp, timeoutMs = 10_000): Promise<Sent[]> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const all = (await (await fetch(`${BREVO}/emails?to=${encodeURIComponent(to)}`)).json()) as Sent[];
    const hits = all.filter((e) => subject.test(e.subject));
    if (hits.length || Date.now() > end) return hits;
    await new Promise((r) => setTimeout(r, 250));
  }
}

test.describe.configure({ mode: 'serial' });

test('untick a visitor who didn’t come; write a message with a download link; the email follows', async ({ page, request }) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const [m] = await rest('meetings', 'POST', {
    slug: `recap-extras-${stamp}`,
    title: `Recap extras ${stamp}`,
    category: 'Networking',
    starts_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    ends_at: new Date(Date.now() - 30_000).toISOString(),
  });
  const meetingId = m!.id as string;
  const [morgan] = await rest('profiles?select=id&first_name=eq.Morgan&last_name=eq.Member');
  const came = `leigh.${stamp}@example.org`;
  const noShow = `jason.${stamp}@example.org`;
  const [leigh] = await rest('guest_requests', 'POST', {
    first_name: 'Leigh',
    last_name: `Came${stamp}`,
    email: came,
    business_name: 'Leigh IT',
    meeting_id: meetingId,
  });
  const [jason] = await rest('guest_requests', 'POST', {
    first_name: 'Jason',
    last_name: `NoShow${stamp}`,
    email: noShow,
    business_name: 'Jason Co',
    meeting_id: meetingId,
  });
  await rest(`guest_requests?id=in.(${leigh!.id},${jason!.id})`, 'PATCH', { status: 'visited', referrer_id: morgan?.id });
  let fileId: string | undefined;
  try {
    await login(page, users.admin, undefined, '/admin/recap');
    await expect(page.getByText(`Recap extras ${stamp}`).first()).toBeVisible();
    const frame = page.frameLocator('iframe[title="Recap email preview"]');
    await expect(frame.getByText(`Jason NoShow${stamp}`)).toBeVisible();

    // 1. Jason didn't come: untick him.
    const visitors = page.getByRole('form', { name: 'Visitors in this recap' });
    await expect(visitors.getByRole('checkbox', { name: new RegExp(`Leigh Came${stamp}`) })).toBeChecked();
    await visitors.getByRole('checkbox', { name: new RegExp(`Jason NoShow${stamp}`) }).uncheck();
    await visitors.getByRole('button', { name: 'Save visitors' }).click();
    await expect(visitors.getByText('Saved. 1 visitor is left out of the recap.')).toBeVisible();
    await expect(frame.getByText(`Jason NoShow${stamp}`)).toHaveCount(0);
    await expect(frame.getByText(`Leigh Came${stamp}`)).toBeVisible();
    await expect(page.getByRole('form', { name: 'Send the Follow Up Email' })).not.toContainText(`Jason NoShow${stamp}`);

    // 2. Upload a form; it downloads from a link on the website, signed in or not.
    const upload = page.getByRole('form', { name: 'Upload a file' });
    await upload
      .getByLabel('File')
      .setInputFiles({ name: 'Membership Application.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% test form\n') });
    await upload.getByLabel('Name shown in the email').fill(`Membership application ${stamp}`);
    await upload.getByRole('button', { name: 'Upload file' }).click();
    await expect(upload.getByText(`Uploaded “Membership application ${stamp}”.`, { exact: false })).toBeVisible();
    const [f] = await rest(`recap_files?title=eq.${encodeURIComponent(`Membership application ${stamp}`)}&select=id`);
    fileId = f!.id as string;
    const dl = await request.get(`/files/${fileId}`);
    expect(dl.status()).toBe(200);
    expect((await dl.body()).subarray(0, 5).toString()).toBe('%PDF-');
    expect((await request.get('/files/00000000-0000-4000-8000-00000000dead')).status()).toBe(404);

    // 3. The message at the bottom, with the file ticked.
    const msg = page.getByRole('form', { name: 'Your message at the bottom' });
    await msg.getByLabel('Heading (optional)').fill('Forms for new members');
    await msg.getByLabel('Message').fill('Welcome aboard! Please fill in the **application form** below.\n\nQuestions? Write to hello@example.org.');
    await msg.getByRole('checkbox', { name: new RegExp(`Membership application ${stamp}`) }).check();
    await msg.getByRole('button', { name: 'Save message' }).click();
    await expect(msg.getByText('Saved. The preview below shows your message.')).toBeVisible();
    await expect(frame.getByRole('heading', { name: 'Forms for new members' })).toBeVisible();
    await expect(frame.locator('strong', { hasText: 'application form' })).toBeVisible();
    await expect(frame.getByRole('link', { name: 'hello@example.org' })).toHaveAttribute('href', 'mailto:hello@example.org');
    await expect(frame.getByText(`Membership application ${stamp} (PDF)`)).toBeVisible();
    await expect(frame.getByRole('link', { name: 'Download' }).last()).toHaveAttribute('href', new RegExp(`/files/${fileId}$`));
    await expectAccessible(page, ['iframe[title="Recap email preview"]']);

    // 4. Send: Leigh gets it with the message; Jason doesn't.
    const send = page.getByRole('form', { name: 'Send the Follow Up Email' });
    await send.getByLabel('Also send to (saved list)').fill('');
    await send.getByRole('button', { name: 'Send recap' }).click();
    await send.getByRole('button', { name: /^Yes, send to \d+ people$/ }).click();
    await expect(send.getByRole('status')).toBeVisible({ timeout: 60_000 });
    const [toLeigh] = await emailsTo(came, /^Meeting recap: /);
    expect(toLeigh?.htmlContent).toContain('Forms for new members');
    expect(toLeigh?.textContent).toContain(`/files/${fileId}`);
    expect(toLeigh?.textContent).not.toContain(`Jason NoShow${stamp}`);
    expect(await emailsTo(noShow, /^Meeting recap: /, 1500)).toHaveLength(0);
  } finally {
    if (fileId) await rest(`recap_files?id=eq.${fileId}`, 'DELETE');
    await rest(`meetings?id=eq.${meetingId}`, 'DELETE');
    await rest(`guest_requests?id=in.(${leigh!.id},${jason!.id})`, 'DELETE');
  }
});
