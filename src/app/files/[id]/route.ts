// Files admins uploaded for the Member Recap (owner, 2026-12-08: forms to download). The recap also goes to visitors,
// so anyone with the link can download; the files themselves stay in private storage and each visit gets a fresh
// short-lived link that downloads under the file's own name.
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const missing = () => new NextResponse('This file is no longer available. Please ask the Management Team for a new link.', { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return missing();
  const db = createAdminClient();
  if (!db) return missing();
  const { data: f } = await db.from('recap_files').select('storage_path, file_name').eq('id', id).maybeSingle();
  if (!f) return missing();
  const { data } = await db.storage.from('recap-files').createSignedUrl(f.storage_path, 600, { download: f.file_name });
  if (!data?.signedUrl) return missing();
  return NextResponse.redirect(data.signedUrl, { headers: { 'cache-control': 'no-store' } });
}
