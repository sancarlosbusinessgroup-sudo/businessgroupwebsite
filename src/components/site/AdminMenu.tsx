'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { adminLinksFor } from '@/lib/content';
import { useDropdown } from './useDropdown';

/**
 * Header "Admin" dropdown (owner, 2026-10-30): every admin section, in the same order as the admin tabs.
 * Disclosure pattern like "Report Activity": a button that opens a list of links; Escape or a click outside closes it.
 */
export function AdminMenu({ superAdmin }: { superAdmin: boolean }) {
  const pathname = usePathname();
  const { open, close, wrapProps, buttonProps, panelClass } = useDropdown();
  const links = adminLinksFor(superAdmin);
  const active = pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/present/');

  const isCurrent = (href: string) =>
    href === '/admin'
      ? pathname === '/admin'
      : href === '/present/next'
        ? pathname.startsWith('/present/')
        : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div {...wrapProps} className="relative w-full md:w-auto">
      {/* Phones (owner, 2026-12-09): a boxed "Admin Menu" bar with an icon, a hint and a round arrow, so admins see at
          once that it is important and that it opens a list. Computers keep the plain "Admin" tab. */}
      <button
        {...buttonProps}
        aria-controls="admin-menu"
        className={`font-display border-teal bg-teal-tint text-teal-hover md:hover:bg-teal-tint md:hover:text-teal-hover flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 px-3 py-2 text-left text-[16px] font-extrabold transition-colors md:min-h-11 md:w-auto md:justify-start md:gap-1 md:rounded-full md:border-0 md:bg-transparent md:px-3 md:py-0 md:text-[15px] md:font-bold ${
          active ? 'md:text-teal-hover' : 'md:text-teal-text'
        }`}
      >
        <span className="flex items-center gap-3 md:contents">
          <span aria-hidden="true" className="bg-teal text-on-teal flex h-9 w-9 flex-none items-center justify-center rounded-full md:hidden">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor">
              <path d="M3 4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4Zm8 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V4Zm-8 8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4Zm8 0a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4Z" />
            </svg>
          </span>
          <span className="flex flex-col md:contents">
            <span>
              Admin<span className="md:hidden"> Menu</span>
            </span>
            <span aria-hidden="true" className="text-ink-soft text-[13px] font-semibold md:hidden">
              {open ? 'Tap to close' : `Tap to see all ${links.length} admin pages`}
            </span>
          </span>
        </span>
        <span aria-hidden="true" className="border-teal bg-surface flex h-8 w-8 flex-none items-center justify-center rounded-full border md:contents">
          <svg viewBox="0 0 20 20" className={`h-5 w-5 transition-transform md:h-4 md:w-4 ${open ? 'rotate-180' : ''}`} fill="currentColor">
            <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
          </svg>
        </span>
      </button>
      <ul
        id="admin-menu"
        aria-label="Admin sections"
        className={`border-teal md:border-line bg-surface m-0 mt-1 list-none flex-col gap-0.5 rounded-2xl border-l-4 p-1.5 md:absolute md:top-full md:right-0 md:z-40 md:max-h-[75vh] md:min-w-[230px] md:overflow-y-auto md:border md:border-l md:shadow-lg ${panelClass}`}
      >
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={isCurrent(l.href) ? 'page' : undefined}
              onClick={close}
              className={`font-display flex min-h-11 items-center rounded-full px-3 text-[15px] font-semibold no-underline ${
                isCurrent(l.href) ? 'bg-teal-tint text-teal-hover' : 'text-ink-soft hover:bg-teal-tint hover:text-teal-hover transition-colors'
              }`}
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
