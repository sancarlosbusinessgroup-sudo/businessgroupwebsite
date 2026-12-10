import type { Metadata } from 'next';
import { requireMember } from '@/lib/auth';
import { getMyPages, getToolProfile } from '@/lib/data/tools';
import { readButtons, starterButtons } from '@/lib/tools/member-pages';
import { ToolShell } from '@/components/tools/ToolShell';
import { LinkPageEditor } from './LinkPageEditor';

export const metadata: Metadata = { title: 'Link page and digital card', robots: { index: false, follow: false } };

/** Tools → Link page and digital card (owner, 2026-12-10, tools 8 and 1): saved to the profile and editable. */
export default async function LinkPageTool() {
  const viewer = await requireMember('/tools/link-page');
  const [me, pages] = await Promise.all([getToolProfile(viewer.profile, viewer.email), getMyPages(viewer.profile.id)]);
  const page = pages.links;
  return (
    <ToolShell
      title="Link page and digital card"
      lead="One page with your contact card and all your links: for your Instagram bio, texts, flyers and QR codes. Change it any time; the address stays the same."
    >
      <LinkPageEditor
        me={me}
        page={
          page
            ? {
                businessName: page.business_name,
                headline: page.headline ?? '',
                theme: page.theme,
                showOnProfile: page.show_on_profile,
                buttons: readButtons(page.buttons),
                active: page.active,
                adminOff: page.admin_off,
                visits: page.visits,
                taps: (page.taps ?? {}) as Record<string, number>,
              }
            : null
        }
        starter={starterButtons({ website: me.website, phone: me.phone, email: me.email })}
      />
    </ToolShell>
  );
}
