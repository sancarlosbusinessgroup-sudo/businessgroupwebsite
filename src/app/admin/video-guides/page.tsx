import Link from 'next/link';
import type { Metadata } from 'next';
import { AdminNav } from '@/components/AdminNav';
import { HowThisWorks } from '@/components/HowThisWorks';
import { GuideVideo } from '@/app/video-guides/GuideVideo';
import { requireAdmin, isSuperAdmin } from '@/lib/auth';
import { adminGuideVideos } from '@/lib/content';
import { CopyChapterLink, ScrollToChapter } from '@/app/video-guides/ChapterLink';
import { FULL_TOUR_SLUG, chapterPath, chapterSlug, linkedChapter } from '@/lib/video-guides';

const PAGE = '/admin/video-guides';

export const metadata: Metadata = { title: 'Admin Video Guides', robots: { index: false, follow: false } };

/**
 * Admin → Admin Video Guides (owner, 2026-12-05): the Admin Guide, one full video plus a clip per admin tab, like the
 * members' Support → Video Guides. Admins (the whole Management Team) only. The Gallery chapter is listed only for the
 * Super Admins, who are the only ones with that tab.
 */
export default async function AdminVideoGuidesPage({ searchParams }: { searchParams: Promise<{ chapter?: string | string[] }> }) {
  const { full, chapters, narrated } = adminGuideVideos;
  // A chapter link (owner, 2026-12-09) brings admins who aren't logged in back to the same chapter after logging in.
  const linked = linkedChapter((await searchParams).chapter, [FULL_TOUR_SLUG, ...chapters.map((c) => chapterSlug(c.file))]);
  const viewer = await requireAdmin(linked ? chapterPath(PAGE, linked) : PAGE);
  const superAdmin = isSuperAdmin(viewer);
  const shown = chapters.filter((c) => superAdmin || !('superAdmin' in c && c.superAdmin));
  // Owner, 2026-12-09: some chapters have a voice-over; the rest have captions only.
  const voiced = (c: (typeof chapters)[number]) => 'narrated' in c && c.narrated;
  const voicedTitles = shown.filter(voiced).map((c) => c.title);
  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-6 pt-8 pb-16">
        <h1 className="font-display m-0 text-[clamp(28px,3.4vw,40px)] font-extrabold">Admin Video Guides</h1>
        <AdminNav current="/admin/video-guides" />
        <HowThisWorks tab="/admin/video-guides" />

        <ScrollToChapter slug={linked} />
        <section
          id={FULL_TOUR_SLUG}
          className="data-[linked]:ring-teal flex scroll-mt-24 flex-col gap-4 rounded-2xl data-[linked]:ring-2 data-[linked]:ring-offset-4"
          aria-labelledby="admin-guide-h"
        >
          <div className="flex flex-col gap-2">
            <p className="eyebrow m-0">Admin Guide</p>
            <h2 id="admin-guide-h" className="h2">
              The full tour
            </h2>
            <p className="text-ink-soft m-0 max-w-[760px]">
              Every admin tab in one video ({full.duration}).{' '}
              {narrated
                ? 'A voice reads each step aloud (turn your sound on), the captions at the bottom say the same thing, and you see every button, pop-up and the emails each action sends.'
                : 'Captions at the bottom of the screen explain each step, and you see every button, pop-up and the emails each action sends.'}{' '}
              {!narrated && voicedTitles.length ? `In ${voicedTitles.join(' and ')}, a voice also reads each step aloud; turn your sound on.` : null} They were
              recorded on a private copy of the site with made-up sample members, so the names you see are not real.
            </p>
          </div>
          <div className="card overflow-hidden p-2 sm:p-3">
            <GuideVideo folder="admins-guide" file={full.file} title={full.title} preload="metadata" />
          </div>
          <CopyChapterLink pagePath={PAGE} slug={FULL_TOUR_SLUG} title={full.title} />
        </section>

        <section className="flex flex-col gap-5 pt-4" aria-labelledby="admin-chapters-h">
          <div className="flex flex-col gap-2">
            <h2 id="admin-chapters-h" className="h2">
              Chapter by chapter
            </h2>
            <p className="text-ink-soft m-0">
              One short video per admin tab, in the same order as the tabs above. The Gallery chapter is only in its own clip. Use “Copy link” under a chapter
              to send someone straight to it.
            </p>
          </div>
          <ol className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((c, i) => (
              <li key={c.file} id={chapterSlug(c.file)} className="card data-[linked]:ring-teal flex scroll-mt-24 flex-col gap-3 p-3 data-[linked]:ring-2">
                <GuideVideo folder="admins-guide" file={c.file} title={c.title} />
                <div className="flex flex-col gap-1 px-1 pb-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-display m-0 text-lg font-bold">
                      {i + 1}. {c.title}
                    </h3>
                    <span className="text-ink-muted flex-none text-sm">
                      {voiced(c) ? <span className="text-teal mr-2 font-semibold">Voice-over</span> : null}
                      {c.duration}
                    </span>
                  </div>
                  <p className="text-ink-soft m-0 text-[15px]">{c.text}</p>
                  <CopyChapterLink pagePath={PAGE} slug={chapterSlug(c.file)} title={c.title} />
                </div>
              </li>
            ))}
          </ol>
          <p className="text-ink-soft m-0">
            The members&apos; videos are under <Link href="/video-guides">Support → Video Guides</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
