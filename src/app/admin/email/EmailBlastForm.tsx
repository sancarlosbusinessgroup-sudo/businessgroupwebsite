'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { sendBlastNow, sendBlastTest } from '@/app/actions/email-blast';
import { SubmitButton, TextArea, TextField } from '@/components/forms';
import { BLAST_LIMITS, blastAudienceLabels, blastEmail, parseEmailList, type BlastAudience } from '@/lib/email/blast';
import { idle } from '@/lib/validation';

export type BlastDraft = {
  audience: BlastAudience;
  selectedIds: string[];
  extraEmails: string;
  subject: string;
  heading: string;
  body: string;
  buttonLabel: string;
  buttonUrl: string;
  greeting: boolean;
};

const empty: BlastDraft = {
  audience: 'members',
  selectedIds: [],
  extraEmails: '',
  subject: '',
  heading: '',
  body: '',
  buttonLabel: '',
  buttonUrl: '',
  greeting: true,
};

// The unsent draft stays in this browser (per admin computer) until it is sent or cleared.
const DRAFT_KEY = 'barp-email-blast-draft';

function readDraft(): BlastDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<BlastDraft>;
    return { ...empty, ...d, selectedIds: Array.isArray(d.selectedIds) ? d.selectedIds.map(String) : [] };
  } catch {
    return null;
  }
}
function writeDraft(d: BlastDraft | null) {
  try {
    if (d) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Private browsing or storage switched off: the draft just isn't kept.
  }
}

type Member = { id: string; name: string; business: string | null; admin: boolean };

/**
 * Admin → Email Blast form (owner, 2026-12-05): who gets it, the email itself and a live preview in the site's email
 * design. "Send email" asks once more, with the number of people, before anything goes out.
 */
