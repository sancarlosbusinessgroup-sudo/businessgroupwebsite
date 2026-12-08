'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type MouseEvent, type ReactNode } from 'react';
import type { NavItem } from '@/lib/content';
import { openWebsiteSuggestion } from '../WebsiteSuggestionDialog';
import { useDropdown } from './useDropdown';

const linkClass = (active: boolean) =>
  `flex min-h-11 items-center rounded-full px-3 text-[15px] font-semibold no-underline ${
    active ? 'bg-teal-tint text-teal-hover' : 'text-ink-soft hover:bg-teal-tint hover:text-teal-hover transition-colors'
  }`;

/** Consecutive entries with the same `keepWith` become one group that never wraps apart. */
function groupNav(items: readonly NavItem[]): NavItem[][] {
  const groups: NavItem[][] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (item.keepWith && last && last[0]!.keepWith === item.keepWith) last.push(item);
    else groups.push([item]);
  }
  return groups;
}

/** A menu entry that opens a short list of links (disclosure pattern: button + list). */
function SubMenu({
  item,
  isActive,
  onNavigate,
  alignRight = false,
}: {
  item: NavItem;
  isActive: (href: string) => boolean;
  onNavigate: () => void;
  /** The last tab's list opens leftwards so it stays on screen. */
  alignRight?: boolean;
}) {
  const { open, close, wrapProps, buttonProps, panelClass } = useDropdown();
  const children = item.children ?? [];
  const active = children.some((c) => isActive(c.href));
  const id = `submenu-${item.label.toLowerCase().replace(/[^a-z]+/g, '-')}`;

  return (
    <div {...wrapProps} className="relative">
      <button
        {...buttonProps}
        aria-controls={id}
        className={`${linkClass(active)} w-full cursor-pointer gap-1.5 border-0 bg-transparent font-[inherit] md:w-auto`}
      >
        {item.label}
        <svg viewBox="0 0 20 20" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="currentColor" aria-hidden="true">
          <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
        </svg>
      </button>
      <ul
        id={id}
        className={`border-line bg-surface m-0 list-none flex-col gap-0.5 rounded-2xl p-1.5 pl-4 md:absolute md:top-full ${alignRight ? 'md:right-0' : 'md:left-0'} md:z-40 md:mt-1 md:w-max md:max-w-[calc(100vw-32px)] md:min-w-[200px] md:border md:pl-1.5 md:shadow-lg ${panelClass}`}
      >
        {children.map((c) =>
          c.opens === 'suggest' ? (
            <li key={c.href}>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  close();
                  onNavigate();
                  openWebsiteSuggestion();
                }}
                className={`${linkClass(false)} w-full cursor-pointer border-0 bg-transparent text-left font-[inherit]`}
              >
                {c.label}
              </button>
            </li>
          ) : (
            <li key={c.href}>
              <Link
                href={c.href}
                aria-current={isActive(c.href) ? 'page' : undefined}
                onClick={() => {
                  close();
                  onNavigate();
                }}
                className={linkClass(isActive(c.href))}
              >
                {c.label}
              </Link>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

/**
 * `stacked` (signed-in members, owner 2026-10-30): the account links (name, Admin, My profile, Log out) sit top right
 * beside the logo, and the tabs fill a second row of their own under a thin line, spread evenly across the width.
 * On phones both are behind the Menu button, as before.
 */
export function NavLinks({ items, actions, stacked = false }: { items: readonly NavItem[]; actions: ReactNode; stacked?: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));

  // Phones (owner, 2026-12-09): tapping any link in the open menu closes it, including the account links and the
  // Admin dropdown's links, which live in `actions`, so the new page can be seen and scrolled straight away.
  const closeOnLink = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('a[href]')) setOpen(false);
  };

  const renderItem = (item: NavItem) =>
    item.children?.length ? (
      <SubMenu key={item.label} item={item} isActive={isActive} onNavigate={() => setOpen(false)} alignRight={item === items[items.length - 1]} />
    ) : (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive(item.href) ? 'page' : undefined}
        onClick={() => setOpen(false)}
        className={linkClass(isActive(item.href))}
      >
        {item.label}
      </Link>
    );

  const menuButton = (
    <button type="button" className="btn btn-outline btn-sm ml-auto md:hidden" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen((o) => !o)}>
      {open ? 'Close' : 'Menu'}
    </button>
  );
  const tabs = groupNav(items).map((group) =>
    group.length > 1 ? (
      // In the stacked layout every tab fits on one row from lg up, so the pair spreads out like the others there.
      <div key={group[0]!.href} className={`flex flex-col gap-1 md:flex-row md:flex-nowrap ${stacked ? 'lg:contents' : ''}`}>
        {group.map(renderItem)}
      </div>
    ) : (
      renderItem(group[0]!)
    ),
  );

  if (stacked) {
    return (
      <>
        {menuButton}
        <div id="site-nav" onClick={closeOnLink} className={`${open ? 'flex' : 'hidden'} w-full flex-col gap-3 md:contents`}>
          <div className="border-line-soft flex flex-wrap items-center gap-x-4 gap-y-1 border-b pb-3 md:ml-auto md:border-0 md:pb-0">{actions}</div>
          <nav
            aria-label="Main"
            className="site-header-tabs border-line-soft flex flex-col gap-1 md:w-full md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-y-1 md:border-t md:pt-3"
          >
            {tabs}
          </nav>
        </div>
      </>
    );
  }

  return (
    <>
      {menuButton}
      <div
        id="site-nav"
        onClick={closeOnLink}
        className={`${open ? 'flex' : 'hidden'} w-full flex-col gap-3 md:flex md:w-auto md:flex-1 md:flex-row md:flex-wrap md:items-center md:justify-between`}
      >
        <nav aria-label="Main" className="flex flex-col gap-1 md:flex-row md:flex-wrap">
          {tabs}
        </nav>
        <div className="flex flex-wrap items-center gap-2.5">{actions}</div>
      </div>
    </>
  );
}
