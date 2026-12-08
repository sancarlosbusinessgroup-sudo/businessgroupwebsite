'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * A wide table (or anything wider than the screen) that scrolls sideways inside its box (owner, 2026-12-08: easier for
 * older members than a thin scrollbar at the bottom of a long table).
 *
 * - Big round ◀ ▶ buttons float over the left and right edges, kept in the middle of the part of the box that is on
 *   screen (so they stay in reach while the page scrolls, but never leave the box). Each shows only while there is
 *   more to see that way. A soft fade on that edge hints at the hidden columns too.
 * - Touch screens also get a "Swipe to see more" hint until the first swipe.
 * - The box itself is a labelled region that keyboard users can focus and scroll with the arrow keys.
 * - A column marked `data-sticky-col` (kept in place with `position: sticky`) is left uncovered: the left button sits
 *   just to its right.
 */
export function ScrollArea({
  label,
  children,
  className = '',
  scrollerClassName = '',
}: {
  /** Names the region for screen readers, e.g. "Attendance table". */
  label: string;
  children: ReactNode;
  /** Classes for the outer box (e.g. `card p-0`). */
  className?: string;
  /** Extra classes for the scrolling box itself. */
  scrollerClassName?: string;
}) {
  const id = useId();
  const outer = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [swiped, setSwiped] = useState(false);
  const [stickyWidth, setStickyWidth] = useState(0);
  const frame = useRef(0);

  /** Which ways can still scroll, and how wide the column kept in place is. */
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanLeft(el.scrollLeft > 2);
    setCanRight(max - el.scrollLeft > 2);
    const col = el.querySelector<HTMLElement>('[data-sticky-col]');
    setStickyWidth(col && getComputedStyle(col).position === 'sticky' ? col.offsetWidth : 0);
  }, []);

  /** Keeps the buttons in the middle of the visible part of the box: below the fixed header, above the phone bar. */
  const place = useCallback(() => {
    const box = outer.current;
    const ctl = controls.current;
    if (!box || !ctl) return;
    const r = box.getBoundingClientRect();
    const header = document.querySelector<HTMLElement>('header.site-header');
    const bar = document.querySelector<HTMLElement>('[data-mobile-meeting-bar]');
    const top = Math.max(r.top, header ? header.getBoundingClientRect().bottom : 0);
    const barTop = bar && bar.offsetParent !== null ? bar.getBoundingClientRect().top : window.innerHeight;
    const bottom = Math.min(r.bottom, barTop);
    const visible = bottom - top > 60;
    ctl.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) return;
    const mid = (top + bottom) / 2 - r.top;
    // Keep the 48px buttons inside the box even when only a sliver is visible.
    ctl.style.top = `${Math.min(Math.max(mid, 28), r.height - 28)}px`;
  }, []);

  const schedule = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      measure();
      place();
    });
  }, [measure, place]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    schedule();
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame.current);
    };
  }, [schedule]);

  function onScroll() {
    if (!swiped && (scroller.current?.scrollLeft ?? 0) > 8) setSwiped(true);
    schedule();
  }

  function go(dir: -1 | 1) {
    const el = scroller.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Most of one screenful, less the column kept in place, so a column is never skipped.
    const step = Math.max(160, (el.clientWidth - stickyWidth) * 0.8);
    el.scrollBy({ left: dir * step, behavior: reduced ? 'auto' : 'smooth' });
    setSwiped(true);
  }

  const overflowing = canLeft || canRight;
  const button =
    'scroll-area-btn pointer-events-auto absolute flex h-12 w-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-surface bg-teal text-on-teal hover:bg-teal-hover border-2 shadow-lg transition-colors pointer-coarse:h-11 pointer-coarse:w-11';

  return (
    <div ref={outer} className={`relative ${className}`}>
      <div ref={scroller} id={id} role="region" aria-label={label} tabIndex={0} onScroll={onScroll} className={`overflow-x-auto ${scrollerClassName}`}>
        {children}
      </div>
      {overflowing ? (
        <div className="pointer-events-none absolute inset-0 z-[2] overflow-hidden" data-scroll-controls>
          {/* Fades on the edges with more to see. */}
          <div
            aria-hidden="true"
            className={`from-surface absolute inset-y-0 w-10 bg-gradient-to-r to-transparent transition-opacity ${canLeft ? 'opacity-100' : 'opacity-0'}`}
            style={{ left: stickyWidth }}
          />
          <div
            aria-hidden="true"
            className={`from-surface absolute inset-y-0 right-0 w-10 bg-gradient-to-l to-transparent transition-opacity ${canRight ? 'opacity-100' : 'opacity-0'}`}
          />
          <div ref={controls} className="absolute inset-x-0 h-0" style={{ top: '50%' }}>
            {canLeft ? (
              <button
                type="button"
                aria-controls={id}
                aria-label="Scroll left"
                title="Scroll left"
                onClick={() => go(-1)}
                className={button}
                style={{ left: stickyWidth + 6 }}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-7 w-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
            ) : null}
            {canRight ? (
              <button type="button" aria-controls={id} aria-label="Scroll right" title="Scroll right" onClick={() => go(1)} className={`${button} right-1.5`}>
                <svg
                  viewBox="0 0 24 24"
                  className="h-7 w-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ) : null}
            {/* Touch screens: a "swipe" hint until the first swipe. */}
            {!swiped && canRight && !canLeft ? (
              <div
                aria-hidden="true"
                className="absolute left-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-[#10302e]/85 px-4 py-2.5 text-[15px] font-bold whitespace-nowrap text-white shadow-lg pointer-coarse:flex"
                style={{ marginLeft: stickyWidth / 2 }}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="swipe-hint-hand h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-4.7-2.3L3.6 15.4a1.5 1.5 0 0 1 2.3-1.9L9 16" />
                </svg>
                Swipe to see more
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
