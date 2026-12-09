import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';
import type { Tables } from './database.types';

export type Viewer = {
  userId: string;
  email: string | null;
  profile: Tables<'profiles'> | null;
};

/** The signed-in user and their profile (cached per request). */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  return { userId: user.id, email: user.email ?? null, profile };
});

export const isApproved = (v: Viewer | null) => v?.profile?.status === 'approved';
export const isAdmin = (v: Viewer | null) => isApproved(v) && v?.profile?.role === 'admin';
/**
 * Super Admins (owner, 2026-11-24): Viv, Cedrick, Rachanee and Shermaine, the admins with `profiles.is_owner`. They have
 * every admin page; other admins have everything except the Gallery tab. The title is never shown on the site.
 */
export const isSuperAdmin = (v: Viewer | null) => isAdmin(v) && !!v?.profile?.is_owner;

/** For member pages: signed in AND approved, otherwise redirect. */
export async function requireMember(next: string): Promise<Viewer & { profile: Tables<'profiles'> }> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  // Only approved members can be logged in (owner, 2026-10-24); the proxy normally signs others out before this.
  if (!viewer.profile || viewer.profile.status !== 'approved')
    redirect(`/login?notice=${viewer.profile?.status === 'declined' || viewer.profile?.status === 'inactive' ? 'inactive' : 'pending'}`);
  return viewer as Viewer & { profile: Tables<'profiles'> };
}

/** `next`: where to come back to after logging in (default the admin Overview). */
export async function requireAdmin(next = '/admin'): Promise<Viewer & { profile: Tables<'profiles'> }> {
  const viewer = await requireMember(next);
  if (viewer.profile.role !== 'admin') redirect('/dashboard');
  return viewer;
}

/** Super Admin pages (Admin → Gallery): other admins go back to the admin Overview. */
export async function requireSuperAdmin(): Promise<Viewer & { profile: Tables<'profiles'> }> {
  const viewer = await requireAdmin();
  if (!viewer.profile.is_owner) redirect('/admin');
  return viewer;
}

/** Only allow same-site relative redirect targets. */
export function safeNext(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback;
  return next;
}
