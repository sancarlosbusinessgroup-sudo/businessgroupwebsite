import Link from 'next/link';
import type { Metadata } from 'next';
import { EmptyState, PageHero } from '@/components/ui';
import { requireMember } from '@/lib/auth';
import { slotTitles } from '@/lib/content';
import { formatMeetingDate, nowMs } from '@/lib/dates';
import { materialHref, materialKindLabel } from '@/lib/slides';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Past Meeting Slides', robots: { index: false, follow: false } };

type Material = { id: string; meetingId: string; kind: string; title: string | null; url: string | null; pageCount?: number; afterSlide: string };

/**
 * Meetings → Past Meeting Slides (owner, 2026-12-08): every past meeting, newest first, with its slides and the
 * 5-minute and 10-minute presentations given there (presenter, topic and the materials they uploaded).
 */
export default async function PastMeetingSlidesPage() {
  await requireMember('/past-meeting-slides');
  const supabase = await createClient();
  const { data: meetings, error } = await supabase
    .from('meetings')
    .select('id, slug, title, starts_at, meeting_speakers(slot, display_name, business, topic)')
    .eq('category', 'Networking')
    .eq('hidden', false)
    .is('cancelled_reason', null)
    .lt('starts_at', new Date(nowMs()).toISOString())
    .order('starts_at', { ascending: false })
    .limit(120);
  if (error) throw new Error(`Could not load the past meetings: ${error.message}`);
  const ids = (meetings ?? []).map((m) => m.id);
  const talkSlides = ['five_minute', 'ten_minute'];
  const [mediaRes, linksRes] = ids.length
    ? await Promise.all([
        supabase
          .from('meeting_slide_media')
          .select('id, meeting_id, kind, title, page_count, after_slide, sort, created_at')
          .in('meeting_id', ids)
          .in('after_slide', talkSlides)
          .order('sort')
          .order('created_at'),
        supabase
          .from('meeting_slide_links')
          .select('id, meeting_id, url, title, after_slide, sort, created_at')
          .in('meeting_id', ids)
          .in('after_slide', talkSlides)
          .order('sort')
          .order('created_at'),
      ])
    : [{ data: [] }, { data: [] }];
  const materials: Material[] = [
    ...(mediaRes.data ?? []).map((m) => ({
      id: m.id,
      meetingId: m.meeting_id,
      kind: m.kind,
      title: m.title,
      url: null,
      pageCount: m.page_count ?? 1,
      afterSlide: m.after_slide,
    })),
    ...(linksRes.data ?? []).map((l) => ({ id: l.id, meetingId: l.meeting_id, kind: 'link', title: l.title, url: l.url, afterSlide: l.after_slide })),
  ];
  const byYear = new Map<string, NonNullable<typeof meetings>>();
  for (const m of meetings ?? []) {
    const y = new Date(m.starts_at).toLocaleDateString('en-US', { year: 'numeric', timeZone: 'America/Los_Angeles' });
    byYear.set(y, [...(byYear.get(y) ?? []), m]);
  }

  return (
    <>
      <PageHero
        crumb="Past Meeting Slides"
        title="Past Meeting Slides"
        lead="The slides of every past meeting, with the 5-minute and 10-minute presentations and their materials."
      />
      <div className="container-site flex flex-col gap-8 py-12">
        {!meetings?.length ? (
          <EmptyState title="No past meetings yet" />
        ) : (
          [...byYear.entries()].map(([year, list]) => (
            <section key={year} aria-labelledby={`y-${year}`} className="flex flex-col gap-3">
              <h2 id={`y-${year}`} className="font-display m-0 text-[26px] font-extrabold">
                {year}
              </h2>
              <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
                {list.map((m) => {
                  const speakers = (m.meeting_speakers ?? []) as { slot: string; display_name: string; business: string | null; topic: string | null }[];
                  return (
                    <li key={m.id} className="card flex flex-col gap-3 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display m-0 text-lg font-extrabold">{formatMeetingDate(new Date(m.starts_at))}</h3>
                        <Link className="btn btn-primary btn-sm" href={`/present/${m.slug}`}>
                          View slides<span className="sr-only"> for {formatMeetingDate(new Date(m.starts_at))}</span>
                        </Link>
                      </div>
                      <dl className="m-0 flex flex-col gap-2.5">
                        {(
                          [
                            ['education', 'five_minute'],
                            ['presentation', 'ten_minute'],
                          ] as const
                        ).map(([slot, after]) => {
                          const s = speakers.find((x) => x.slot === slot);
                          const mine = materials.filter((x) => x.meetingId === m.id && x.afterSlide === after);
                          return (
                            <div key={slot}>
                              <dt className="text-teal-text text-sm font-bold">{slotTitles[slot]}</dt>
                              <dd className="m-0 text-[15px]">
                                {s ? (
                                  <>
                                    <strong>{s.display_name}</strong>
                                    {s.business ? `, ${s.business}` : ''}
                                    {s.topic ? <span className="italic"> · “{s.topic}”</span> : null}
                                  </>
                                ) : (
                                  <span className="text-ink-muted">No presentation</span>
                                )}
                                {mine.length ? (
                                  <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-sm">
                                    {mine.map((x) => {
                                      const href = materialHref(m.slug, x);
                                      return (
                                        <li key={x.id}>
                                          {href ? (
                                            <a href={href} target="_blank" rel="noopener noreferrer">
                                              {x.title || materialKindLabel(x)} ↗<span className="sr-only"> (opens in a new tab)</span>
                                            </a>
                                          ) : (
                                            (x.title ?? materialKindLabel(x))
                                          )}{' '}
                                          <span className="text-ink-muted">{materialKindLabel(x)}</span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                ) : null}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}
