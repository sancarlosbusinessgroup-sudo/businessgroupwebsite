import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { AddToCalendar } from '@/components/AddToCalendar';
import { ConfirmDelete } from '@/components/ConfirmDelete';
import { calendarEventFor } from '@/lib/calendar-links';
import { notFound } from 'next/navigation';
import { Countdown } from '@/components/Countdown';
import { Linkify, VenueLink } from '@/components/TextLinks';
import { speakerFor } from '@/components/meetings';
import { Avatar, PageHero } from '@/components/ui';
import { getViewer, isAdmin, isApproved } from '@/lib/auth';
import { JsonLd } from '@/components/site/JsonLd';
import { breadcrumbJsonLd, eventJsonLd } from '@/lib/seo';
import { env } from '@/lib/env';
import { site, slotDescriptions, slotTitles } from '@/lib/content';
import { getCalendarItemBySlug, getSeriesDates, listPathFor } from '@/lib/data/events';
import { formatMeetingDate, formatMeetingTime, nowMs } from '@/lib/dates';
import { mediaUrl } from '@/lib/env';
import { deleteMemberEvent } from '../../actions/events';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const m = await getCalendarItemBySlug(slug);
  return {
    title: m?.title ?? 'Event',
    alternates: m ? { canonical: `/events/${m.slug}` } : undefined,
    description: m
      ? m.description
        ? m.description.slice(0, 160)
        : `${m.kind === 'group' ? 'Group meeting' : 'Member event'} on ${new Date(m.starts_at).toDateString()}.`
      : undefined,
  };
}

