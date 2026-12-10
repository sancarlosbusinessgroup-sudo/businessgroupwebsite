import Link from 'next/link';
import type { MemberPage } from '@/lib/data/tools';
import { linkPagePath, reviewPagePath } from '@/lib/tools/member-pages';
import { PageControls } from './PageControls';

/**
 * My profile → "My pages" (owner, 2026-12-10: "saved to their profile and editable"): the member's link page and Google
 * review page, each with Edit, View, Copy link, QR code, on/off, visit counts and Delete.
 */
export function MyPagesCard({ siteUrl, slug, links, review }: { siteUrl: string; slug: string; links: MemberPage | null; review: MemberPage | null }) {
  const rows = [
    {
      kind: 'links' as const,
      title: 'Link page and digital card',
      page: links,
      edit: '/tools/link-page',
      url: `${siteUrl}${linkPagePath(slug)}`,
      qr: `${slug}-link-page-qr.png`,
    },
    {
      kind: 'review' as const,
      title: 'Google review page',
      page: review,
      edit: '/tools/review-page',
      url: `${siteUrl}${reviewPagePath(slug)}`,
      qr: `${slug}-review-page-qr.png`,
    },
  ];
  return (
    <section className="card flex flex-col gap-5 p-6" aria-labelledby="my-pages-h" id="my-pages">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="my-pages-h" className="font-display m-0 text-xl font-extrabold">
          My pages
        </h2>
        <Link href="/tools" className="text-sm font-bold">
          All tools
        </Link>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {rows.map((r) => (
          <div key={r.kind} className="border-line flex flex-col gap-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display m-0 text-lg font-bold">{r.title}</h3>
              <Link href={r.edit} className="btn btn-outline btn-sm">
                {r.page ? 'Edit' : 'Make it'}
              </Link>
            </div>
            {r.page ? (
              <PageControls
                kind={r.kind}
                url={r.url}
                active={r.page.active}
                adminOff={r.page.admin_off}
                visits={r.page.visits}
                tapsLabel={
                  r.kind === 'review'
                    ? `${Number((r.page.taps as Record<string, number> | null)?.google ?? 0)} sent to Google`
                    : `${Object.values((r.page.taps ?? {}) as Record<string, number>).reduce((a, b) => a + (Number(b) || 0), 0)} taps`
                }
                qrFile={r.qr}
              />
            ) : (
              <p className="text-ink-soft m-0 text-[15px]">
                {r.kind === 'links'
                  ? 'One page with your contact card and all your links, for your bio, texts and QR codes.'
                  : 'A page that helps your clients write and post a Google review.'}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
