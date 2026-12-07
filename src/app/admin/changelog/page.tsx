import type { Metadata } from 'next';
import { AdminNav } from '@/components/AdminNav';
import { HowThisWorks } from '@/components/HowThisWorks';
import { requireSuperAdmin } from '@/lib/auth';
import { changelog } from '@/lib/changelog';
import { ChangelogList } from './ChangelogList';

export const metadata: Metadata = { title: 'Changelog' };

/**
 * Admin → Changelog (owner, 2026-12-08): every change made to the website, newest first, with its date. Super Admins
 * only; other admins are sent back to the Overview. The entries live in `src/lib/changelog.ts`, one added with every change.
 */
export default async function AdminChangelogPage() {
  await requireSuperAdmin();
  return (
    <div className="bg-canvas">
      <div className="container-site flex flex-col gap-6 pt-8 pb-16">
        <h1 className="font-display m-0 text-[clamp(28px,3.4vw,40px)] font-extrabold">Changelog</h1>
        <AdminNav current="/admin/changelog" />
        <HowThisWorks tab="/admin/changelog" />
        <ChangelogList entries={changelog} />
      </div>
    </div>
  );
}
