import 'server-only';
import { mediaUrl, env } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { publicClient } from '@/lib/supabase/public';
import type { Tables } from '@/lib/database.types';
import { linkPagePath, reviewPagePath } from '@/lib/tools/member-pages';

/** What the tools fill in from the member's profile (owner: "filled in from your profile"). */
export type ToolProfile = {
  id: string;
  slug: string;
  name: string;
  firstName: string;
  business: string;
  category: string;
  phone: string;
  email: string;
  website: string;
  photoUrl: string | null;
  logoUrl: string | null;
  /** Shown in the public directory, so the site can serve their photo and logo for email signatures. */
  publicListed: boolean;
  profileUrl: string;
  linkPageUrl: string;
  reviewPageUrl: string;
};

export async function getToolProfile(p: Tables<'profiles'>, loginEmail: string | null): Promise<ToolProfile> {
  const supabase = await createClient();
  const [contact, cat] = await Promise.all([
    supabase.from('member_contacts').select('email, phone').eq('profile_id', p.id).maybeSingle(),
    p.category_id ? supabase.from('categories').select('name').eq('id', p.category_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const site = env.siteUrl;
  let website = p.website ?? '';
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  return {
    id: p.id,
    slug: p.slug,
    name: `${p.first_name} ${p.last_name}`.trim(),
    firstName: p.first_name,
    business: p.business_name,
    category: cat.data?.name ?? '',
    phone: contact.data?.phone ?? '',
    email: contact.data?.email ?? loginEmail ?? '',
    website,
    photoUrl: mediaUrl('profile-media', p.avatar_path),
    logoUrl: mediaUrl('profile-media', p.logo_path),
    publicListed: p.status === 'approved' && p.show_in_directory && !p.is_past_member,
    profileUrl: `${site}/members/${p.slug}`,
    linkPageUrl: `${site}${linkPagePath(p.slug)}`,
    reviewPageUrl: `${site}${reviewPagePath(p.slug)}`,
  };
}

export type MemberPage = Tables<'member_pages'>;

/** The signed-in member's own pages (both kinds), whether on or off. */
export async function getMyPages(profileId: string): Promise<{ links: MemberPage | null; review: MemberPage | null }> {
  const supabase = await createClient();
  const { data } = await supabase.from('member_pages').select('*').eq('profile_id', profileId);
  const rows = data ?? [];
  return { links: rows.find((r) => r.kind === 'links') ?? null, review: rows.find((r) => r.kind === 'review') ?? null };
}

/** A public page as a visitor sees it (null when off, switched off by an admin, or its owner has left). */
export async function getPublicPage(kind: 'links' | 'review', slug: string): Promise<MemberPage | null> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const { data } = await publicClient().from('member_pages').select('*').eq('kind', kind).eq('slug', slug).maybeSingle();
  return data ?? null;
}

export type PageOwner = {
  name: string;
  business: string;
  category: string;
  photoUrl: string | null;
  logoUrl: string | null;
  slug: string;
  inDirectory: boolean;
};

/**
 * The owner of a public page: name, photo and logo, so clients can tell the page is genuine. Read with the visitor's
 * own access; members hidden from the public directory (the support team) fall back to the page's business name.
 */
export async function getPageOwner(profileId: string): Promise<PageOwner | null> {
  const { data } = await publicClient()
    .from('profiles')
    .select('first_name, last_name, business_name, slug, avatar_path, logo_path, categories(name)')
    .eq('id', profileId)
    .maybeSingle();
  if (!data) return null;
  const cat = (data as unknown as { categories: { name: string } | null }).categories;
  return {
    name: `${data.first_name} ${data.last_name}`.trim(),
    business: data.business_name,
    category: cat?.name ?? '',
    photoUrl: mediaUrl('profile-media', data.avatar_path),
    logoUrl: mediaUrl('profile-media', data.logo_path),
    slug: data.slug,
    inDirectory: true,
  };
}
