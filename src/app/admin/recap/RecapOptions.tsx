'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useId, useState } from 'react';
import { addRecapFile, removeRecapFile, saveRecapMessage, saveRecapVisitors } from '@/app/actions/recap';
import { SubmitButton } from '@/components/forms';
import { Notice } from '@/components/ui';
import { RECAP_FILE_MAX_BYTES, RECAP_FILE_TYPES, fileExtension, fileSize } from '@/lib/recap-options';
import { createClient } from '@/lib/supabase/browser';
import { idle, type ActionState } from '@/lib/validation';

// Member Recap choices (owner, 2026-12-08): untick a visitor the site listed automatically (they asked to visit but
// didn't come), and write a message for the bottom of the recap with download links to uploaded forms.

export type RecapVisitorChoice = { key: string; name: string; business: string | null; email: string | null; shown: boolean; source: 'guest' | 'zoom' };
export type RecapFileRow = { id: string; title: string; fileName: string; size: number; href: string };

function Result({ state }: { state: ActionState }) {
  if (state.status === 'success')
    return (
      <p role="status" className="text-green-ink m-0 text-sm font-semibold">
        {state.message}
      </p>
    );
  if (state.status === 'error' && state.message)
    return (
      <p role="alert" className="text-red m-0 text-sm font-semibold">
        {state.message}
      </p>
    );
  return null;
}

