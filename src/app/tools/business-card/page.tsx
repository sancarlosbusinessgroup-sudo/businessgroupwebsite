import type { Metadata } from 'next';
import { requireMember } from '@/lib/auth';
import { getMyPages, getToolProfile } from '@/lib/data/tools';
import { createClient } from '@/lib/supabase/server';
import { ToolShell } from '@/components/tools/ToolShell';
import { CardDesigner } from './CardDesigner';

export const metadata: Metadata = { title: 'Business card designer', robots: { index: false, follow: false } };

/** Tools → Business card designer (owner, 2026-12-10, tool 36). */
export default async function BusinessCardPage() {
  const viewer = await requireMember('/tools/business-card');
  const supabase = await createClient();
  const [me, pages, saved] = await Promise.all([
    getToolProfile(viewer.profile, viewer.email),
    getMyPages(viewer.profile.id),
    supabase.from('member_tool_settings').select('settings').eq('profile_id', viewer.profile.id).eq('tool', 'card').maybeSingle(),
  ]);
  const linkLive = !!pages.links && pages.links.active && !pages.links.admin_off;
  return (
    <ToolShell
      title="Business card designer"
      lead="Front and back, filled in from your profile. Download a print-ready PDF for any print shop, or a sheet of 10 to print at home."
    >
      <CardDesigner
        me={me}
        referLine={viewer.profile.listen_for ?? viewer.profile.ideal_client ?? ''}
        qrTargets={[
          ...(linkLive ? [{ value: me.linkPageUrl, label: 'My link page' }] : []),
          { value: me.profileUrl, label: 'My BARP profile' },
          ...(me.website ? [{ value: me.website, label: 'My website' }] : []),
        ]}
        saved={(saved.data?.settings ?? null) as Record<string, unknown> | null}
      />
    </ToolShell>
  );
}
