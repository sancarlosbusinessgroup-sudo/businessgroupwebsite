import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ProfileView } from '@/components/ProfileView';
import { getChampionAwards, getCrownedChampion } from '@/lib/data/champion';
import { Notice } from '@/components/ui';
import { WeeklyAskForm } from '@/components/WeeklyAskForm';
import { formatShortDate } from '@/lib/dates';
import { getViewer } from '@/lib/auth';
import { getCategories } from '@/lib/data/public';
import { createClient } from '@/lib/supabase/server';
import { prefKeys, prefOn } from '@/lib/email/prefs';
import { pendingEmailChange } from '@/lib/email-change';
import { ChangeEmailForm } from './ChangeEmailForm';
import { ChangePasswordForm } from './ChangePasswordForm';
import { DeleteAccountForm } from './DeleteAccountForm';
import { EmailPrefsForm } from './EmailPrefsForm';
import { MediaUpload } from './MediaUpload';
import { MyPresentations } from './MyPresentations';
import { ProfileForm } from './ProfileForm';
import { MyPagesCard } from '@/components/tools/MyPagesCard';
import { getMyPages } from '@/lib/data/tools';
import { toolsListed } from '@/lib/tools/visibility';
import { env } from '@/lib/env';

export const metadata: Metadata = { title: 'My profile' };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/profile');
  const p = viewer.profile;
  if (!p || p.status !== 'approved') redirect('/login?notice=pending');
  const approved = p.status === 'approved';
  const editing = tab === 'edit' || !approved;
  // Owner 2026-11-23: "My Presentations" tab beside Edit profile.
  const presenting = approved && tab === 'presentations';

  const supabase = await createClient();
  const [categories, contactRes, catRes, prefsRes] = await Promise.all([
    getCategories(),
    supabase.from('member_contacts').select('email, phone').eq('profile_id', p.id).maybeSingle(),
    p.category_id ? supabase.from('categories').select('name').eq('id', p.category_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('email_preferences').select('prefs').eq('profile_id', p.id).maybeSingle(),
  ]);
  const [wins, currentChampion, pendingEmail, myPages] = await Promise.all([
    getChampionAwards(24, p.id),
    getCrownedChampion(),
    editing ? pendingEmailChange(p.id) : Promise.resolve(null),
    // My pages (owner, 2026-12-10): the member's link page and Google review page, shown under the public view.
    // Hidden while Tools is a demo (`toolsListed`, same day).
    toolsListed && !editing && !presenting ? getMyPages(p.id) : Promise.resolve(null),
  ]);
  const loginEmail = viewer.email ?? contactRes.data?.email ?? '';
  const champion = { current: currentChampion?.profileId === p.id ? currentChampion.label : null, past: wins.map((w) => w.label) };
  const prefs = Object.fromEntries(prefKeys.map((k) => [k, prefOn(prefsRes.data?.prefs, k)])) as Record<(typeof prefKeys)[number], boolean>;
  const tabCls = (on: boolean) =>
    `flex min-h-11 items-center rounded-full px-4 sm:px-5 font-display text-sm font-bold no-underline ${on ? 'bg-surface text-heading' : 'text-ink-muted'}`;

  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-5 pt-6 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="sr-only">My profile</h1>
          {approved ? (
            <nav aria-label="Profile mode" className="bg-line-soft flex flex-wrap gap-1.5 rounded-[22px] p-1">
              <Link href="/profile" className={tabCls(!editing && !presenting)} aria-current={!editing && !presenting ? 'page' : undefined}>
                Public view
              </Link>
              <Link href="/profile?tab=edit" className={tabCls(editing)} aria-current={editing ? 'page' : undefined}>
                Edit profile
              </Link>
              <Link href="/profile?tab=presentations" className={tabCls(presenting)} aria-current={presenting ? 'page' : undefined}>
                My Presentations
              </Link>
            </nav>
          ) : (
            <Notice tone="info">You can edit your profile now. It appears in the directory once you&apos;re approved.</Notice>
          )}
          {approved ? (
            <span className="text-ink-muted flex flex-wrap items-center gap-3 text-sm">
              {!editing && !presenting ? 'This is how visitors see your listing in the directory.' : null}
              <Link href="/profile?tab=edit#email" className="font-bold">
                Change email
              </Link>
              <Link href="/profile?tab=edit#password" className="font-bold">
                Change password
              </Link>
            </span>
          ) : null}
        </div>

        {presenting ? (
          <MyPresentations userId={p.id} />
        ) : editing ? (
          <>
            {approved ? (
              <div className="card flex flex-wrap items-center gap-4 p-5">
                <span className="font-display text-heading font-bold">Photos</span>
                <MediaUpload userId={p.id} kind="avatar" label="Change photo" hasFile={!!p.avatar_path} />
                <MediaUpload userId={p.id} kind="logo" label={p.logo_path ? 'Change logo' : 'Upload logo'} hasFile={!!p.logo_path} />
                <span className="text-ink-muted text-sm">Images are resized in your browser before upload.</span>
              </div>
            ) : null}
            {approved ? (
              <WeeklyAskForm current={p.weekly_ask} updated={p.weekly_ask_updated_at ? formatShortDate(new Date(p.weekly_ask_updated_at)) : null} />
            ) : null}
            <ProfileForm
              categories={categories}
              defaults={{
                firstName: p.first_name,
                lastName: p.last_name,
                businessName: p.business_name,
                categoryId: p.category_id ? String(p.category_id) : '',
                website: p.website ?? '',
                phone: contactRes.data?.phone ?? '',
                city: p.city ?? '',
                serviceArea: p.service_area ?? '',
                about: p.about ?? '',
                idealClient: p.ideal_client ?? '',
                listenFor: p.listen_for ?? '',
                services: p.services.join(', '),
                showInDirectory: p.show_in_directory,
                showPhonePublic: p.show_phone_public,
                secondBusinessName: p.second_business_name ?? '',
                birthdayMonth: p.birthday_month ? String(p.birthday_month) : '',
                birthdayDay: p.birthday_day ? String(p.birthday_day) : '',
              }}
            />
            {approved ? <EmailPrefsForm on={prefs} isAdmin={p.role === 'admin'} /> : null}
            <ChangeEmailForm currentEmail={loginEmail} pending={pendingEmail?.newEmail ?? null} />
            <ChangePasswordForm />
            <DeleteAccountForm />
          </>
        ) : (
          <ProfileView
            profile={{ ...p, categories: catRes.data ? { name: catRes.data.name } : null }}
            contact={{ email: contactRes.data?.email ?? null, phone: contactRes.data?.phone ?? null, membersOnly: false }}
            viewerIsMember
            isSelf
            champion={champion}
          />
        )}
        {myPages ? <MyPagesCard siteUrl={env.siteUrl} slug={p.slug} links={myPages.links} review={myPages.review} /> : null}
      </div>
    </div>
  );
}
