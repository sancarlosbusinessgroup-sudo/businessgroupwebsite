import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminNav } from '@/components/AdminNav';
import { HowThisWorks } from '@/components/HowThisWorks';
import { EmptyState } from '@/components/ui';
import { UploadPresentationDialog } from '@/app/meetings/UploadPresentationDialog';
import { isSuperAdmin, requireAdmin } from '@/lib/auth';
import { slotShortFor, slotTitleFor } from '@/lib/content';
import { formatMeetingDate, formatShortDate } from '@/lib/dates';
import { loadMaterials, loadUploadMeetings, type Material } from '@/lib/data/materials';
import { getPresentationMaterials } from '@/lib/data/presentation-materials';
import { createClient } from '@/lib/supabase/server';
import { STORAGE_PLAN_BYTES, formatBytes, isCanvaUrl, slideLabel, toSlideKey } from '@/lib/slides';

export const metadata: Metadata = { title: 'Presentation Materials' };
export const dynamic = 'force-dynamic';

const kindLabel: Record<Material['kind'], string> = {
  pdf: 'PDF',
  powerpoint: 'PowerPoint',
  image: 'Image',
  youtube: 'YouTube video',
  link: 'Website link',
};

const afterLabel = (k: string) => {
  const key = toSlideKey(k);
  return key ? slideLabel(key) : k;
};

