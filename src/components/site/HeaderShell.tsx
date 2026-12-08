'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Scrolled further than this: the desktop header gets smaller. Back above `EXPAND_AT`: full size again. The gap between
 *  the two is wider than the height the header loses, so the page settling after the change never flips it back. */
const COMPACT_AT = 120;
const EXPAND_AT = 20;

/**
 * The site header stays at the top of the screen on phones and computers (owner, 2026-12-08). On computers, once the
 * page is scrolled down, it gets shorter (smaller logo and photo, less padding; styles in globals.css under
 * `.site-header[data-compact]`) while every menu stays visible. Its height is published as `--header-h` so in-page
 * links and other sticky boxes land below it.
 */
export function HeaderShell({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    let compact = false;
    let frame = 0;

    const update = () => {
      const y = window.scrollY;
      const next = compact ? y > EXPAND_AT : y > COMPACT_AT;
      if (next !== compact) {
        compact = next;
        if (compact) el.setAttribute('data-compact', '');
        else el.removeAttribute('data-compact');
      }
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const ro = new ResizeObserver(() => root.style.setProperty('--header-h', `${el.offsetHeight}px`));
    ro.observe(el);
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <header
      ref={ref}
      className="site-header border-brand bg-surface font-display text-heading sticky top-0 z-40 border-b-4 max-md:overflow-y-auto"
    >
      {children}
    </header>
  );
}
