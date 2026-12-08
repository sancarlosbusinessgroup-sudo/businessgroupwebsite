import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isAdmin, requireMember } from '@/lib/auth';
import { getActivityVersion } from '@/lib/data/live';
import { getDeckData } from '@/lib/data/slides';
import { formatMeetingDate } from '@/lib/dates';
import { createClient } from '@/lib/supabase/server';
import { groupEndOpen } from '@/lib/zoom';
import { Deck } from '../Deck';
import { buildSlides } from '../slides';

export const metadata: Metadata = { title: 'Meeting slides', robots: { index: false } };

export default async function PresentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await requireMember(`/present/${slug}`);
  // Read before the slide data, so a report filed while loading makes the deck reload rather than be missed.
  const liveVersion = await getActivityVersion();
  const data = await getDeckData(slug);
  if (!data) notFound();
  // "Group meeting ended" (owner, 2026-12-08): on regular meetings' slides, for everyone, working only while the meeting is on.
  let groupEnd = null;
  if (data.meeting.category === 'Networking' && !data.meeting.cancelled_reason) {
    const supabase = await createClient();
    const { data: ge } = await supabase.from('meeting_group_ends').select('ended_at, ended_by').eq('meeting_id', data.meeting.id).maybeSingle();
    const { data: by } = ge?.ended_by ? await supabase.from('profiles').select('first_name, last_name').eq('id', ge.ended_by).maybeSingle() : { data: null };
    groupEnd = {
      meetingId: data.meeting.id,
      startsAt: data.meeting.starts_at,
      endsAt: data.meeting.ends_at,
      endedAt: ge?.ended_at ?? null,
      endedByName: by ? `${by.first_name} ${by.last_name}` : null,
      canUndo: isAdmin(viewer) || (!!ge && ge.ended_by === viewer.userId),
      openAtLoad: groupEndOpen(data.meeting, new Date()),
    };
  }
  return (
    <Deck
      title={`Meeting slides for ${formatMeetingDate(new Date(data.meeting.starts_at))}`}
      slides={buildSlides(data)}
      customizeHref={isAdmin(viewer) ? `/present/${slug}/setup` : undefined}
      exitHref="/meetings"
      liveVersion={liveVersion}
      groupEnd={groupEnd}
    />
  );
}
