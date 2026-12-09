'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useDropdown } from './useDropdown';

type Item = { key: string; title: string; detail: string; href: string; tone: 'red' | 'amber' | 'teal'; tab: string };

const dot: Record<Item['tone'], string> = { red: 'bg-red', amber: 'bg-amber', teal: 'bg-teal' };
const toneWord: Record<Item['tone'], string> = { red: 'Urgent', amber: 'To do', teal: 'Follow up' };

async function fetchItems(): Promise<Item[] | null> {
  try {
    const r = await fetch('/api/admin/action-items', { cache: 'no-store' });
    if (!r.ok) return null;
    return ((await r.json()) as { items: Item[] }).items;
  } catch {
    // Offline or the server is busy: keep what we had.
    return null;
  }
}

/** Marks a notification DONE (or undoes it) for every admin (owner, 2026-12-09). */
async function saveDone(it: Item, done: boolean): Promise<boolean> {
  try {
    const r = await fetch('/api/admin/action-items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: it.key, title: it.title, done }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Admins' notification bell beside "Admin" (owner, 2026-11-24): pending guest requests, applications and everything
 * else on the Overview's "Items that Need Immediate Action". Loaded in the background (doesn't slow the page), again
 * on every page change and when the tab comes back into view. Each one has a small DONE button (owner, 2026-12-09):
 * it hides the notification for every admin (Undo right after, or later under "Marked done" on the Overview).
 */
export function NotificationBell() {
  const pathname = usePathname();
  const { close, wrapProps, buttonProps, panelClass } = useDropdown();
  const [items, setItems] = useState<Item[] | null>(null);
  // The last one marked DONE here (for Undo), or a save that failed.
  const [notice, setNotice] = useState<{ kind: 'done'; item: Item } | { kind: 'error' } | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetchItems().then((x) => {
        if (live && x) setItems(x);
      });
    void load();
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [pathname]);

  const markDone = async (it: Item) => {
    setItems((xs) => xs?.filter((x) => x !== it) ?? xs);
    setNotice({ kind: 'done', item: it });
    if (!(await saveDone(it, true))) {
      setNotice({ kind: 'error' });
      const x = await fetchItems();
      if (x) setItems(x);
    }
  };
  const undo = async (it: Item) => {
    setNotice(null);
    if (!(await saveDone(it, false))) setNotice({ kind: 'error' });
    const x = await fetchItems();
    if (x) setItems(x);
  };

  const count = items?.length ?? 0;
  const urgent = items?.some((i) => i.tone === 'red') ?? false;
  return (
    <div {...wrapProps} className="relative w-full md:w-auto">
      <button
        {...buttonProps}
        aria-controls="admin-notifications"
        aria-label={count ? `Notifications: ${count} ${count === 1 ? 'item needs' : 'items need'} attention` : 'Notifications'}
        className="text-teal-text hover:bg-teal-tint hover:text-teal-hover relative flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full border-0 bg-transparent px-2 transition-colors"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-6 w-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        <span className="font-display text-[15px] font-semibold md:hidden">Notifications</span>
        {count ? (
          <span
            aria-hidden="true"
            data-testid="bell-count"
            className={`text-surface absolute top-0.5 right-0 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold md:right-0 ${urgent ? 'bg-red' : 'bg-teal-hover'}`}
          >
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </button>
      <div
        id="admin-notifications"
        className={`border-line bg-surface mt-1 flex-col gap-1 rounded-2xl p-2 md:absolute md:top-full md:right-0 md:z-40 md:max-h-[75vh] md:w-[380px] md:overflow-y-auto md:border md:shadow-lg ${panelClass}`}
      >
        <p className="font-display text-heading m-0 px-2 pt-1 text-[15px] font-extrabold">Needs attention</p>
        <div role="status" className="empty:hidden">
          {notice?.kind === 'done' ? (
            <p className="bg-teal-tint text-heading m-0 flex flex-wrap items-center justify-between gap-x-2 rounded-xl px-2 py-1.5 text-sm">
              <span className="min-w-0">
                Marked done: <strong className="font-semibold">{notice.item.title}</strong>
              </span>
              <button
                type="button"
                onClick={() => void undo(notice.item)}
                className="text-teal-text hover:text-teal-hover min-h-11 cursor-pointer border-0 bg-transparent px-1 text-sm font-bold underline"
              >
                Undo
              </button>
            </p>
          ) : notice?.kind === 'error' ? (
            <p className="bg-red-tint text-red m-0 rounded-xl px-2 py-2 text-sm">That didn’t save. Please try again.</p>
          ) : null}
        </div>
        {items === null ? (
          <p className="text-ink-muted m-0 px-2 py-2 text-sm">Loading…</p>
        ) : count === 0 ? (
          <p className="text-ink-muted m-0 px-2 py-2 text-sm">Nothing needs your attention right now.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label="Items that need attention">
            {items.slice(0, 12).map((it) => (
              <li key={`${it.key}\n${it.title}`} className="flex items-center gap-1">
                <Link href={it.href} onClick={close} className="hover:bg-teal-tint flex min-w-0 flex-1 items-start gap-2 rounded-xl px-2 py-2 no-underline">
                  <span aria-hidden="true" className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${dot[it.tone]}`} />
                  <span className="min-w-0">
                    <span className="text-heading block text-[15px] font-semibold">{it.title}</span>
                    <span className="text-ink-muted block text-[13px]">
                      {toneWord[it.tone]} · {it.tab}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => void markDone(it)}
                  aria-label={`Mark done: ${it.title}`}
                  title="Mark this as done for every admin"
                  className="group flex min-h-11 flex-none cursor-pointer items-center border-0 bg-transparent px-1"
                >
                  <span className="border-teal-text text-teal-text group-hover:bg-teal-tint group-hover:text-teal-hover rounded-full border px-2 py-0.5 text-[11px] font-bold tracking-wide transition-colors">
                    DONE
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin#action-items" onClick={close} className="mt-1 block px-2 py-1.5 text-sm font-bold">
          {count > 12 ? `See all ${count} on the Overview` : 'Open the Overview'}
        </Link>
      </div>
    </div>
  );
}
