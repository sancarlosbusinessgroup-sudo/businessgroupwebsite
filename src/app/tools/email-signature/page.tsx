import type { Metadata } from 'next';
import { requireMember } from '@/lib/auth';
import { getMyPages, getToolProfile } from '@/lib/data/tools';
import { createClient } from '@/lib/supabase/server';
import { ToolShell } from '@/components/tools/ToolShell';
import { SignatureMaker } from './SignatureMaker';

export const metadata: Metadata = { title: 'Email signature', robots: { index: false, follow: false } };

/** Tools → Email signature (owner, 2026-12-10, tool 35). */
export default async function EmailSignaturePage() {
  const viewer = await requireMember('/tools/email-signature');
  const supabase = await createClient();
  const [me, pages, saved] = await Promise.all([
    getToolProfile(viewer.profile, viewer.email),
    getMyPages(viewer.profile.id),
    supabase.from('member_tool_settings').select('settings').eq('profile_id', viewer.profile.id).eq('tool', 'signature').maybeSingle(),
  ]);
  const live = (p: typeof pages.links) => !!p && p.active && !p.admin_off;
  return (
    <ToolShell title="Email signature" lead="Filled in from your profile. Choose a look, tick what to include, then copy it into your email app.">
      <SignatureMaker
        me={me}
        hasLinkPage={live(pages.links)}
        hasReviewPage={live(pages.review)}
        saved={(saved.data?.settings ?? null) as Record<string, unknown> | null}
      />
    </ToolShell>
  );
}
