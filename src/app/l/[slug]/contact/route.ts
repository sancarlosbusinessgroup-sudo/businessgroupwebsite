import { getPageOwner, getPublicPage } from '@/lib/data/tools';
import { toVcards } from '@/lib/exports';
import { env } from '@/lib/env';
import { readButtons } from '@/lib/tools/member-pages';
import { recordPageHit } from '@/app/actions/tools';

/**
 * "Save my contact" on a member's digital card (owner, 2026-12-10): a vCard with only what the member put on their
 * page (the phone, email and website buttons), plus the page's own address. Nothing else from the profile.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await getPublicPage('links', slug);
  if (!page) return new Response('Not found', { status: 404 });
  const owner = await getPageOwner(page.profile_id);
  const buttons = readButtons(page.buttons);
  const phone = buttons.find((b) => b.kind === 'call' || b.kind === 'text')?.value ?? null;
  const email = buttons.find((b) => b.kind === 'email')?.value ?? null;
  const website = buttons.find((b) => b.kind === 'website')?.value ?? `${env.siteUrl}/l/${slug}`;
  const [first, ...rest] = (owner?.name ?? page.business_name).split(' ');
  const card = toVcards([
    {
      firstName: first ?? '',
      lastName: rest.join(' '),
      business: page.business_name,
      category: owner?.category ?? null,
      email,
      phone,
      website,
    },
  ]);
  await recordPageHit('links', slug, 'contact');
  return new Response(card, {
    headers: {
      'Content-Type': 'text/vcard; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slug}.vcf"`,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