/** Tick the visitors who came; unticked ones are left out of the recap and don't get it by email. */
export function RecapVisitors({ meetingId, visitors }: { meetingId: string; visitors: RecapVisitorChoice[] }) {
  const [state, action] = useActionState(saveRecapVisitors, idle);
  return (
    <form action={action} className="flex flex-col gap-3" aria-labelledby="rv-h">
      <h3 id="rv-h" className="font-display m-0 text-lg font-extrabold">
        Visitors in this recap
      </h3>
      <input type="hidden" name="meetingId" value={meetingId} />
      {visitors.length ? (
        <>
          <p className="text-ink-muted m-0 text-sm">
            The site lists everyone who asked to visit this meeting and every visitor from the Zoom report. Untick anyone who didn’t come: they are left out of
            the recap (and the thank-you to whoever invited them), and they don’t get the email.
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {visitors.map((v) => (
              <li key={v.key}>
                <input type="hidden" name="all" value={v.key} />
                <label className="flex min-h-11 items-center gap-2.5">
                  <input type="checkbox" name="show" value={v.key} defaultChecked={v.shown} className="h-5 w-5 flex-none accent-[var(--teal)]" />
                  <span>
                    <strong>{v.name}</strong>
                    {v.business ? ` · ${v.business}` : ''}
                    <span className="text-ink-muted text-sm"> · {v.source === 'zoom' ? 'from the Zoom report' : 'asked to visit'}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pendingText="Saving…" className="btn btn-outline btn-sm">
              Save visitors
            </SubmitButton>
            <Result state={state} />
          </div>
        </>
      ) : (
        <p className="text-ink-muted m-0 text-sm">No visitors are listed for this meeting.</p>
      )}
    </form>
  );
}

/** The heading, message and download links at the bottom of the recap, plus the files uploaded for it. */
export function RecapMessage({
  meetingId,
  title,
  message,
  chosen,
  files,
}: {
  meetingId: string;
  title: string;
  message: string;
  chosen: string[];
  files: RecapFileRow[];
}) {
  const [state, action] = useActionState(saveRecapMessage, idle);
  const titleId = useId();
  const messageId = useId();
  // Ticked files keep the order they were chosen in.
  const ordered = [...chosen.flatMap((id) => files.filter((f) => f.id === id)), ...files.filter((f) => !chosen.includes(f.id))];
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-3" aria-labelledby="rm-h">
        <h3 id="rm-h" className="font-display m-0 text-lg font-extrabold">
          Your message at the bottom
        </h3>
        <p className="text-ink-muted m-0 text-sm">
          Shown near the end of the recap, styled like the other sections, for this meeting’s recap only. Leave a blank line between paragraphs. Write **two
          stars** around words to make them bold; web and email addresses become links.
        </p>
        <input type="hidden" name="meetingId" value={meetingId} />
        <div>
          <label className="label" htmlFor={titleId}>
            Heading (optional)
          </label>
          <input id={titleId} name="title" className="field" maxLength={120} defaultValue={title} placeholder="e.g. Forms for new members" />
        </div>
        <div>
          <label className="label" htmlFor={messageId}>
            Message
          </label>
          <textarea id={messageId} name="message" rows={6} className="field" maxLength={5000} defaultValue={message} />
        </div>
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="label">Download links under the message</legend>
          {ordered.length ? (
            ordered.map((f) => (
              <label key={f.id} className="flex min-h-11 items-center gap-2.5">
                <input type="checkbox" name="file" value={f.id} defaultChecked={chosen.includes(f.id)} className="h-5 w-5 flex-none accent-[var(--teal)]" />
                <span>
                  {f.title} <span className="text-ink-muted text-sm">· {f.fileName}</span>
                </span>
              </label>
            ))
          ) : (
            <p className="text-ink-muted m-0 text-sm">No files uploaded yet. Upload a form below, then tick it here.</p>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pendingText="Saving…" className="btn btn-primary btn-sm">
            Save message
          </SubmitButton>
          <Result state={state} />
        </div>
      </form>
      <RecapFiles files={files} />
    </div>
  );
}

/** Upload a form (or any document) to the website; it can then be linked from any recap. */
function RecapFiles({ files }: { files: RecapFileRow[] }) {
  const router = useRouter();
  const fileId = useId();
  const nameId = useId();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const types = Object.keys(RECAP_FILE_TYPES);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    const title = String(data.get('title') ?? '').trim();
    if (!(file instanceof File) || !file.size) return setMsg({ tone: 'error', text: 'Choose a file.' });
    const ext = fileExtension(file.name);
    const type = RECAP_FILE_TYPES[ext];
    if (!type) return setMsg({ tone: 'error', text: 'Use a PDF, Word, Excel, PowerPoint, JPG, PNG or text file.' });
    if (file.size > RECAP_FILE_MAX_BYTES) return setMsg({ tone: 'error', text: 'That file is over 20 MB. Please use a smaller file.' });
    setBusy(true);
    setMsg({ tone: 'info', text: 'Uploading…' });
    try {
      const path = `recap/${crypto.randomUUID()}.${ext}`;
      const { error } = await createClient().storage.from('recap-files').upload(path, file, { contentType: type.type });
      if (error) throw error;
      const r = await addRecapFile({ path, title: title || file.name.replace(/\.[^.]+$/, ''), fileName: file.name, size: file.size });
      setMsg({ tone: r.status === 'success' ? 'success' : 'error', text: r.message ?? 'Upload failed. Please try again.' });
      if (r.status === 'success') {
        form.reset();
        router.refresh();
      }
    } catch {
      setMsg({ tone: 'error', text: 'Upload failed. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border-line flex flex-col gap-3 rounded-[14px] border p-4" aria-labelledby="rf-h">
      <h3 id="rf-h" className="font-display m-0 text-lg font-extrabold">
        Files to download
      </h3>
      <p className="text-ink-muted m-0 text-sm">
        Upload forms or documents (PDF, Word, Excel, PowerPoint, images; up to 20 MB). Anyone with the recap can download them, visitors included, with a link
        on this website.
      </p>
      {files.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <a href={f.href} target="_blank" rel="noopener noreferrer" className="font-semibold">
                {f.title}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <span className="text-ink-muted text-sm">
                {f.fileName} · {fileSize(f.size)}
              </span>
              <form action={removeRecapFile}>
                <input type="hidden" name="id" value={f.id} />
                <button type="submit" className="text-red cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold underline">
                  Delete<span className="sr-only"> {f.title}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3" aria-label="Upload a file">
        {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor={fileId}>
              File
            </label>
            <input id={fileId} name="file" type="file" className="field" accept={types.map((t) => `.${t}`).join(',')} />
          </div>
          <div>
            <label className="label" htmlFor={nameId}>
              Name shown in the email
            </label>
            <input id={nameId} name="title" className="field" maxLength={120} placeholder="e.g. Membership application form" />
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-outline btn-sm" disabled={busy}>
            {busy ? 'Uploading…' : 'Upload file'}
          </button>
        </div>
      </form>
    </section>
  );
}
