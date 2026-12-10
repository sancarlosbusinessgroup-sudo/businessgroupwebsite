'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveLinkPage, type ToolResult } from '@/app/actions/tools';
import { StatusLine } from '@/components/tools/client';
import { PageControls } from '@/components/tools/PageControls';
import type { ToolProfile } from '@/lib/data/tools';
import { buttonHref, buttonKinds, kindOf, newButtonId, pageThemes, type ButtonKind, type PageButton } from '@/lib/tools/member-pages';

type Saved = {
  businessName: string;
  headline: string;
  theme: string;
  showOnProfile: boolean;
  buttons: PageButton[];
  active: boolean;
  adminOff: boolean;
  visits: number;
  taps: Record<string, number>;
};

export function LinkPageEditor({ me, page, starter }: { me: ToolProfile; page: Saved | null; starter: PageButton[] }) {
  const router = useRouter();
  const [businessName, setBusinessName] = useState(page?.businessName ?? me.business);
  const [headline, setHeadline] = useState(page?.headline ?? '');
  const [theme, setTheme] = useState(page?.theme ?? 'teal');
  const [showOnProfile, setShowOnProfile] = useState(page?.showOnProfile ?? true);
  const [buttons, setButtons] = useState<PageButton[]>(page?.buttons ?? starter);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ToolResult | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (i: number, patch: Partial<PageButton>) => setButtons((b) => b.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, by: -1 | 1) =>
    setButtons((b) => {
      const j = i + by;
      if (j < 0 || j >= b.length) return b;
      const next = [...b];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  async function save() {
    setBusy(true);
    const r = await saveLinkPage({ businessName, headline, theme: theme as (typeof pageThemes)[number]['value'], showOnProfile, buttons });
    setBusy(false);
    setResult(r);
    setErrors(r.ok ? {} : (r.errors ?? {}));
    if (r.ok) router.refresh();
  }

  const totalTaps = page ? Object.values(page.taps).reduce((a, b) => a + (Number(b) || 0), 0) : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <form
        noValidate
        className="card flex flex-col gap-5 p-6"
        aria-labelledby="lp-form-h"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 id="lp-form-h" className="h3 m-0">
          {page ? 'Edit your page' : 'Make your page'}
        </h2>
        <p className="text-ink-soft m-0 text-[15px]">
          The top of the page is your digital card: your photo, name and business, with a <strong>Save my contact</strong> button that adds you to the visitor’s
          phone (only the phone, email and website you put on the page below).
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="lp-business">
              Business name
            </label>
            <input
              id="lp-business"
              className="field"
              maxLength={120}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              aria-invalid={errors.businessName ? true : undefined}
            />
            {errors.businessName ? <p className="error-text m-0">{errors.businessName}</p> : null}
          </div>
          <div>
            <label className="label" htmlFor="lp-theme">
              Colour
            </label>
            <select id="lp-theme" className="field" value={theme} onChange={(e) => setTheme(e.target.value)}>
              {pageThemes.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="lp-headline">
            One-line headline (optional)
          </label>
          <input
            id="lp-headline"
            className="field"
            maxLength={160}
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Helping San Carlos families buy and sell with confidence"
          />
        </div>

        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="label">Buttons, top to bottom</legend>
          {buttons.length === 0 ? <p className="text-ink-muted m-0">No buttons yet. Add your first one below.</p> : null}
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {buttons.map((b, i) => {
              const k = kindOf(b.kind);
              const err =
                errors[`buttons.${i}.value`] ??
                errors[`buttons.${i}.label`] ??
                (b.value && !buttonHref(b) ? 'That doesn’t look right for this kind of button' : '');
              return (
                <li key={b.id} className="border-line flex flex-col gap-2 rounded-xl border p-3">
                  <div className="grid gap-2 sm:grid-cols-[150px_1fr]">
                    <div>
                      <label className="sr-only" htmlFor={`lp-kind-${b.id}`}>
                        Button {i + 1} kind
                      </label>
                      <select
                        id={`lp-kind-${b.id}`}
                        className="field"
                        value={b.kind}
                        onChange={(e) => {
                          const nk = kindOf(e.target.value);
                          update(i, { kind: e.target.value as ButtonKind, label: b.label === k.label || !b.label ? nk.label : b.label });
                        }}
                      >
                        {buttonKinds.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="sr-only" htmlFor={`lp-label-${b.id}`}>
                        Button {i + 1} label
                      </label>
                      <input
                        id={`lp-label-${b.id}`}
                        className="field"
                        maxLength={40}
                        value={b.label}
                        placeholder="Button label"
                        onChange={(e) => update(i, { label: e.target.value })}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="sr-only" htmlFor={`lp-value-${b.id}`}>
                      Button {i + 1} {k.input === 'phone' ? 'phone number' : k.input === 'email' ? 'email address' : 'web address'}
                    </label>
                    <input
                      id={`lp-value-${b.id}`}
                      className="field"
                      maxLength={500}
                      type={k.input === 'email' ? 'email' : k.input === 'phone' ? 'tel' : 'url'}
                      value={b.value}
                      placeholder={k.placeholder}
                      aria-invalid={err ? true : undefined}
                      onChange={(e) => update(i, { value: e.target.value })}
                    />
                    {err ? <p className="error-text m-0">{err}</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                      aria-label={`Move button ${i + 1} up`}
                    >
                      ↑ Up
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={i === buttons.length - 1}
                      onClick={() => move(i, 1)}
                      aria-label={`Move button ${i + 1} down`}
                    >
                      ↓ Down
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setButtons((x) => x.filter((_, j) => j !== i))}
                      aria-label={`Remove button ${i + 1}`}
                    >
                      Remove
                    </button>
                    {page?.taps[b.id] ? <span className="text-ink-muted text-sm">{page.taps[b.id]} taps</span> : null}
                  </div>
                </li>
              );
            })}
          </ol>
          {buttons.length < 20 ? (
            <button
              type="button"
              className="btn btn-outline self-start"
              onClick={() => setButtons((b) => [...b, { id: newButtonId(b), kind: 'website', label: 'Website', value: '' }])}
            >
              + Add a button
            </button>
          ) : null}
        </fieldset>

        <label className="flex items-start gap-2">
          <input type="checkbox" checked={showOnProfile} onChange={(e) => setShowOnProfile(e.target.checked)} className="mt-1" />
          <span>Show a “My links” button on my BARP profile</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : page ? 'Save changes' : 'Make my page'}
          </button>
          <StatusLine result={result} />
        </div>
      </form>

      <aside className="card flex flex-col gap-4 p-6" aria-labelledby="lp-share-h">
        <h2 id="lp-share-h" className="h3 m-0">
          Share it
        </h2>
        {page ? (
          <PageControls
            kind="links"
            url={me.linkPageUrl}
            active={page.active}
            adminOff={page.adminOff}
            visits={page.visits}
            tapsLabel={`${totalTaps} button tap${totalTaps === 1 ? '' : 's'}`}
            qrFile={`${me.slug}-link-page-qr.png`}
          />
        ) : (
          <p className="text-ink-soft m-0">
            Make your page and its address appears here: <span className="font-mono text-sm break-all">{me.linkPageUrl}</span>
          </p>
        )}
        <p className="text-ink-muted m-0 text-sm">
          Visits and taps are counts only: nothing about who visited is kept. The page isn’t listed in Google; only people with the link or QR code find it.
        </p>
      </aside>
    </div>
  );
}
