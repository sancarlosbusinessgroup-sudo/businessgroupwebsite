import Image from 'next/image';
import Link from 'next/link';
import { getViewer } from '@/lib/auth';
import { memberNav, publicNav, site } from '@/lib/content';
import { signOut } from '@/app/actions/auth';
import { mediaUrl } from '@/lib/env';
import { Avatar } from '../ui';
import { AdminMenu } from './AdminMenu';
import { NotificationBell } from './NotificationBell';
import { NavLinks } from './NavLinks';
import { HeaderShell } from './HeaderShell';
import { WebsiteSuggestionDialog } from '../WebsiteSuggestionDialog';

export async function Header() {
  const viewer = await getViewer();
  const profile = viewer?.profile ?? null;
  const approved = profile?.status === 'approved';
  const name = profile ? `${profile.first_name} ${profile.last_name}` : '';

  const signOutButton = (
    <form action={signOut}>
      <button
        type="submit"
        className={`font-display text-ink-soft hover:bg-teal-tint hover:text-teal-hover flex min-h-11 cursor-pointer items-center rounded-full border-0 bg-transparent px-3 transition-colors ${approved ? 'text-[15px] font-semibold' : 'text-sm font-bold'}`}
      >
        Log out
      </button>
    </form>
  );

  // Thin upright line between the account links (owner's layout, 2026-10-30); not shown in the phone menu.
  const divider = <span aria-hidden="true" className="bg-line hidden h-7 w-px md:block" />;

  let actions;
  if (approved) {
    actions = (
      <>
        <Link href="/dashboard" className="font-display text-heading flex min-h-11 w-full items-center gap-2.5 text-[15px] font-bold no-underline md:w-auto">
          <span className="header-avatar flex">
            <Avatar name={name} size={38} photo={mediaUrl('profile-media', profile?.avatar_path)} />
          </span>
          {name}
        </Link>
        {profile?.role === 'admin' ? (
          <>
            <AdminMenu superAdmin={!!profile.is_owner} />
            <NotificationBell />
          </>
        ) : null}
        {divider}
        <Link
          href="/profile"
          className="font-display text-ink-soft hover:bg-teal-tint hover:text-teal-hover flex min-h-11 items-center rounded-full px-3 text-[15px] font-semibold no-underline transition-colors"
        >
          My profile
        </Link>
        {divider}
        {signOutButton}
      </>
    );
  } else {
    actions = (
      <>
        <Link href="/login" className="font-display text-heading flex min-h-11 items-center px-3 text-[15px] font-bold no-underline">
          Log in
        </Link>
        <Link href="/visit#request" className="btn btn-primary btn-sm">
          Request an invite
        </Link>
      </>
    );
  }

  return (
    <HeaderShell>
      <a href="#main" className="sr-only-focusable btn btn-primary absolute top-2 left-2 z-50">
        Skip to content
      </a>
      <div className="site-header-row container-site flex flex-wrap items-center gap-x-7 gap-y-3 py-3.5">
        <Link href="/" className="site-header-home flex min-h-14 flex-none items-center gap-3 leading-none no-underline" aria-label={`${site.name}, home`}>
          <Image src="/images/barp-logo-mark.png" alt="" width={52} height={52} priority className="site-header-logo h-[52px] w-[52px]" />
          <span className="flex flex-col gap-1" aria-hidden="true">
            <span className="site-header-name text-heading text-[24px] font-extrabold tracking-tight">Bay Area</span>
            <span className="site-header-sub text-teal-text text-[15px] font-semibold tracking-[0.04em]">Referral Partners</span>
          </span>
        </Link>
        <NavLinks items={approved ? memberNav : publicNav} actions={actions} stacked={approved} />
      </div>
      {/* "Suggest a Website Change" pop-up (owner, 2026-12-08), opened from the Support menu and the Contact Us page. */}
      {approved ? <WebsiteSuggestionDialog /> : null}
    </HeaderShell>
  );
}
