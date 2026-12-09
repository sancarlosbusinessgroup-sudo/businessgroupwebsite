// Opens a file attached to a guest's Background Check (owner, 2026-12-09). Admins only: the row and the private
// "background-files" bucket are both readable by admins alone (RLS), so anyone else gets "not available". Each visit
// gets a fresh link that lasts 5 minutes; images and PDFs open in the browser, other files download.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const INLINE = /^(image\/|application\/pdf$|text\/plain$)/;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const missing = () => new NextResponse('This file is not available. Sign in as an admin, or it may have been removed.', { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return missing();
  const db = await createClient();
  const { data: f } = await db.from('guest_background_files').select('storage_path, title, content_type').eq('id', id).maybeSingle();
  if (!f?.storage_path) return missing();
  const inline = INLINE.test(f.content_type ?? '');
  const { data } = await db.storage.from('background-files').createSignedUrl(f.storage_path, 300, inline ? undefined : { download: f.title });
  if (!data?.signedUrl) return missing();
  return NextResponse.redirect(data.signedUrl, { headers: { 'cache-control': 'no-store' } });
}