export default async function EventDetail({ params }: Props) {
  const { slug } = await params;
  const [m, viewer] = await Promise.all([getCalendarItemBySlug(slug), getViewer()]);
  if (!m) notFound();
  // A meeting an admin hid is not on the website; admins can still open its page from the admin schedule.
  if (m.hidden && !isAdmin(viewer)) notFound();
  const member = isApproved(viewer);
  const canManage = m.kind === 'member' && member && (viewer?.userId === m.hostId || isAdmin(viewer));
  const start = new Date(m.starts_at);
  const end = new Date(m.ends_at);
  const cancelled = !!m.cancelledReason;
  const upcoming = end.getTime() > nowMs() && !cancelled;
  const image = mediaUrl('gallery', m.imagePath);
  const where = m.is_online ? (m.kind === 'group' ? (m.location ?? 'Online · Zoom') : 'Online') : (m.location ?? '');
  // In-person venues open in Google Maps (owner, 2026-11-09).
  const venue = !m.is_online && m.location ? m.location : null;
  // Other dates of an event posted with several dates (owner, 2026-10-31).
  const series = m.kind === 'member' ? await getSeriesDates(m.seriesId) : [];
  const otherDates = series.filter((d) => d.id !== m.id && Date.parse(d.ends_at) > nowMs());

  return (
    <>
      <JsonLd
        data={eventJsonLd({
          name: m.title,
          slug: m.slug,
          startsAt: m.starts_at,
          endsAt: m.ends_at,
          online: m.is_online,
          location: m.location,
          description: m.description,
          group: m.kind === 'group',
          regular: m.regular,
          cancelled: cancelled,
          image,
          speakers: m.speakers.filter((sp) => sp.display_name).map((sp) => ({ name: sp.display_name as string, business: sp.business })),
          hostName: m.hostName,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd(
          m.kind === 'group'
            ? [
                { name: 'Meeting Schedules', path: '/group-meetings' },
                { name: m.title, path: `/events/${m.slug}` },
              ]
            : [
                { name: 'Member events', path: '/events' },
                { name: m.title, path: `/events/${m.slug}` },
              ],
        )}
      />
      <PageHero
        crumb={m.kind === 'group' ? 'Meetings' : 'Member events'}
        title={m.title}
        lead={
          <>
            {formatMeetingDate(start)} · {formatMeetingTime(start)}–{formatMeetingTime(end)} PT ·{' '}
            {venue ? <VenueLink address={venue} className="font-semibold text-inherit" /> : where}
          </>
        }
      >
        {upcoming ? (
          <div className="card min-w-0 flex-[1_1_360px] p-5">
            <Countdown target={m.starts_at} />
          </div>
        ) : null}
      </PageHero>
      <section className="container-site flex flex-wrap gap-10 py-14">
        <div className="flex min-w-0 flex-[2_1_420px] flex-col gap-5 text-lg">
          {cancelled ? (
            <div role="status" className="bg-red-tint text-red rounded-2xl p-4 text-base font-semibold">
              This meeting is cancelled: {m.cancelledReason}. The schedule continues with the next meeting.
            </div>
          ) : null}
          {m.kind === 'member' ? (
            <p className="text-berry m-0 text-base font-semibold">
              Member event · hosted by{' '}
              {m.hostName && m.hostSlug ? <Link href={`/members/${m.hostSlug}`}>{m.hostName}</Link> : (m.hostName ?? `a ${site.shortName} member`)}
              <span className="text-ink-muted font-normal"> · {m.categoryLabel}</span>
              {m.visibility === 'members' ? <span className="pill bg-amber-tint text-amber ml-2 align-middle text-sm">Members only</span> : null}
            </p>
          ) : null}
          {otherDates.length ? (
            <section aria-labelledby="dates-h" className="bg-teal-tint flex flex-col gap-2 rounded-2xl p-4 text-base">
              <h2 id="dates-h" className="text-teal-hover m-0 text-[13px] font-bold tracking-[0.08em] uppercase">
                Also on
              </h2>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {otherDates.map((d) => (
                  <li key={d.id}>
                    <Link href={`/events/${d.slug}`}>
                      {formatMeetingDate(new Date(d.starts_at))} · {formatMeetingTime(new Date(d.starts_at))}–{formatMeetingTime(new Date(d.ends_at))} PT
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {image ? (
            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl">
              <Image src={image} alt="" fill sizes="(min-width: 1024px) 700px, 100vw" className="object-cover" />
            </div>
          ) : null}
          {m.description ? (
            <p className="m-0 whitespace-pre-line" data-testid="event-description">
              <Linkify text={m.description} />
            </p>
          ) : null}
          {m.kind === 'member' && venue ? (
            <p className="m-0">
              <strong>Address:</strong> <VenueLink address={venue} className="font-semibold" />
            </p>
          ) : null}
          {/* Owner, 2026-11-03: free or paid, and where to pay. */}
          {m.kind === 'member' ? (
            <section aria-labelledby="cost-h" className="bg-teal-tint flex flex-col gap-1.5 rounded-2xl p-4 text-base">
              <h2 id="cost-h" className="text-teal-hover m-0 text-[13px] font-bold tracking-[0.08em] uppercase">
                Cost
              </h2>
              <p className="text-heading m-0 text-lg font-bold">{m.isPaid ? m.price : 'Free'}</p>
              {m.isPaid && m.paymentInfo ? (
                <p className="m-0 whitespace-pre-line">
                  <strong>How to pay:</strong> <Linkify text={m.paymentInfo} />
                </p>
              ) : null}
              {m.isPaid && m.paymentUrl && upcoming ? (
                <p className="m-0">
                  <a href={m.paymentUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-bold break-all">
                    Payment link<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </p>
              ) : null}
            </section>
          ) : null}
          {m.regular ? (
            <div className="flex flex-col gap-3">
              <h2 className="h3">Presentations</h2>
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {(['education', 'presentation'] as const).map((slot, i) => {
                  const s = speakerFor(m, slot);
                  return (
                    <li key={slot} className="card flex flex-col gap-2 p-4">
                      <div className="text-teal-text text-[13px] font-bold tracking-[0.08em] uppercase">{slotTitles[slot]}</div>
                      <p className="text-ink-soft m-0 text-[15px]">{slotDescriptions[slot]}</p>
                      {s ? (
                        <div className="flex items-center gap-3">
                          <Avatar name={s.display_name} size={44} index={i} photo={mediaUrl('profile-media', s.profile?.avatar_path)} />
                          <div>
                            <div className="font-semibold">{s.display_name}</div>
                            {s.business ? <div className="text-ink-muted text-[15px]">{s.business}</div> : null}
                            {s.topic ? <div className="text-[15px] italic">“{s.topic}”</div> : null}
                          </div>
                        </div>
                      ) : (
                        <p className="text-ink-muted m-0 text-[15px]">{cancelled ? 'No presentation (meeting cancelled).' : 'Speaker to be announced.'}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-3">
          {m.kind === 'group' && m.is_online && upcoming ? (
            <Link className="btn btn-primary" href={member ? '/meetings' : '/visit#request'}>
              {member ? 'Join on Zoom' : 'Request an invite'}
            </Link>
          ) : null}
          {m.kind === 'member' && m.is_online && m.onlineUrl && upcoming ? (
            <a className="btn btn-primary" href={m.onlineUrl} target="_blank" rel="noopener noreferrer nofollow">
              Join online
            </a>
          ) : null}
          {m.kind === 'member' && m.isPaid && m.paymentUrl && upcoming ? (
            <a
              className={m.is_online && m.onlineUrl ? 'btn btn-outline' : 'btn btn-primary'}
              href={m.paymentUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
            >
              Pay for this event<span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
          {upcoming ? (
            <AddToCalendar event={calendarEventFor(m, env.siteUrl)} icsHref={`/events/${m.slug}/calendar.ics`} buttonClass="btn btn-outline w-full" />
          ) : null}
          {!member && upcoming && m.kind === 'group' ? (
            <Link className="btn btn-outline" href="/visit#request">
              Request a guest invite
            </Link>
          ) : null}
          {canManage ? (
            <div className="border-line mt-2 flex flex-col gap-2 border-t pt-4">
              <Link className="btn btn-outline" href={`/events/${m.slug}/edit`}>
                Edit event
              </Link>
              {series.length > 1 ? (
                <>
                  <ConfirmDelete action={deleteMemberEvent} id={m.id} what="this date of the event" label="Delete this date" />
                  <ConfirmDelete
                    action={deleteMemberEvent}
                    id={m.id}
                    what={`all ${series.length} dates of the event`}
                    label={`Delete all ${series.length} dates`}
                    extra={{ all: '1' }}
                  />
                </>
              ) : (
                <ConfirmDelete action={deleteMemberEvent} id={m.id} what="event" />
              )}
            </div>
          ) : null}
          <Link href={listPathFor(m.kind)} className="mt-2 text-[15px] font-bold">
            {m.kind === 'group' ? '← All meetings' : '← All member events'}
          </Link>
        </aside>
      </section>
    </>
  );
}