/** Every file, video and website added to past and upcoming meeting slides, with the storage each file uses (owner, 2026-10-27). */
export default async function AdminMaterialsPage() {
  const viewer = await requireAdmin();
  // The support team (Super Admins) uploads presentations for members here (owner, 2026-12-04).
  const support = isSuperAdmin(viewer);
  const [{ materials, fileBytes, fileCount, linkCount }, uploadMeetings] = await Promise.all([loadMaterials(), support ? loadUploadMeetings() : []]);
  const slotMaterials = support
    ? await getPresentationMaterials(
        await createClient(),
        uploadMeetings.map((m) => m.id),
      )
    : [];
  const afterOf = { education: 'five_minute', presentation: 'ten_minute' } as const;
  const share = (fileBytes / STORAGE_PLAN_BYTES) * 100;

  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-6 pt-8 pb-16">
        <h1 className="font-display m-0 text-[clamp(28px,3.4vw,40px)] font-extrabold">Presentation Materials</h1>
        <AdminNav current="/admin/materials" />
        <HowThisWorks tab="/admin/materials" />

        {support ? (
          <section className="card flex flex-col gap-3.5 p-[22px]" aria-labelledby="upload-h">
            <div>
              <h2 id="upload-h" className="font-display m-0 text-[22px] font-extrabold">
                Upload for a presenter
              </h2>
              <p className="text-ink-muted m-0 mt-1 text-sm">
                Add a member’s PDF, PowerPoint, image, YouTube video or website to their 5- or 10-minute presentation. It shows as an “Open in a new tab”
                button on their presentation slide, and members can open it after the meeting. Meetings from the last 30 days and the next 10 weeks.
              </p>
            </div>
            {uploadMeetings.length ? (
              <ul className="m-0 flex list-none flex-col p-0" aria-label="Meetings to upload presentations for">
                {uploadMeetings.map((m) => {
                  const when = formatMeetingDate(new Date(m.startsAt));
                  return (
                    <li key={m.id} className="border-line-soft flex flex-wrap items-baseline gap-x-6 gap-y-1 border-t py-3">
                      <p className="m-0 min-w-[200px] font-semibold">
                        <Link href={`/present/${m.slug}`}>{when}</Link>
                        {m.upcoming ? null : <span className="text-ink-muted font-normal"> · past</span>}
                      </p>
                      <ul className="m-0 flex flex-1 list-none flex-col gap-1 p-0 text-sm">
                        {m.slots.map((s) => {
                          const items = slotMaterials.filter((x) => x.meetingId === m.id && x.afterSlide === afterOf[s.slot]);
                          return (
                            <li key={s.slot}>
                              {slotShortFor(s.slot, m)}: {s.presenter ?? <span className="text-ink-muted">open</span>}
                              {s.topic ? <em> · “{s.topic}”</em> : null}
                              {s.presenter ? (
                                <>
                                  {' · '}
                                  <UploadPresentationDialog
                                    mode="admin"
                                    meetingId={m.id}
                                    slot={s.slot}
                                    title={slotTitleFor(s.slot, m)}
                                    when={when}
                                    presenter={s.presenter}
                                    items={items}
                                  />
                                </>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="No meetings to upload for">Regular meetings from the last 30 days and the next 10 weeks appear here.</EmptyState>
            )}
          </section>
        ) : null}

        <section className="card flex flex-col gap-3 p-[22px]" aria-labelledby="space-h">
          <h2 id="space-h" className="font-display m-0 text-[22px] font-extrabold">
            Space used
          </h2>
          <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="border-line rounded-[14px] border p-4">
              <dt className="text-ink-muted text-sm font-semibold">Uploaded files</dt>
              <dd className="font-display m-0 text-2xl font-extrabold">{fileCount}</dd>
            </div>
            <div className="border-line rounded-[14px] border p-4">
              <dt className="text-ink-muted text-sm font-semibold">File storage they use</dt>
              <dd className="font-display m-0 text-2xl font-extrabold">{formatBytes(fileBytes)}</dd>
              <dd className="text-ink-muted m-0 text-sm">{share < 0.1 ? 'under 0.1' : share.toFixed(1)}% of the 1 GB included in the free plan</dd>
            </div>
            <div className="border-line rounded-[14px] border p-4">
              <dt className="text-ink-muted text-sm font-semibold">Videos and website links</dt>
              <dd className="font-display m-0 text-2xl font-extrabold">{linkCount}</dd>
              <dd className="text-ink-muted m-0 text-sm">No file storage, only a short database record each</dd>
            </div>
          </dl>
        </section>

        <section className="card flex flex-col gap-3.5 p-[22px]" aria-labelledby="list-h">
          <h2 id="list-h" className="font-display m-0 text-[22px] font-extrabold">
            All materials, newest meeting first
          </h2>
          {materials.length ? (
            <div className="overflow-x-auto" role="region" aria-label="Presentation materials table" tabIndex={0}>
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-line border-b">
                    <th scope="col" className="py-2 pr-4">
                      Meeting
                    </th>
                    <th scope="col" className="py-2 pr-4">
                      Shown after
                    </th>
                    <th scope="col" className="py-2 pr-4">
                      Type
                    </th>
                    <th scope="col" className="py-2 pr-4">
                      Title
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right">
                      Size
                    </th>
                    <th scope="col" className="py-2">
                      Open
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m) => {
                    const type = m.kind === 'link' && isCanvaUrl(m.url) ? 'Canva presentation' : kindLabel[m.kind];
                    const name = m.title || type;
                    const href = m.kind === 'link' || m.kind === 'youtube' ? m.url : `/present/${m.meetingSlug}/material/${m.id}`;
                    return (
                      <tr key={m.id} className="border-line-soft border-b align-top">
                        <td className="py-2.5 pr-4">
                          <Link href={`/present/${m.meetingSlug}`} className="font-semibold">
                            {formatShortDate(new Date(m.startsAt))}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-4">{afterLabel(m.afterSlide)}</td>
                        <td className="py-2.5 pr-4">
                          {type}
                          {m.kind === 'pdf' && m.pageCount ? ` · ${m.pageCount} page${m.pageCount === 1 ? '' : 's'}` : ''}
                        </td>
                        <td className="py-2.5 pr-4">{name}</td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">{m.bytes === null ? '—' : formatBytes(m.bytes)}</td>
                        <td className="py-2.5">
                          {href ? (
                            <a href={href} target="_blank" rel="noopener noreferrer" className="font-bold">
                              Open<span className="sr-only"> {name}</span>
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No materials yet">Files, videos and website links added in Customize slides appear here.</EmptyState>
          )}
        </section>
      </div>
    </div>
  );
}
