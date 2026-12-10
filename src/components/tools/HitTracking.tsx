'use client';

import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { recordPageHit } from '@/app/actions/tools';

/** Counts one visit to a member page (numbers only; nothing about the visitor is kept). */
export function VisitCounter({ kind, slug }: { kind: 'links' | 'review'; slug: string }) {
  useEffect(() => {
    const key = `barp-visit-${kind}-${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // private mode: count anyway
    }
    void recordPageHit(kind, slug);
  }, [kind, slug]);
  return null;
}

/** A link that counts a tap. Web links open in a new tab, so the count is sent before the page changes. */
export function HitLink({
  kind,
  slug,
  tap,
  href,
  external,
  className,
  style,
  children,
}: {
  kind: 'links' | 'review';
  slug: string;
  tap: string;
  href: string;
  external: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={className}
      style={style}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      onClick={() => {
        void recordPageHit(kind, slug, tap);
      }}
    >
      {children}
      {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
    </a>
  );
}
