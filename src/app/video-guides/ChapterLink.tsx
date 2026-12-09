'use client';

import { useEffect, useState } from 'react';
import { chapterPath } from '@/lib/video-guides';

/**
 * "Copy link" for one video guide chapter (owner, 2026-12-09). Copies the full address of the chapter, e.g.
 * https://www.bayareareferralpartners.com/admin/video-guides?chapter=guests. If the browser won't copy, the link is
 * shown so it can be copied by hand.
 */
export function CopyChapterLink({ pagePath, slug, title }: { pagePath: string; slug: string; title: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'show'>('idle');
  const [url, setUrl] = useState('');
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        className="text-teal-text hover:text-teal-hover self-start text-sm font-semibold underline underline-offset-2"
        aria-label={`Copy link to “${title}”`}
        onClick={async () => {
          const full = `${window.location.origin}${chapterPath(pagePath, slug)}`;
          setUrl(full);
          try {
            await navigator.clipboard.writeText(full);
            setState('copied');
            setTimeout(() => setState((s) => (s === 'copied' ? 'idle' : s)), 2500);
          } catch {
            setState('show');
          }
        }}
      >
        {state === 'copied' ? '✓ Link copied' : 'Copy link'}
      </button>
      {state === 'show' ? (
        <input
          readOnly
          value={url}
          aria-label={`Link to “${title}”`}
          className="border-line rounded-lg border px-2 py-1 font-mono text-sm"
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
        />
      ) : null}
      <span className="sr-only" aria-live="polite">
        {state === 'copied' ? 'Link copied to clipboard' : ''}
      </span>
    </div>
  );
}

/**
 * Opening a chapter link (`?chapter=<slug>`) scrolls to that chapter and outlines it. The chapter's element has the
 * slug as its id.
 */
export function ScrollToChapter({ slug }: { slug: string | null }) {
  useEffect(() => {
    if (!slug) return;
    const el = document.getElementById(slug);
    if (!el) return;
    el.setAttribute('data-linked', '');
    el.scrollIntoView({ block: 'start' });
  }, [slug]);
  return null;
}
