'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useId, useState } from 'react';
import { addMyMaterialFile, addMyMaterialLink } from '@/app/actions/presenter';
import { addSlideFile, addVideoOrLink, moveSlideMedia, removeSlideMedia } from '@/app/actions/slides';
import { SelectField, SubmitButton, TextField } from '@/components/forms';
import { Notice } from '@/components/ui';
import { MEDIA_MAX_BYTES, MEDIA_TYPES, PDF_MAX_PAGES, POWERPOINT_MAX_BYTES, PPTX_TYPE, PPT_TYPE, UPLOAD_ACCEPT, isCanvaUrl, powerPointExt } from '@/lib/slides';
import { createClient } from '@/lib/supabase/browser';
import { idle } from '@/lib/validation';
import { countPdfPages } from '../../SlideWidgets';

type Option = { key: string; label: string };
export type MediaRow = {
  id: string;
  kind: 'image' | 'pdf' | 'youtube' | 'powerpoint' | 'link';
  title: string | null;
  afterSlide: string;
  pageCount: number | null;
  url?: string | null;
  /** Who added it, when it wasn't an admin (presenters add their own on the Meetings page). */
  by?: string | null;
};

export const kindLabel = { image: 'Image', pdf: 'PDF', youtube: 'YouTube video', powerpoint: 'PowerPoint', link: 'Website' } as const;
/** "Canva presentation" for Canva links (owner, 2026-12-04), otherwise the kind. */
export const labelOf = (m: { kind: keyof typeof kindLabel; url?: string | null }) =>
  m.kind === 'link' && isCanvaUrl(m.url) ? 'Canva presentation' : kindLabel[m.kind];

function AfterSelect({ name, options, defaultValue, id, error }: { name: string; options: Option[]; defaultValue: string; id?: string; error?: string }) {
  return (
    <SelectField name={name} id={id} label="Show after" defaultValue={defaultValue} error={error}>
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </SelectField>
  );
}

/** A presenter adding to their own slot (Meetings page): files go to their own folder and admins are emailed. */
export type PresenterMode = { userId: string; slot: 'education' | 'presentation' };

