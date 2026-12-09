// The admin notification bell (owner, 2026-11-24): the Overview's "Items that Need Immediate Action". Admins only.
// POST marks one DONE by hand, or undoes that (owner, 2026-12-09): hidden for every admin until undone.
import { NextResponse } from 'next/server';
import { getViewer, isAdmin } from '@/lib/auth';
import { loadActionItems } from '@/lib/data/admin-action-items';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const noStore = { 'cache-control': 'no-store' };

export async function GET() {
  if (!isAdmin(await getViewer())) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const items = await loadActionItems(await createClient());
  return NextResponse.json({ items: items.map(({ key, title, detail, href, tone, tab }) => ({ key, title, detail, href, tone, tab })) }, { headers: noStore });
}

/** Body: `{ key, title, done }`. `done: true` marks it DONE in the signed-in admin's name; `false` undoes it. */
export async function POST(req: Request) {
  const viewer = await getViewer();
  if (!isAdmin(viewer) || !viewer?.profile) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { key?: unknown; title?: unknown; done?: unknown } | null;
  const key = typeof body?.key === 'string' ? body.key.trim() : '';
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!key || key.length > 200 || !title || title.length > 300 || typeof body?.done !== 'boolean') {
    return NextResponse.json({ error: 'bad_request' }, { status: 400, headers: noStore });
  }
  const db = await createClient();
  const { error } = body.done
    ? await db.from('action_items_done').upsert(
        {
          item_key: key,
          item_title: title,
          done_by: viewer.userId,
          done_by_name: `${viewer.profile.first_name} ${viewer.profile.last_name}`.trim().slice(0, 120) || 'An admin',
        },
        { onConflict: 'item_key,item_title', ignoreDuplicates: true },
      )
    : await db.from('action_items_done').delete().eq('item_key', key).eq('item_title', title);
  if (error) return NextResponse.json({ error: 'save' }, { status: 500, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
