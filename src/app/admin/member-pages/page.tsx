import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminNav } from '@/components/AdminNav';
import { HowThisWorks } from '@/components/HowThisWorks';
import { EmptyState, Pill } from '@/components/ui';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { linkPagePath, reviewPagePath } from '@/lib/tools/member-pages';
import { AdminPageSwitch } from './AdminPageSwitch';

export const metadata: Metadata = { title: 'Member Pages' };

/** Admin → Member Pages (owner, 2026-12-10): members' public link and review pages, with a switch-off. */
export default async function AdminMemberPagesPage() {
  await requireAdmin('/admin/member-pages');
  const supabase = await createClient();
  const { data: pages, error } = await supabase
    .from('member_pages')
    .select('id, kind, slug, business_name, active, admin_off, visits, updated_at, profile_id')
    .order('updated_at', { ascending: false });
  if (error) throw new Error('Could not load the member pages');
  const ids = [...new Set((pages ?? []).map((p) => p.profile_id))];
  const { data: owners } = ids.length
    ? await supabase.from('profiles').select('id, first_name, last_name, is_past_member').in('id', ids)
    : { data: [] as { id: string; first_name: string; last_name: string; is_past_member: boolean }[] };
  const ownerOf = new Map((owners ?? []).map((o) => [o.id, o]));
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-6 pt-8 pb-16">
        <h1 className="font-display m-0 text-[clamp(28px,3.4vw,40px)] font-extrabold">Member Pages</h1>
        <AdminNav current="/admin/member-pages" />
        <HowThisWorks tab="/admin/member-pages" />
        {pages?.length ? (
          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[720px] border-collapse text-left text-[15px]">
              <thead>
                <tr className="border-line border-b">
                  <th scope="col" className="p-3">
                    Member
                  </th>
                  <th scope="col" className="p-3">
                    Page
                  </th>
                  <th scope="col" className="p-3">
                    Status
                  </th>
                  <th scope="col" className="p-3">
                    Visits
                  </th>
                  <th scope="col" className="p-3">
                    Last changed
                  </th>
                  <th scope="col" className="p-3">
                    <span className="sr-only">Switch</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pages.map((p) => {
                  const o = ownerOf.get(p.profile_id);
                  const path = p.kind === 'links' ? linkPagePath(p.slug) : reviewPagePath(p.slug);
                  const status = p.admin_off ? (
                    <Pill tone="red">Switched off by an admin</Pill>
                  ) : o?.is_past_member ? (
                    <Pill tone="gray">Off (past member)</Pill>
                  ) : p.active ? (
                    <Pill tone="green">On</Pill>
                  ) : (
                    <Pill tone="amber">Off (by the member)</Pill>
                  );
                  return (
                    <tr key={p.id} className="border-line-soft border-b align-top last:border-0">
                      <td className="p-3">{o ? `${o.first_name} ${o.last_name}` : '—'}</td>
                      <td className="p-3">
                        <span className="block font-semibold">{p.kind === 'links' ? 'Link page' : 'Google review page'}</span>
                        <Link href={path} target="_blank" rel="noopener" className="text-sm break-all">
                          {path}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </Link>
                        <span className="text-ink-muted block text-sm">{p.business_name}</span>
                      </td>
                      <td className="p-3">{status}</td>
                      <td className="p-3">{p.visits}</td>
                      <td className="p-3">{fmt.format(new Date(p.updated_at))}</td>
                      <td className="p-3">
                        <AdminPageSwitch
                          id={p.id}
                          off={p.admin_off}
                          label={`${p.kind === 'links' ? 'link page' : 'review page'} of ${o ? `${o.first_name} ${o.last_name}` : p.slug}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No member pages yet">Pages members make in Tools appear here.</EmptyState>
        )}
      </div>
    </div>
  );
}
