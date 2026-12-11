import Link from 'next/link';
import type { Metadata } from 'next';
import { PageHero } from '@/components/ui';
import { isAdmin, requireAdmin } from '@/lib/auth';
import { INTERVIEW_GUIDELINES_PATH } from '@/lib/content';
import { interviewGuidelines as g } from '@/lib/interview-guidelines';

export const metadata: Metadata = {
  title: 'Interview Guidelines',
  description: 'What the interviewers look for in a new member applicant.',
  robots: { index: false, follow: false },
};

/**
 * Interview Guidelines (owner, 2026-12-08): one page, linked from the Interviews pop-up (next to each decision and the
 * comments box) and from the emails about interviews. Owner, 2026-12-11: Management (admins) only; members go to
 * their dashboard.
 */
export default async function InterviewGuidelinesPage() {
  const viewer = await requireAdmin(INTERVIEW_GUIDELINES_PATH);
  return (
    <>
      <PageHero
        crumb={g.title}
        title={g.title}
        lead={
          <>
            {g.subtitle}. {g.intro}
          </>
        }
      />
      <div className="container-site flex flex-wrap items-start gap-10 py-12">
        <nav
          aria-label="On this page"
          className="card flex min-w-0 flex-[1_1_220px] flex-col gap-2 p-5 text-[15px] lg:sticky lg:top-[calc(var(--header-h,0px)+24px)]"
        >
          <p className="eyebrow m-0">On this page</p>
          {g.sections.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.title}
            </a>
          ))}
          <a href="#process">{g.process.title}</a>
          {isAdmin(viewer) ? (
            <Link href="/admin/guests#guests" className="mt-2 font-bold">
              Guest Invites &amp; Applications →
            </Link>
          ) : null}
        </nav>
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-8 text-[17px]">
          {g.sections.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="flex scroll-mt-24 flex-col gap-2">
              <h2 id={`${s.id}-h`} className="font-display text-heading m-0 text-2xl font-extrabold">
                {s.title}
              </h2>
              <ul className="m-0 flex flex-col gap-1.5 pl-5">
                {s.items.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              {s.id === 'legitimacy' ? (
                <p className="text-ink-muted m-0 text-[15px]">These are also the items of the Background Check on Guest Invites &amp; Applications.</p>
              ) : null}
            </section>
          ))}
          <section id="process" aria-labelledby="process-h" className="card flex scroll-mt-24 flex-col gap-2 p-6">
            <h2 id="process-h" className="font-display text-heading m-0 text-2xl font-extrabold">
              {g.process.title}
            </h2>
            <ol className="m-0 flex flex-col gap-1.5 pl-5">
              {g.process.steps.map((p) => (
                <li key={p.term}>
                  <strong>{p.term}</strong> {p.text}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}