export function UploadForm({
  meetingId,
  options,
  fixedAfter,
  name = 'Upload an image, PDF or PowerPoint',
  presenter,
}: {
  meetingId: string;
  options: Option[];
  fixedAfter?: string;
  name?: string;
  presenter?: PresenterMode;
}) {
  const router = useRouter();
  const fileId = useId();
  const [msg, setMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    if (!(file instanceof File) || !file.size) return setMsg({ tone: 'error', text: 'Choose an image, PDF or PowerPoint file.' });
    const ppt = powerPointExt(file);
    if (!ppt && !(MEDIA_TYPES as readonly string[]).includes(file.type))
      return setMsg({ tone: 'error', text: 'Use a JPG, PNG, WebP or GIF image, a PDF, or a PowerPoint (.ppt or .pptx).' });
    if (ppt && file.size > POWERPOINT_MAX_BYTES)
      return setMsg({
        tone: 'error',
        text: 'That PowerPoint is over 10 MB, the most Microsoft’s viewer can show. Please make it smaller (for example compress its pictures) or save it as a PDF.',
      });
    if (file.size > MEDIA_MAX_BYTES) return setMsg({ tone: 'error', text: 'That file is over 20 MB. Please use a smaller file.' });
    const kind = ppt ? 'powerpoint' : file.type === 'application/pdf' ? 'pdf' : 'image';
    setBusy(true);
    try {
      let pageCount: number | null = null;
      if (kind === 'pdf') {
        setMsg({ tone: 'info', text: 'Reading the PDF…' });
        pageCount = await countPdfPages(file);
        if (pageCount > PDF_MAX_PAGES) {
          setMsg({ tone: 'error', text: `That PDF has ${pageCount} pages. Please use one with ${PDF_MAX_PAGES} pages or fewer.` });
          return;
        }
      }
      setMsg({ tone: 'info', text: 'Uploading…' });
      const ext = ppt ?? (kind === 'pdf' ? 'pdf' : (file.type.split('/')[1] ?? 'img').replace('jpeg', 'jpg'));
      const path = presenter ? `${meetingId}/${presenter.userId}/${crypto.randomUUID()}.${ext}` : `${meetingId}/${crypto.randomUUID()}.${ext}`;
      const contentType = ppt === 'pptx' ? PPTX_TYPE : ppt === 'ppt' ? PPT_TYPE : file.type;
      const { error } = await createClient().storage.from('slide-media').upload(path, file, { contentType });
      if (error) throw error;
      const title = String(data.get('title') ?? '');
      const res = presenter
        ? await addMyMaterialFile({ meetingId, slot: presenter.slot, kind, path, title, pageCount })
        : await addSlideFile({ meetingId, kind, path, title, afterSlide: String(data.get('afterSlide') ?? ''), pageCount });
      if (res.status !== 'success') {
        setMsg({ tone: 'error', text: presenter && res.message ? res.message : 'Upload failed. Please try again.' });
        return;
      }
      setMsg({ tone: 'success', text: res.message ?? 'Added.' });
      form.reset();
      router.refresh();
    } catch {
      setMsg({ tone: 'error', text: presenter ? 'Upload failed. Please refresh the page and try again.' : 'Upload failed. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3" aria-label={name}>
      <h3 className="h3 m-0">{fixedAfter ? 'Upload an image, PDF or PowerPoint' : name}</h3>
      <p className="text-ink-muted m-0 text-sm">
        JPG, PNG, WebP, GIF or PDF, up to 20 MB. Each PDF page becomes its own slide (up to {PDF_MAX_PAGES} pages), so a presenter can step through it with the
        clicker.
      </p>
      <p className="text-ink-muted m-0 text-sm">
        PowerPoint (.ppt or .pptx), up to 10 MB: it plays inside one slide in Microsoft’s free online viewer, with its own arrows to step through it. Click into
        it first, then the arrow keys move through the PowerPoint. Click outside it to go back to the meeting slides. Saving as a PDF keeps the clicker working
        slide by slide.
      </p>
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={fileId} className="label">
          File
        </label>
        <input id={fileId} name="file" type="file" accept={UPLOAD_ACCEPT} className="field py-2" disabled={busy} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField name="title" id={`${fileId}-title`} label="Title (optional)" maxLength={120} />
        {fixedAfter ? (
          <input type="hidden" name="afterSlide" value={fixedAfter} />
        ) : (
          <AfterSelect name="afterSlide" id={`${fileId}-after`} options={options} defaultValue="ten_minute" />
        )}
      </div>
      <div>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Working…' : 'Add to slides'}
        </button>
      </div>
    </form>
  );
}

export function LinkForm({
  meetingId,
  options,
  fixedAfter,
  name = 'Add a YouTube video or website',
  presenter,
}: {
  meetingId: string;
  options: Option[];
  fixedAfter?: string;
  name?: string;
  presenter?: PresenterMode;
}) {
  const uid = useId();
  const [state, action] = useActionState(presenter ? addMyMaterialLink : addVideoOrLink, idle);
  const errors = state.errors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-3" aria-label={name} key={state.status === 'success' ? state.message : 'yt'}>
      <h3 className="h3 m-0">{fixedAfter ? 'Add a YouTube video, Canva presentation or website' : name}</h3>
      {state.status === 'success' ? <Notice tone="success">{state.message}</Notice> : null}
      {state.status === 'error' && state.message ? <Notice tone="error">{state.message}</Notice> : null}
      <input type="hidden" name="meetingId" value={meetingId} />
      {presenter ? <input type="hidden" name="slot" value={presenter.slot} /> : null}
      <TextField
        name="link"
        id={`${uid}-url`}
        label="YouTube, Canva or website link"
        placeholder="https://…"
        defaultValue={state.status === 'error' ? state.values?.link : ''}
        error={errors.link}
        help="YouTube videos play in the slide (a link with ?t=90 starts there). Canva: in Canva choose Share, set access to “Anyone with the link can view”, copy the link and paste it here; the whole presentation shows full size in the slide. Other websites show in the slide too, with an “Open in a new window” button for sites that don’t allow it."
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          name="title"
          id={`${uid}-title`}
          label="Title (optional)"
          maxLength={120}
          defaultValue={state.status === 'error' ? state.values?.title : ''}
          error={errors.title}
        />
        {fixedAfter ? (
          <input type="hidden" name="afterSlide" value={fixedAfter} />
        ) : (
          <AfterSelect
            name="afterSlide"
            id={`${uid}-after`}
            options={options}
            defaultValue={state.status === 'error' ? (state.values?.afterSlide ?? 'announcements') : 'announcements'}
            error={errors.afterSlide}
          />
        )}
      </div>
      <div>
        <SubmitButton pendingText="Adding…">Add link</SubmitButton>
      </div>
    </form>
  );
}

const presentations = [
  { slot: 'five_minute', title: '5-minute presentation', help: 'Shown as “Open in a new tab” buttons on the 5-minute presentation slide.' },
  { slot: 'ten_minute', title: '10-minute presentation', help: 'Shown as “Open in a new tab” buttons on the 10-minute presentation slide.' },
] as const;

function MediaList({ media, label, name }: { media: MediaRow[]; label: (k: string) => string; name: string }) {
  if (!media.length) return <p className="text-ink-muted m-0">Nothing added yet.</p>;
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label={name}>
      {media.map((m) => (
        <li key={m.id} className="border-line-soft flex flex-wrap items-center gap-3 border-t py-3">
          <div className="min-w-0 flex-1">
            <p className="m-0 font-semibold">{m.title || labelOf(m)}</p>
            <p className="text-ink-muted m-0 text-sm">
              {labelOf(m)}
              {m.kind === 'pdf' && m.pageCount ? ` · ${m.pageCount} page${m.pageCount === 1 ? '' : 's'}` : ''} · after “{label(m.afterSlide)}”
              {m.by ? ` · added by ${m.by}` : ''}
            </p>
          </div>
          <form action={removeSlideMedia}>
            <input type="hidden" name="id" value={m.id} />
            <input type="hidden" name="kind" value={m.kind} />
            <SubmitButton pendingText="Removing…" className="btn btn-outline btn-sm">
              Remove<span className="sr-only"> {m.title || labelOf(m)}</span>
            </SubmitButton>
          </form>
        </li>
      ))}
    </ul>
  );
}

/** Upload or link the presenter's materials for the 5- and 10-minute presentations. */
export function PresentationMaterials({ meetingId, options, media }: { meetingId: string; options: Option[]; media: MediaRow[] }) {
  return (
    <>
      {presentations.map((p) => (
        <SlotMaterials key={p.slot} meetingId={meetingId} slot={p.slot} options={options} media={media} />
      ))}
    </>
  );
}

/**
 * One presentation's materials (list, upload, link), as an admin. Used by Customize slides and by Admin → Meetings →
 * a meeting (owner, 2026-11-23). `compact`: a smaller heading, inside another card.
 */
export function SlotMaterials({
  meetingId,
  slot,
  options,
  media,
  compact = false,
  name,
}: {
  meetingId: string;
  slot: 'five_minute' | 'ten_minute';
  options: Option[];
  media: MediaRow[];
  compact?: boolean;
  /** "10-minute presentation" when the first slot is a 10-minute business presentation (owner, 2026-12-07). */
  name?: string;
}) {
  const p = presentations.find((x) => x.slot === slot)!;
  const title = name ?? p.title;
  const help = name ? `Shown as “Open in a new tab” buttons on the ${name} slide.` : p.help;
  const label = (k: string) => options.find((o) => o.key === k)?.label ?? presentations.find((x) => x.slot === k)?.title ?? k;
  const Wrap = compact ? 'div' : 'section';
  return (
    <Wrap
      className={compact ? 'border-line-soft flex flex-col gap-4 border-t pt-4' : 'card flex flex-col gap-5 p-5'}
      aria-labelledby={`${meetingId}-${p.slot}-h`}
      {...(compact ? { role: 'group' } : {})}
    >
      <div>
        {compact ? (
          <h3 id={`${meetingId}-${p.slot}-h`} className="font-display m-0 text-base font-bold">
            Materials for the {title}
          </h3>
        ) : (
          <h2 id={`${meetingId}-${p.slot}-h`} className="h2 m-0 text-2xl">
            Materials for the {title}
          </h2>
        )}
        <p className={`text-ink-muted m-0 mt-1 ${compact ? 'text-sm' : ''}`}>
          Image, PDF, PowerPoint, YouTube video or website from the presenter. Presenters can also add their own on the Meetings page or under My Presentations
          in their profile until the meeting starts. {help} The presentation’s timer shows on top of these slides.
        </p>
      </div>
      <MediaList media={media.filter((m) => m.afterSlide === p.slot)} label={label} name={`Materials for the ${title}`} />
      <div className={`grid grid-cols-1 gap-8 ${compact ? '' : 'lg:grid-cols-2'}`}>
        <UploadForm meetingId={meetingId} options={options} fixedAfter={p.slot} name={`Upload for the ${title}`} />
        <LinkForm meetingId={meetingId} options={options} fixedAfter={p.slot} name={`Video or website for the ${title}`} />
      </div>
    </Wrap>
  );
}

export function SlideMediaManager({ meetingId, options, media }: { meetingId: string; options: Option[]; media: MediaRow[] }) {
  const label = (k: string) => options.find((o) => o.key === k)?.label ?? k;
  return (
    <section className="card flex flex-col gap-6 p-5" aria-labelledby="media-h">
      <div>
        <h2 id="media-h" className="h2 m-0 text-2xl">
          Other added slides
        </h2>
        <p className="text-ink-muted m-0 mt-1">Any other images, PDFs, YouTube videos or websites for this meeting, shown after the slide you choose.</p>
      </div>
      {media.length ? (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Added slides list">
          {media.map((m) => (
            <li key={m.id} className="border-line-soft flex flex-wrap items-end gap-3 border-t py-3">
              <div className="min-w-0 flex-1">
                <p className="m-0 font-semibold">{m.title || labelOf(m)}</p>
                <p className="text-ink-muted m-0 text-sm">
                  {labelOf(m)}
                  {m.kind === 'pdf' && m.pageCount ? ` · ${m.pageCount} page${m.pageCount === 1 ? '' : 's'}` : ''} · after “{label(m.afterSlide)}”
                </p>
              </div>
              <form action={moveSlideMedia} className="flex items-end gap-2" aria-label={`Move ${m.title || labelOf(m)}`}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="kind" value={m.kind} />
                <input type="hidden" name="kind" value={m.kind} />
                <AfterSelect name="afterSlide" id={`after-${m.id}`} options={options} defaultValue={m.afterSlide} />
                <SubmitButton pendingText="Moving…" className="btn btn-outline btn-sm">
                  Move
                </SubmitButton>
              </form>
              <form action={removeSlideMedia}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="kind" value={m.kind} />
                <input type="hidden" name="kind" value={m.kind} />
                <SubmitButton pendingText="Removing…" className="btn btn-outline btn-sm">
                  Remove<span className="sr-only"> {m.title || labelOf(m)}</span>
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted m-0">No added slides yet.</p>
      )}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <UploadForm meetingId={meetingId} options={options} />
        <LinkForm meetingId={meetingId} options={options} />
      </div>
    </section>
  );
}
