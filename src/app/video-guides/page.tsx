import Link from 'next/link';
import type { Metadata } from 'next';
import { PageHero } from '@/components/ui';
import { memberGuideVideos, site } from '@/lib/content';
import { requireMember } from '@/lib/auth';
import { GuideVideo } from './GuideVideo';
import { CopyChapterLink, ScrollToChapter } from './ChapterLink';
import { FULL_TOUR_SLUG, chapterPath, chapterSlug, linkedChapter } from '@/lib/video-guides';

const PAGE = '/video-guides';

export const metadata: Metadata = {
  title: 'Video Guides',
  description: `Short videos showing how to use the ${site.name} members' website.`,
  robots: { index: false, follow: false },
};

/** Support → Video Guides (owner, 2026-11-24): the Member's Guide, as one full video and one short clip per chapter. */
export default async function VideoGuidesPage({ searchParams }: { searchParams: Promise<{ chapter?: string | string[] }> }) {
  const { full, chapters, narrated } = memberGuideVideos;
  // A chapter link (owner, 2026-12-09) brings members who aren't logged in back to the same chapter after logging in.
  const linked = linkedChapter((await searchParams).chapter, [FULL_TOUR_SLUG, ...chapters.map((c) => chapterSlug(c.file))]);
  // Members only, like Support → Contact Us.
  const viewer = await requireMember(linked ? chapterPath(PAGE, linked) : PAGE);
  return (
    <>
      <PageHero
        crumb="Video Guides"
        title="Video Guides"
        lead="Short videos that show you how to use the members' website, step by step. Watch the full tour, or jump to the chapter you need."
      />

      <ScrollToChapter slug={linked} />
      <section id={FULL_TOUR_SLUG} className="container-site flex scroll-mt-24 flex-col gap-6 pt-10 pb-6" aria-labelledby="guide-h">
        <div className="flex flex-col gap-2">
          <p className="eyebrow m-0">Member&apos;s Guide</p>
          <h2 id="guide-h" className="h2">
            The full tour
          </h2>
          <p className="text-ink-soft m-0 max-w-[760px]">
            All {chapters.length} chapters in one video ({full.duration}).{' '}
            {narrated
              ? 'A voice reads each step aloud (turn your sound on), the captions at the bottom say the same thing, and you see every button, pop-up and the emails each action sends.'
              : 'Captions at the bottom of the screen explain each step, and you see every button, pop-up and the emails each action sends.'}{' '}
            They were recorded with made-up sample members, so the names you see are not real.
          </p>
        </div>
        <div className="card overflow-hidden p-2 sm:p-3">
          <GuideVideo file={full.file} title={full.title} preload="metadata" />
        </div>
        <CopyChapterLink pagePath={PAGE} slug={FULL_TOUR_SLUG} title={full.title} />
      </section>

      <section className="container-site flex flex-col gap-5 pt-6 pb-16" aria-labelledby="chapters-h">
        <div className="flex flex-col gap-2">
          <h2 id="chapters-h" className="h2">
            Chapter by chapter
          </h2>
          <p className="text-ink-soft m-0">Each chapter is about a minute long. Use “Copy link” under a chapter to send someone straight to it.</p>
        </div>
        <ol className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {chapters.map((c, i) => (
            <li key={c.file} id={chapterSlug(c.file)} className="card data-[linked]:ring-teal flex scroll-mt-24 flex-col gap-3 p-3 data-[linked]:ring-2">
              <GuideVideo file={c.file} title={c.title} />
              <div className="flex flex-col gap-1 px-1 pb-1">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-display m-0 text-lg font-bold">
                    {i + 1}. {c.title}
                  </h3>
                  <span className="text-ink-muted flex-none text-sm">{c.duration}</span>
                </div>
                <p className="text-ink-soft m-0 text-[15px]">{c.text}</p>
                <CopyChapterLink pagePath={PAGE} slug={chapterSlug(c.file)} title={c.title} />
              </div>
            </li>
          ))}
        </ol>
        {viewer.profile.role === 'admin' ? (
          <p className="text-ink-soft m-0">
            Admins and the Management Team: the videos for the admin tabs are in <Link href="/admin/video-guides">Admin → Admin Video Guides</Link>.
          </p>
        ) : null}
        <p className="text-ink-soft m-0">
          Still stuck? <Link href="/support">Contact us</Link> and the support team will help.
        </p>
      </section>
    </>
  );
}
