import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Avatar } from '@/components/ui';
import { getPageOwner, getPublicPage } from '@/lib/data/tools';
import { VisitCounter } from '@/components/tools/HitTracking';
import { site } from '@/lib/content';
import { ReviewFlow } from './ReviewFlow';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPublicPage('review', slug);
  return { title: page ? `Leave a review for ${page.business_name}` : 'Page not found', robots: { index: false, follow: false } };
}

/** A member's Google review page for their clients (owner, 2026-12-10, tool 2). */
export default async function ReviewPage({ params }: Props) {
  const { slug } = await params;
  const page = await getPublicPage('review', slug);
  if (!page || !page.google_review_url) notFound();
  const owner = await getPageOwner(page.profile_id);
  const name = owner?.name ?? page.business_name;
  return (
    <div className="bg-canvas min-h-[70vh] py-8">
      <VisitCounter kind="review" slug={slug} />
      <div className="mx-auto flex w-full max-w-[600px] flex-col gap-5 px-4">
        <section className="card flex flex-col items-center gap-2 p-6 text-center" aria-labelledby="rv-h">
          <span className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-white">
            {owner?.photoUrl ? <Image src={owner.photoUrl} alt="" fill sizes="80px" className="object-cover" /> : <Avatar name={name} size={80} />}
          </span>
          <h1 id="rv-h" className="font-display text-heading m-0 text-2xl font-extrabold">
            Leave a review for {page.business_name}
          </h1>
          <p className="text-ink-soft m-0">{name} asked for your honest feedback. It takes about a minute.</p>
        </section>
        <ReviewFlow
          slug={slug}
          business={page.business_name}
          googleUrl={page.google_review_url}
          aiOn={!!(process.env.GEMINI_API_KEY || process.env.ZAI_API_KEY)}
        />
        <p className="text-ink-muted m-0 text-center text-xs">
          {name} is a member of {site.name}. Nothing you type here is saved.
        </p>
      </div>
    </div>
  );
}
