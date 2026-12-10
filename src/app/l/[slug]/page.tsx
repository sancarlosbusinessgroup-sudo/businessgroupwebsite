import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Avatar } from '@/components/ui';
import { getPageOwner, getPublicPage } from '@/lib/data/tools';
import { buttonHref, readButtons, themeOf } from '@/lib/tools/member-pages';
import { site } from '@/lib/content';
import { HitLink, VisitCounter } from '@/components/tools/HitTracking';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPublicPage('links', slug);
  // Not listed in search engines: only people with the link or QR code find it (owner question open; unlisted by default).
  return { title: page ? page.business_name : 'Page not found', robots: { index: false, follow: false } };
}

/** A member's public link page and digital card (owner, 2026-12-10, tools 8 and 1). */
export default async function MemberLinkPage({ params }: Props) {
  const { slug } = await params;
  const page = await getPublicPage('links', slug);
  if (!page) notFound();
  const owner = await getPageOwner(page.profile_id);
  const theme = themeOf(page.theme);
  const buttons = readButtons(page.buttons).flatMap((b) => {
    const href = buttonHref(b);
    return href ? [{ ...b, href }] : [];
  });
  const name = owner?.name ?? page.business_name;
  return (
    <div className="bg-canvas min-h-[70vh] py-8">
      <VisitCounter kind="links" slug={slug} />
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-5 px-4">
        <section className="card overflow-hidden p-0" aria-labelledby="lp-name">
          <div className="h-20" style={{ background: theme.bg }} aria-hidden="true" />
          <div className="-mt-12 flex flex-col items-center gap-2 px-6 pb-6 text-center">
            <span className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-white">
              {owner?.photoUrl ? <Image src={owner.photoUrl} alt="" fill sizes="96px" className="object-cover" /> : <Avatar name={name} size={88} />}
            </span>
            <h1 id="lp-name" className="font-display text-heading m-0 text-2xl font-extrabold">
              {name}
            </h1>
            <p className="m-0 text-[17px] font-semibold" style={{ color: theme.bg }}>
              {[owner?.category, page.business_name].filter(Boolean).join(' · ')}
            </p>
            {page.headline ? <p className="text-ink-soft m-0 text-[15px]">{page.headline}</p> : null}
            <a href={`/l/${slug}/contact`} className="btn mt-2 w-full justify-center text-white no-underline" style={{ background: theme.bg }} download>
              Save my contact
            </a>
          </div>
        </section>
        {buttons.length ? (
          <nav aria-label={`${name}’s links`}>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {buttons.map((b) => (
                <li key={b.id}>
                  <HitLink
                    kind="links"
                    slug={slug}
                    tap={b.id}
                    href={b.href}
                    external={b.href.startsWith('https:')}
                    className="card hover:border-teal flex min-h-14 w-full items-center justify-center px-5 py-3 text-center text-[17px] font-bold no-underline"
                    style={{ color: theme.bg }}
                  >
                    {b.label}
                  </HitLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <p className="text-ink-muted m-0 text-center text-sm">
          {owner ? (
            <>
              {name} is a member of <Link href={`/members/${owner.slug}`}>{site.name}</Link>.
            </>
          ) : (
            <>A member of {site.name}.</>
          )}
        </p>
        <p className="text-ink-muted m-0 text-center text-xs">
          Something wrong with this page? <Link href="/support">Tell us</Link>.
        </p>
      </div>
    </div>
  );
}
