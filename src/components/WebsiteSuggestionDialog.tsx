'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { sendWebsiteSuggestion } from '@/app/actions/suggestions';
import { site } from '@/lib/content';
import { idle, suggestionKinds } from '@/lib/validation';
import { SubmitButton, TextArea, TextField } from './forms';

/**
 * "Suggest a Website Change" (owner, 2026-12-08). One pop-up per page, mounted in the header for signed-in members; the
 * Support menu item and the button on Contact Us open it with `openWebsiteSuggestion()`. The member says what kind of
 * suggestion it is, where on the site (filled in with the page they are on) and what they'd like. Saved for the website
 * team, who check new suggestions every day. No email is sent.
 */
const OPEN_EVENT = 'barp:website-suggestion';

export function openWebsiteSuggestion() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** The page's own name, from the tab title ("Meetings · BARP" → "Meetings"). */
function pageName() {
  const t = document.title.split(` · ${site.shortName}`)[0]?.trim() ?? '';
  return t && t !== site.name ? t : '';
}

function SuggestionForm({ area, pagePath, onDone }: { area: string; pagePath: string; onDone: () => void }) {
  const [state, action] = useActionState(sendWebsiteSuggestion, idle);
  const v = state.status === 'error' ? state.values : undefined;

  if (state.status === 'success') {
    return (
      <div className="flex flex-col items-start gap-4">
        <p role="status" className="bg-green-tint text-green-ink m-0 rounded-xl p-4 font-semibold">
          {state.message}
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onDone}>
          Done
        </button>
      </div>
    );
  }

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="pagePath" value={pagePath} />
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="font-display mb-2 p-0 font-bold">What kind of suggestion is it?</legend>
        <div className="flex flex-wrap gap-2">
          {suggestionKinds.map((k) => (
            <label
              key={k.value}
              className="border-line has-[:checked]:border-teal has-[:checked]:bg-teal-tint flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 font-semibold"
            >
              <input type="radio" name="kind" value={k.value} defaultChecked={(v?.kind ?? 'change') === k.value} className="accent-[#0c7b74]" />
              {k.label}
            </label>
          ))}
        </div>
        {state.errors?.kind ? <p className="text-red m-0 text-sm font-semibold">{state.errors.kind}</p> : null}
      </fieldset>
      <TextField
        id="suggest-area"
        name="area"
        label="Which page or part of the website?"
        defaultValue={v?.area ?? area}
        maxLength={200}
        help="Filled in with the page you are on. Change it if your idea is about another page."
        error={state.errors?.area}
      />
      <TextArea
        id="suggest-text"
        name="suggestion"
        label="What would you like changed?"
        required
        rows={6}
        maxLength={4000}
        defaultValue={v?.suggestion ?? ''}
        help="Tell us what you’d like, or what went wrong and what you expected. The more detail, the better."
        error={state.errors?.suggestion}
      />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Sending…">Send suggestion</SubmitButton>
        {state.status === 'error' && state.message ? (
          <span role="alert" className="text-red text-sm font-semibold">
            {state.message}
          </span>
        ) : null}
      </div>
    </form>
  );
}

export function WebsiteSuggestionDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const [where, setWhere] = useState({ area: '', pagePath: '' });

  useEffect(() => {
    const onOpen = () => {
      setWhere({ area: pageName(), pagePath: window.location.pathname });
      setRound((r) => r + 1);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Not on the page until first opened, and only named while open, so it never clashes with a page's own labels.
  if (round === 0) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby={open ? 'suggest-dialog-title' : undefined}
      onClose={() => setOpen(false)}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="bg-canvas text-ink m-auto max-h-[calc(100dvh-32px)] w-[min(640px,calc(100%-32px))] max-w-none overflow-y-auto rounded-[20px] border-0 p-0 backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="suggest-dialog-title" className="font-display m-0 text-[clamp(22px,3vw,28px)] font-extrabold">
              Suggest a Website Change
            </h2>
            <p className="text-ink-soft m-0">An idea for the website, or something that isn’t working? Tell the website team.</p>
          </div>
          <button type="button" className="btn btn-outline btn-sm flex-none" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        {open ? <SuggestionForm key={round} area={where.area} pagePath={where.pagePath} onDone={() => setOpen(false)} /> : null}
      </div>
    </dialog>
  );
}

/** A button that opens the pop-up (Contact Us page). */
export function SuggestWebsiteChangeButton({ className = 'btn btn-primary' }: { className?: string }) {
  return (
    <button type="button" className={className} aria-haspopup="dialog" onClick={openWebsiteSuggestion}>
      Suggest a Website Change
    </button>
  );
}
