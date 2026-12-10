'use client';

import { useState } from 'react';
import { polishReview, recordPageHit } from '@/app/actions/tools';
import { REVIEW_TEXT_MAX } from '@/lib/tools/ai-tools';
import { joinAnswers, reviewQuestions as questions } from '@/lib/tools/member-pages';

/**
 * The client's side of a review page (owner, 2026-12-10). Neutral questions in the client's own words; the AI only tidies
 * (and is optional); every rating gets the same Google button (no "review gating"). Nothing typed here is sent anywhere
 * except, if the client asks, to the AI for tidying.
 */
export function ReviewFlow({ slug, business, googleUrl, aiOn }: { slug: string; business: string; googleUrl: string; aiOn: boolean }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [stars, setStars] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [tidying, setTidying] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  function toDraft() {
    const text = joinAnswers(answers);
    if (!text) {
      setError('Answer at least one question first.');
      return;
    }
    if (!stars) {
      setError('Choose a star rating first.');
      return;
    }
    setError('');
    setDraft(text.slice(0, REVIEW_TEXT_MAX));
    setBefore(null);
  }

  async function tidy() {
    if (!draft) return;
    setTidying(true);
    setNote('');
    const r = await polishReview(slug, draft);
    setTidying(false);
    if (r.ok) {
      setBefore(draft);
      setDraft(r.text);
      setNote('Tidied. Read it over: it should still say exactly what you meant.');
    } else setNote(r.message);
  }

  async function copyAndOpen() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft);
    } catch {
      // still open Google; the steps tell them to copy by hand if needed
    }
    void recordPageHit('review', slug, 'google');
    setSent(true);
    window.open(googleUrl, '_blank', 'noopener');
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-4 p-6" aria-labelledby="rv-q-h">
        <h2 id="rv-q-h" className="h3 m-0">
          1. In your own words
        </h2>
        {questions.map((q) => (
          <div key={q.id}>
            <label className="label" htmlFor={`rv-${q.id}`}>
              {q.label}
            </label>
            <textarea
              id={`rv-${q.id}`}
              className="field"
              maxLength={600}
              value={answers[q.id] ?? ''}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
            />
          </div>
        ))}
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="label">2. Your rating</legend>
          <div className="flex gap-1" role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={stars === n}
                aria-label={`${n} star${n === 1 ? '' : 's'}`}
                onClick={() => setStars(n)}
                className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-3xl leading-none ${n <= stars ? 'text-star' : 'text-line-strong'}`}
              >
                ★
              </button>
            ))}
          </div>
          <p className="text-ink-muted m-0 text-sm">You’ll tap your stars again on Google; we can’t pass them on.</p>
        </fieldset>
        <button type="button" className="btn btn-primary self-start" onClick={toDraft}>
          Next: see my review
        </button>
        <p role="alert" className="text-red m-0 min-h-5 text-[15px] font-semibold">
          {error}
        </p>
      </section>

      {draft !== null ? (
        <section className="card flex flex-col gap-4 p-6" aria-labelledby="rv-draft-h">
          <h2 id="rv-draft-h" className="h3 m-0">
            3. Your review
          </h2>
          <div>
            <label className="label" htmlFor="rv-draft">
              Edit anything you like
            </label>
            <textarea id="rv-draft" className="field min-h-[160px]" maxLength={REVIEW_TEXT_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} />
          </div>
          {aiOn ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-outline btn-sm" disabled={tidying} onClick={tidy}>
                {tidying ? 'Tidying…' : 'Tidy up spelling and flow'}
              </button>
              {before !== null ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setDraft(before);
                    setBefore(null);
                    setNote('Back to your own words.');
                  }}
                >
                  Undo
                </button>
              ) : null}
              <p role="status" aria-live="polite" className="text-ink-soft m-0 text-sm">
                {note}
              </p>
            </div>
          ) : null}
          {aiOn ? (
            <p className="text-ink-muted m-0 text-xs">
              Tidy up sends your text to an AI service (Google Gemini, or Z.ai if Gemini is busy) only to fix spelling and flow. The Gemini plan the site uses
              lets Google use it to improve its products. Skip it if you prefer: your own words are perfect.
            </p>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={copyAndOpen}>
            Copy and open Google
          </button>
          {sent ? (
            <div className="bg-teal-tint rounded-xl p-4" role="status">
              <p className="m-0 font-bold">Google opened in a new tab. Three steps there:</p>
              <ol className="m-0 mt-1 list-decimal pl-5">
                <li>Tap your stars.</li>
                <li>Tap in the text box and paste (your review is copied).</li>
                <li>Tap Post.</li>
              </ol>
              <p className="m-0 mt-2 text-sm">
                Didn’t open?{' '}
                <a href={googleUrl} target="_blank" rel="noopener noreferrer">
                  Open {business} on Google
                </a>
                .
              </p>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
