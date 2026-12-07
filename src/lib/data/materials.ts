// Admin → Presentation materials (owner, 2026-10-27): every file, video and website added to a meeting's slides,
// newest meeting first, with the space each file takes in storage. Super Admins (the support team) can also upload a
// presentation for a member there (owner, 2026-12-04).
import 'server-only';

import { createAdminClient } from '../supabase/admin';

export type Material = {
  id: string;
  meetingSlug: string;
  meetingTitle: string;
  startsAt: string;
  afterSlide: string;
  kind: 'image' | 'pdf' | 'powerpoint' | 'youtube' | 'link';
  title: string | null;
  bytes: number | null;
  pageCount: number | null;
  url: string | null;
  addedAt: string;
};

export type MaterialsReport = { materials: Material[]; fileBytes: number; fileCount: number; linkCount: number };

export async function loadMaterials(): Promise<MaterialsReport> {
  const db = createAdminClient();
  if (!db) return { materials: [], fileBytes: 0, fileCount: 0, linkCount: 0 };
  const [mediaRes, linksRes] = await Promise.all([
    db
      .from('meeting_slide_media')
      .select('id, kind, title, after_slide, storage_path, youtube_id, page_count, created_at, meetings!inner(slug, title, starts_at)'),
    db.from('meeting_slide_links').select('id, url, title, after_slide, created_at, meetings!inner(slug, title, starts_at)'),
  ]);
  const media = mediaRes.data ?? [];

  // File sizes come from storage: one listing per folder (files are stored as <meeting id>/<file>).
  const sizes = new Map<string, number>();
  // Presenters' own files are one level deeper: <meeting id>/<member id>/<file> (owner, 2026-11-07).
  const folders = [...new Set(media.map((m) => m.storage_path?.slice(0, m.storage_path.lastIndexOf('/'))).filter((f): f is string => !!f))];
  await Promise.all(
    folders.map(async (folder) => {
      const { data } = await db.storage.from('slide-media').list(folder, { limit: 1000 });
      for (const f of Array.isArray(data) ? data : []) {
        const size = (f.metadata as { size?: number } | null)?.size;
        if (typeof size === 'number') sizes.set(`${folder}/${f.name}`, size);
      }
    }),
  );

  const meetingOf = (m: unknown) => {
    const x = (Array.isArray(m) ? m[0] : m) as { slug: string; title: string; starts_at: string };
    return { meetingSlug: x.slug, meetingTitle: x.title, startsAt: x.starts_at };
  };
  const materials: Material[] = [
    ...media.map((m) => ({
      id: m.id,
      ...meetingOf(m.meetings),
      afterSlide: m.after_slide,
      kind: m.kind,
      title: m.title,
      bytes: m.storage_path ? (sizes.get(m.storage_path) ?? null) : null,
      pageCount: m.page_count,
      url: m.youtube_id ? `https://www.youtube.com/watch?v=${m.youtube_id}` : null,
      addedAt: m.created_at,
    })),
    ...(linksRes.data ?? []).map((l) => ({
      id: l.id,
      ...meetingOf(l.meetings),
      afterSlide: l.after_slide,
      kind: 'link' as const,
      title: l.title,
      bytes: null,
      pageCount: null,
      url: l.url,
      addedAt: l.created_at,
    })),
  ].sort((a, b) => b.startsAt.localeCompare(a.startsAt) || a.addedAt.localeCompare(b.addedAt));
  const files = materials.filter((m) => m.bytes !== null);
  return {
    materials,
    fileBytes: files.reduce((n, m) => n + (m.bytes ?? 0), 0),
    fileCount: files.length,
    linkCount: materials.length - files.length,
  };
}

export type UploadSlot = { slot: 'education' | 'presentation'; presenter: string | null; topic: string | null };
export type UploadMeeting = { id: string; slug: string; startsAt: string; upcoming: boolean; education_minutes: number; slots: UploadSlot[] };

/** How far back and ahead the Super Admins' "Upload for a presenter" list reaches (owner, 2026-12-04). */
export const UPLOAD_DAYS_BACK = 30;
export const UPLOAD_DAYS_AHEAD = 70;

/**
 * Regular meetings from the last 30 days and the next 10 weeks, with their 5- and 10-minute presenters, so the
 * support team can upload a presentation for a member (owner, 2026-12-04). Cancelled and hidden meetings are left out.
 */
export async function loadUploadMeetings(now = Date.now()): Promise<UploadMeeting[]> {
  const db = createAdminClient();
  if (!db) return [];
  const { data } = await db
    .from('meetings')
    .select('id, slug, starts_at, ends_at, education_minutes, meeting_speakers(slot, display_name, topic)')
    .eq('category', 'Networking')
    .is('cancelled_reason', null)
    .eq('hidden', false)
    .gte('starts_at', new Date(now - UPLOAD_DAYS_BACK * 86400000).toISOString())
    .lte('starts_at', new Date(now + UPLOAD_DAYS_AHEAD * 86400000).toISOString())
    .order('starts_at');
  return (data ?? []).map((m) => ({
    id: m.id,
    slug: m.slug,
    startsAt: m.starts_at,
    upcoming: Date.parse(m.ends_at) > now,
    education_minutes: m.education_minutes,
    slots: (['education', 'presentation'] as const).map((slot) => {
      const s = (m.meeting_speakers ?? []).find((x) => x.slot === slot);
      return { slot, presenter: s?.display_name ?? null, topic: s?.topic ?? null };
    }),
  }));
}
