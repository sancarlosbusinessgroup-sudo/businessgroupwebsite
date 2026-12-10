'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveReviewPage, type ToolResult } from '@/app/actions/tools';
import { CopyButton, StatusLine } from '@/components/tools/client';
import { PageControls } from '@/components/tools/PageControls';
import type { ToolProfile } from '@/lib/data/tools';

type Saved = {
  businessName: string;
  googleReviewUrl: string;
  showOnProfile: boolean;
  active: boolean;
  adminOff: boolean;
  visits: number;
  googleTaps: number;
};

export function ReviewPageEditor({ me, page, aiOn }: { me: ToolProfile; page: Saved | null; aiOn: boolean }) {
  const router = useRouter();
  const [businessName, setBusinessName] = useState(page?.businessName ?? me.business);
  const [url, setUrl] = useState(page?.googleReviewUrl ?? '');
  const [showOnProfile, setShowOnProfile] = useState(page?.showOnProfile ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ToolResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const r = await saveReviewPage({ businessName, googleReviewUrl: url, showOnProfile });
    setBusy(false);
    setResult(r);
    setErrors(r.ok ? {} : (r.errors ?? {}));
    if (r.ok) router.refresh();
  }

  const ask = `Hi! Thank you for choosing ${businessName || me.business}. If you have a minute, I'd really appreciate a Google review: ${me.reviewPageUrl}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <form
          noValidate
          className="card flex flex-col gap-5 p-6"
          aria-labelledby="rp-form-h"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h2 id="rp-form-h" className="h3 m-0">
            {page ? 'Edit your review page' : 'Make your review page'}
          </h2>
          <div>
            <label className="label" htmlFor="rp-business">
              Business name clients see
            </label>
            <input
              id="rp-business"
              className="field"
              maxLength={120}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              aria-invalid={errors.businessName ? true : undefined}
            />
            {errors.businessName ? <p className="error-text m-0">{errors.businessName}</p> : null}
          </div>
          <div>
            <label className="label" htmlFor="rp-url">
              Your Google review link
            </label>
            <input
              id="rp-url"
              className="field"
              type="url"
              maxLength={500}
              value={url}
              placeholder="https://g.page/r/…/review"
              onChange={(e) => setUrl(e.target.value)}
              aria-invalid={errors.googleReviewUrl ? true : undefined}
              aria-describedby="rp-url-help"
            />
            {errors.googleReviewUrl ? (
              <p className="error-text m-0">{errors.googleReviewUrl}</p>
            ) : (
              <p className="help m-0" id="rp-url-help">
                Where to find it: search for your business on Google while signed in, or open your Google Business Profile, then choose{' '}
                <strong>Ask for reviews</strong> (or “Get more reviews”) and copy the link.
              </p>
            )}
          </div>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={showOnProfile} onChange={(e) => setShowOnProfile(e.target.checked)} className="mt-1" />
            <span>Show a “Leave a review” button on my BARP profile</span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : page ? 'Save changes' : 'Make my review page'}
            </button>
            <StatusLine result={result} />
          </div>
        </form>

        <section className="card flex flex-col gap-3 p-6" aria-labelledby="rp-how-h">
          <h2 id="rp-how-h" className="h3 m-0">
            What your clients see
          </h2>
          <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5">
            <li>Who’s asking (your name, photo and business) and that it takes about a minute.</li>
            <li>Three short questions, answered in their own words.</li>
            <li>Their star rating.</li>
            <li>
              Their answers joined into one review they can edit.{' '}
              {aiOn ? 'A “Tidy up” button fixes spelling and flow, without adding anything.' : 'A “Tidy up” button appears once the AI is switched on.'}
            </li>
            <li>“Copy and open Google”: their text is copied and your Google review form opens. They paste, tap their stars and post.</li>
          </ol>
          <p className="text-ink-muted m-0 text-sm">
            Google’s rules shape this page: no tool can post a review for someone, every client gets the same Google button whatever rating they choose, and
            there are no rewards for reviewing. Nothing clients type is saved.
          </p>
        </section>
      </div>

      <aside className="flex flex-col gap-6">
        <section className="card flex flex-col gap-4 p-6" aria-labelledby="rp-share-h">
          <h2 id="rp-share-h" className="h3 m-0">
            Share it
          </h2>
          {page ? (
            <PageControls
              kind="review"
              url={me.reviewPageUrl}
              active={page.active}
              adminOff={page.adminOff}
              visits={page.visits}
              tapsLabel={`${page.googleTaps} sent to Google`}
              qrFile={`${me.slug}-review-page-qr.png`}
            />
          ) : (
            <p className="text-ink-soft m-0">
              Make your page and its address appears here: <span className="font-mono text-sm break-all">{me.reviewPageUrl}</span>
            </p>
          )}
        </section>
        {page ? (
          <section className="card flex flex-col gap-3 p-6" aria-labelledby="rp-ask-h">
            <h2 id="rp-ask-h" className="h3 m-0">
              Ask a client
            </h2>
            <p className="bg-teal-tint text-ink m-0 rounded-xl p-3 text-[15px]">{ask}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={ask} label="Copy message" />
              <a className="btn btn-outline btn-sm" href={`sms:?&body=${encodeURIComponent(ask)}`}>
                Text it
              </a>
              <a className="btn btn-outline btn-sm" href={`mailto:?subject=${encodeURIComponent('A quick favor')}&body=${encodeURIComponent(ask)}`}>
                Email it
              </a>
            </div>
            <p className="text-ink-muted m-0 text-sm">Ask after the job is done, not while the client is still with you.</p>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
