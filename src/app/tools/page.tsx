import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/ui';
import { requireMember } from '@/lib/auth';
import { toolGroups } from '@/lib/tools/catalog';

export const metadata: Metadata = {
  title: 'Tools',
  description: 'Tools for members: email signature, business card, link page, Google review page, PDF toolkit, AI writing helpers and more.',
  robots: { index: false, follow: false },
};

/** Members-only Tools tab (owner, 2026-12-10): versions of paid business apps, at no cost to members (owner wording: never "free"). */
export default async function ToolsPage() {
  await requireMember('/tools');
  return (
    <>
      <PageHero crumb="Tools" title="Tools" lead="Tools for your business, just for members. Most fill themselves in from your profile." />
      <div className="container-site flex flex-col gap-10 pt-10 pb-16">
        {toolGroups.map((g) => (
          <section key={g.id} aria-labelledby={`tools-${g.id}`} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id={`tools-${g.id}`} className="h2">
                {g.title}
              </h2>
              <p className="text-ink-soft m-0">{g.lead}</p>
            </div>
            <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {g.tools.map((t) => (
                <li key={t.href}>
                  <Link href={t.href} className="card hover:border-teal flex h-full flex-col gap-2 p-5 no-underline transition-colors">
                    <span className="bg-teal-tint text-teal-text flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold" aria-hidden="true">
                      {t.icon}
                    </span>
                    <span className="font-display text-heading text-lg font-extrabold">{t.title}</span>
                    <span className="text-ink-soft text-[15px]">{t.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
