import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { ids, withClient } from './helpers';

// Migration 20261204000004_closed_business_super_admins.sql (owner, 2026-12-04): a closed business entry is seen only
// by its giver, its receiver and the Super Admins (is_owner). Other admins still see open referral slips.

const outsider = '00000000-0000-4000-8000-000000000004';

async function actAs(c: pg.Client, id: string) {
  await c.query(`set local role authenticated`);
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: id, role: 'authenticated' })]);
}
async function asPostgres(c: pg.Client) {
  await c.query('reset role');
  await c.query(`select set_config('request.jwt.claims', '', true)`);
}
async function tx<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  return withClient(async (c) => {
    await c.query('begin');
    try {
      return await fn(c);
    } finally {
      await c.query('rollback');
    }
  });
}

/** One closed business and one open referral between member and member3; returns their ids. */
async function seed(c: pg.Client) {
  const closed = (
    await c.query(
      `insert into referrals (from_id, to_id, contact_name, status, amount, closed_at) values ($1, $2, 'Secret closed client', 'closed_deal', 9000, now()) returning id`,
      [ids.member, ids.member3],
    )
  ).rows[0].id as string;
  const open = (
    await c.query(`insert into referrals (from_id, to_id, contact_name, status) values ($1, $2, 'Open referral client', 'new') returning id`, [
      ids.member,
      ids.member3,
    ])
  ).rows[0].id as string;
  await c.query(
    `insert into admin_audit_log (actor_id, action, table_name, row_id, subject_id, after) values (null, 'update', 'referrals', $1, $2, '{}'::jsonb)`,
    [closed, ids.member],
  );
  await c.query(
    `insert into email_log (kind, dedupe_key, profile_id, recipient, subject, status) values ('referral_received', $1, $2, 'x@example.org', 'Closed business recorded from M: Secret closed client', 'sent')`,
    [closed, ids.member3],
  );
  return { closed, open };
}

const visible = async (c: pg.Client, sql: string, params: unknown[]) => (await c.query(sql, params)).rowCount;

describe('closed business: Super Admins only', () => {
  it('giver and receiver see their closed business; another member does not', async () => {
    await tx(async (c) => {
      const { closed } = await seed(c);
      for (const who of [ids.member, ids.member3]) {
        await actAs(c, who);
        expect(await visible(c, `select id from referrals where id = $1`, [closed])).toBe(1);
        await asPostgres(c);
      }
      await actAs(c, outsider);
      expect(await visible(c, `select id from referrals where id = $1`, [closed])).toBe(0);
    });
  });

  it('a regular admin sees open slips but not closed business, its history or its emails, and cannot change or delete it', async () => {
    await tx(async (c) => {
      const { closed, open } = await seed(c);
      await actAs(c, ids.admin);
      expect(await visible(c, `select id from referrals where id = $1`, [open])).toBe(1);
      expect(await visible(c, `select id from referrals where id = $1`, [closed])).toBe(0);
      expect(await visible(c, `select id from admin_audit_log where row_id = $1`, [closed])).toBe(0);
      expect(await visible(c, `select id from email_log where dedupe_key = $1`, [closed])).toBe(0);
      expect(await visible(c, `update referrals set amount = 1 where id = $1 returning id`, [closed])).toBe(0);
      expect(await visible(c, `delete from referrals where id = $1 returning id`, [closed])).toBe(0);
      // …and cannot turn someone else's open slip into closed business.
      await c.query('savepoint s');
      await expect(c.query(`update referrals set status = 'closed_deal' where id = $1`, [open])).rejects.toThrow(/row-level security/);
      await c.query('rollback to savepoint s');

      // Member Stats: no per-member closed business figures.
      const stats = (await c.query(`select closed_deals, closed_deals_received from admin_member_stats() where profile_id = $1`, [ids.member])).rows[0];
      expect(stats).toEqual({ closed_deals: null, closed_deals_received: null });
      const amounts = (await c.query(`select closed_amount_given from admin_member_amounts() where profile_id = $1`, [ids.member])).rows[0];
      expect(amounts).toEqual({ closed_amount_given: null });
    });
  });

  it('a Super Admin sees and can edit every closed business entry, with its history, emails and per-member figures', async () => {
    await tx(async (c) => {
      const { closed } = await seed(c);
      await c.query(`update profiles set is_owner = true where id = $1`, [ids.admin]);
      await actAs(c, ids.admin);
      expect(await visible(c, `select id from referrals where id = $1`, [closed])).toBe(1);
      expect(await visible(c, `select id from admin_audit_log where row_id = $1`, [closed])).toBe(1);
      expect(await visible(c, `select id from email_log where dedupe_key = $1`, [closed])).toBe(1);
      expect(await visible(c, `update referrals set amount = 9500 where id = $1 returning id`, [closed])).toBe(1);
      const stats = (await c.query(`select closed_deals from admin_member_stats() where profile_id = $1`, [ids.member])).rows[0];
      expect(Number(stats.closed_deals)).toBeGreaterThanOrEqual(1);
      const amounts = (await c.query(`select closed_amount_given from admin_member_amounts() where profile_id = $1`, [ids.member])).rows[0];
      expect(Number(amounts.closed_amount_given)).toBeGreaterThanOrEqual(9500);
    });
  });

  it('everyone still gets the group totals', async () => {
    await tx(async (c) => {
      await seed(c);
      await actAs(c, outsider);
      const t = (await c.query(`select group_totals() as t`)).rows[0].t;
      expect(Number(t.closed_deals)).toBeGreaterThanOrEqual(1);
      expect(Number(t.closed_amount)).toBeGreaterThanOrEqual(9000);
    });
  });
});
