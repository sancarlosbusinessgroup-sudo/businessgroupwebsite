import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261205000004_guest_applications.sql (owner, 2026-12-05): application forms that came back on paper or
// as a PDF, kept with the guest until the Final Vote approves them.

type Q = (sql: string, p?: unknown[]) => Promise<Record<string, unknown>[]>;

async function fails(q: Q, sql: string, params: unknown[], pattern: RegExp) {
  await q('savepoint expect_fail');
  await expect(q(sql, params)).rejects.toThrow(pattern);
  await q('rollback to savepoint expect_fail');
}

async function asAfter(setup: string[], who: string, fn: (q: Q) => Promise<void>) {
  await withClient(async (c) => {
    await c.query('begin');
    try {
      for (const sql of setup) await c.query(sql);
      await c.query(`set local role authenticated`);
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, role: 'authenticated' })]);
      await fn(async (sql, p = []) => (await c.query(sql, p)).rows);
    } finally {
      await c.query('rollback');
    }
  });
}

const guestId = '00000000-0000-4000-8000-0000000000c1';
const setup = [
  `insert into guest_requests (id, first_name, last_name, email, status) values ('${guestId}', 'Paula', 'Paper', 'paula.paper@example.com', 'visited')`,
];
const insert = `insert into guest_applications (guest_id, years_in_business, product_service, signature_name, "references")
  values ($1, '3 years', 'Bookkeeping for small businesses', 'Paula Paper', '[{"name":"Ref One","phone":"650-555-0101"}]'::jsonb)`;

describe('guest applications (paper or PDF forms)', () => {
  it('admins store and read them; members and visitors cannot', async () => {
    await asAfter(setup, ids.member, async (q) => {
      await fails(q, insert, [guestId], /row-level security/);
      expect(await q(`select guest_id from guest_applications`)).toEqual([]);
    });
    await asAfter(setup, ids.admin, async (q) => {
      await q(insert, [guestId]);
      const [row] = await q(`select signature_name, source, applied_on = current_date as today from guest_applications where guest_id = $1`, [guestId]);
      expect(row).toEqual({ signature_name: 'Paula Paper', source: 'paper', today: true });
      await q(`update guest_applications set source = 'email' where guest_id = $1`, [guestId]);
    });
    await as(anon, async (q) => {
      await expect(q(`select guest_id from guest_applications`)).rejects.toThrow(/permission denied/);
    });
  });

  it('one per guest, at most two references, and the required answers', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await q(insert, [guestId]);
      await fails(q, insert, [guestId], /duplicate key/);
      await fails(
        q,
        `update guest_applications set "references" = '[{"name":"a"},{"name":"b"},{"name":"c"}]'::jsonb where guest_id = $1`,
        [guestId],
        /check constraint/,
      );
      await fails(q, `update guest_applications set product_service = '' where guest_id = $1`, [guestId], /check constraint/);
      await fails(q, `update guest_applications set source = 'fax' where guest_id = $1`, [guestId], /check constraint/);
    });
  });

  it('goes away with the guest', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await q(insert, [guestId]);
      await q(`delete from guest_requests where id = $1`, [guestId]);
      expect(await q(`select guest_id from guest_applications where guest_id = $1`, [guestId])).toEqual([]);
    });
  });
});