export function EmailBlastForm(props: {
  siteUrl: string;
  senderName: string;
  senderFirstName: string;
  senderEmail: string;
  membersCount: number;
  managementCount: number;
  members: Member[];
  initial: BlastDraft | null;
}) {
  const [d, setD] = useState<BlastDraft>(props.initial ?? empty);
  const [confirming, setConfirming] = useState(false);
  const [filter, setFilter] = useState('');
  const [sendState, sendAction] = useActionState(sendBlastNow, idle);
  const [testState, testAction] = useActionState(sendBlastTest, idle);
  const loaded = useRef(false);

  // Bring back an unsent draft (unless "Use again" filled the form), then keep saving it as the admin types.
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      if (!props.initial) {
        const saved = readDraft();
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from browser storage after hydration
        if (saved) setD(saved);
      }
      return;
    }
    writeDraft(d.subject || d.body || d.heading || d.buttonLabel ? d : null);
  }, [d, props.initial]);

  // A successful send empties the form and the saved draft.
  const lastSend = useRef(sendState);
  useEffect(() => {
    if (sendState === lastSend.current) return;
    lastSend.current = sendState;
    if (sendState.status === 'success') {
      writeDraft(null);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset after the server confirmed the send
      setD(empty);
    }
  }, [sendState]);

  const set = <K extends keyof BlastDraft>(k: K, v: BlastDraft[K]) => {
    setConfirming(false);
    setD((x) => ({ ...x, [k]: v }));
  };

  const extra = parseEmailList(d.extraEmails);
  const extraCount = extra.ok ? extra.emails.length : 0;
  const groupCount = d.audience === 'members' ? props.membersCount : d.audience === 'management' ? props.managementCount : d.selectedIds.length;
  const total = groupCount + extraCount;

  const email = useMemo(
    () =>
      blastEmail({
        siteUrl: props.siteUrl,
        subject: d.subject || 'Your subject',
        heading: d.heading,
        body: d.body || 'Your message appears here as you type.',
        buttonLabel: d.buttonLabel,
        buttonUrl: d.buttonUrl,
        greeting: d.greeting,
        senderName: props.senderName,
        firstName: props.senderFirstName,
      }),
    [d, props.siteUrl, props.senderName, props.senderFirstName],
  );
  const srcDoc = email.html.replace('<head>', '<head><base target="_blank">');

  const q = filter.trim().toLowerCase();
  const shown = q ? props.members.filter((m) => `${m.name} ${m.business ?? ''}`.toLowerCase().includes(q)) : props.members;
  const errors = sendState.status === 'error' ? sendState.errors : testState.status === 'error' ? testState.errors : undefined;

  return (
    <section id="compose" className="card flex scroll-mt-24 flex-col gap-5 p-[22px]" aria-labelledby="compose-h">
      <div className="flex flex-col gap-1">
        <h2 id="compose-h" className="font-display m-0 text-[22px] font-extrabold">
          Write an email
        </h2>
        <p className="text-ink-muted m-0 text-sm">
          It goes out from Bay Area Referral Partners, in the same design as every other email from the site, and is signed “Warm regards, Bay Area Referral
          Partners”. Replies come to you ({props.senderEmail || 'your email'}).
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form action={(fd) => (setConfirming(false), sendAction(fd))} className="flex min-w-0 flex-col gap-4" aria-label="Email blast" noValidate>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="label">Send to</legend>
            {(Object.keys(blastAudienceLabels) as BlastAudience[]).map((a) => (
              <label key={a} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]">
                <input type="radio" name="audience" value={a} checked={d.audience === a} onChange={() => set('audience', a)} className="h-5 w-5" />
                <span>
                  {blastAudienceLabels[a]}
                  {a === 'members' ? ` (${props.membersCount})` : a === 'management' ? ` (${props.managementCount})` : ''}
                </span>
              </label>
            ))}
          </fieldset>

          {d.audience === 'selected' ? (
            <div className="border-line flex flex-col gap-2 rounded-[14px] border p-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="min-w-[200px] flex-1">
                  <label className="label" htmlFor="blast-filter">
                    Find a member
                  </label>
                  <input
                    id="blast-filter"
                    type="search"
                    className="field"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Name or business"
                  />
                </div>
                <div className="flex gap-2 pb-0.5">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => set('selectedIds', [...new Set([...d.selectedIds, ...shown.map((m) => m.id)])])}
                  >
                    Tick all shown
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => set('selectedIds', [])}>
                    Untick all
                  </button>
                </div>
              </div>
              <p className="text-ink-muted m-0 text-sm" aria-live="polite">
                {d.selectedIds.length} ticked
              </p>
              <ul className="m-0 grid max-h-72 list-none gap-0.5 overflow-y-auto p-0 sm:grid-cols-2" aria-label="Members">
                {shown.map((m) => (
                  <li key={m.id}>
                    <label className="hover:bg-teal-tint flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[15px]">
                      <input
                        type="checkbox"
                        name="selectedIds"
                        value={m.id}
                        className="h-5 w-5 flex-none"
                        checked={d.selectedIds.includes(m.id)}
                        onChange={(e) => set('selectedIds', e.target.checked ? [...d.selectedIds, m.id] : d.selectedIds.filter((x) => x !== m.id))}
                      />
                      <span className="min-w-0">
                        {m.name}
                        {m.admin ? <span className="text-ink-muted text-sm"> · Management</span> : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {/* Ticked members hidden by the search box still go with the form. */}
              {d.selectedIds
                .filter((id) => !shown.some((m) => m.id === id))
                .map((id) => (
                  <input key={id} type="hidden" name="selectedIds" value={id} />
                ))}
              {errors?.selectedIds ? <p className="error-text m-0">{errors.selectedIds}</p> : null}
            </div>
          ) : null}

          <TextArea
            name="extraEmails"
            label="Also send to (optional)"
            rows={2}
            value={d.extraEmails}
            onChange={(e) => set('extraEmails', e.target.value)}
            placeholder="name@example.com"
            help="Extra email addresses, one per line. Someone already in the group above gets it only once."
            error={!extra.ok ? extra.message : errors?.extraEmails}
          />

          <TextField
            name="subject"
            label="Subject"
            required
            maxLength={BLAST_LIMITS.subject}
            value={d.subject}
            onChange={(e) => set('subject', e.target.value)}
            error={errors?.subject}
          />
          <TextField
            name="heading"
            label="Title inside the email (optional)"
            maxLength={BLAST_LIMITS.heading}
            value={d.heading}
            onChange={(e) => set('heading', e.target.value)}
            help="The big heading at the top of the email. Leave it empty to use the subject."
            error={errors?.heading}
          />
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]">
            <input type="checkbox" name="greeting" checked={d.greeting} onChange={(e) => set('greeting', e.target.checked)} className="h-5 w-5" />
            Start with “Hi {'{first name}'},” (each person sees their own name)
          </label>
          <TextArea
            name="body"
            label="Message"
            required
            rows={12}
            maxLength={BLAST_LIMITS.body}
            value={d.body}
            onChange={(e) => set('body', e.target.value)}
            help={
              <>
                Leave an empty line between paragraphs. Start a line with <strong>-</strong> and a space for a bullet, or <strong>##</strong> and a space for a
                small heading. Put <strong>**</strong> on both sides of words to make them <strong>bold</strong>. Web and email addresses become links.
              </>
            }
            error={errors?.body}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              name="buttonLabel"
              label="Button text (optional)"
              maxLength={BLAST_LIMITS.buttonLabel}
              value={d.buttonLabel}
              onChange={(e) => set('buttonLabel', e.target.value)}
              placeholder="RSVP now"
              error={errors?.buttonLabel}
            />
            <TextField
              name="buttonUrl"
              label="Button link"
              maxLength={BLAST_LIMITS.buttonUrl}
              value={d.buttonUrl}
              onChange={(e) => set('buttonUrl', e.target.value)}
              placeholder="https://… or /events"
              error={errors?.buttonUrl}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {confirming ? (
              <>
                <SubmitButton pendingText="Sending…" className="btn btn-primary">
                  Yes, send to {total} {total === 1 ? 'person' : 'people'}
                </SubmitButton>
                <button type="button" className="btn btn-outline" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!d.subject.trim() || !d.body.trim() || total === 0}
                  onClick={() => setConfirming(true)}
                >
                  Send email
                </button>
                <button type="submit" formAction={testAction} className="btn btn-outline">
                  Send me a test
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setConfirming(false);
                    setD(empty);
                    writeDraft(null);
                  }}
                >
                  Clear
                </button>
              </>
            )}
          </div>
          {confirming ? (
            <p className="m-0 text-sm" role="status">
              Goes to <strong>{total}</strong> {total === 1 ? 'person' : 'people'}: {blastAudienceLabels[d.audience].toLowerCase()}
              {d.audience === 'selected' ? ` (${groupCount} ticked)` : ''}
              {extraCount ? ` and ${extraCount} extra ${extraCount === 1 ? 'address' : 'addresses'}` : ''}. This can’t be undone.
            </p>
          ) : null}
          {[testState, sendState].map((s, i) =>
            s.status === 'success' ? (
              <p key={i} role="status" className="text-green-ink m-0 text-sm font-semibold">
                {s.message}
              </p>
            ) : s.status === 'error' && s.message ? (
              <p key={i} role="alert" className="text-red m-0 text-sm font-semibold">
                {s.message}
              </p>
            ) : null,
          )}
        </form>

        <div className="flex min-w-0 flex-col gap-2 lg:sticky lg:top-[calc(var(--header-h,0px)+24px)] lg:self-start">
          <p className="label m-0">Preview</p>
          <p className="text-ink-muted m-0 text-sm">
            <span className="font-semibold">Subject:</span> {email.subject}
          </p>
          <iframe
            title="Email preview"
            srcDoc={srcDoc}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            className="border-line h-[640px] w-full rounded-[14px] border bg-white lg:h-[min(640px,calc(100vh-14rem))]"
          />
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">Plain-text version (for email apps that show no pictures)</summary>
            <pre className="mt-3 font-sans text-sm leading-relaxed whitespace-pre-wrap">{email.text}</pre>
          </details>
        </div>
      </div>
    </section>
  );
}
