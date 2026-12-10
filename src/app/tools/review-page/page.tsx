import type { Metadata } from 'next';
import { requireMember } from '@/lib/auth';
import { getMyPages, getToolProfile } from '@/lib/data/tools';
import { ToolShell } from '@/components/tools/ToolShell';
import { ReviewPageEditor } from './ReviewPageEditor';

export const metadata: Metadata = { title: 'Google review page', robots: { index: false, follow: false } };

/** Tools → Google review page (owner, 2026-12-10, tool 2): saved to the profile and editable. */
export default async function ReviewPageTool() {
  const viewer = await requireMember('/tools/review-page');
  const [me, pages] = await Promise.all([getToolProfile(viewer.profile, viewer.email), getMyPages(viewer.profile.id)]);
  const p = pages.review;
  return (
    <ToolShell
      title="Google review page"
      lead="A page for your clients: three short questions in their own words, an optional tidy-up, then one tap to post on Google. Every client gets the same Google button, whatever they think."
    >
      <ReviewPageEditor
        me={me}
        page={
          p
            ? {
                businessName: p.business_name,
                googleReviewUrl: p.google_review_url ?? '',
                showOnProfile: p.show_on_profile,
                active: p.active,
                adminOff: p.admin_off,
                visits: p.visits,
                googleTaps: Number((p.taps as Record<string, number> | null)?.google ?? 0),
              }
            : null
        }
        aiOn={!!(process.env.GEMINI_API_KEY || process.env.ZAI_API_KEY)}
      />
    </ToolShell>
  );
}
