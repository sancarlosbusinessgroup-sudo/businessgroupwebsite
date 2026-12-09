import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261209000001_action_items_done.sql (owner, 2026-12-09): DONE on the admin notifications. Admins read
// every mark, mark one done in their own name and undo any; no edits. Members, applicants and visitors have no access.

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

const mark = `insert into action_items_done (item_key, item_title, done_by_name, done_by) values ($1, $2, 'Test', $3)`;
// A mark by another admin (member3 made an admin for the test).
const otherAdmin = [
  `update profiles set role = 'admin' where id = '${ids.member3}'`,
  `insert into action_items_done (item_key, item_title, done_by, done_by_name) values ('emails', '2 emails failed', '${ids.member3}', 'Other Admin')`,
];

describe('Notifications marked DONE', () => {
  it('admins see every mark, mark one done in their own name and undo any', async () => {
    await asAfter(otherAdmin, ids.admin, async (q) => {
      expect(await q(`select item_key, done_by_name from action_items_done`)).toEqual([{ item_key: 'emails', done_by_name: 'Other Admin' }]);
      await q(mark, ['attendance', 'Take attendance for the Dec 7, 2026 meeting', ids.admin]);
      // The same notification twice is refused (the website ignores the repeat); not in someone else's name; no blanks.
      await fails(q, mark, ['attendance', 'Take attendance for the Dec 7, 2026 meeting', ids.admin], /duplicate key/);
      await fails(q, mark, ['zoom-link', 'Add the Zoom link', ids.member3], /row-level security/);
      await fails(q, mark, ['', 'x', ids.admin], /check constraint/);
      await fails(q, `update action_items_done set item_title = 'x'`, [], /permission denied/);
      // Undo another admin's mark.
      await q(`delete from action_items_done where item_key = 'emails'`);
      expect(await q(`select item_key, done_by from action_items_done`)).toEqual([{ item_key: 'attendance', done_by: ids.admin }]);
    });
  });

  it('members, applicants and visitors cannot read or mark', async () => {
    for (const who of [ids.member, ids.pending]) {
      await asAfter(otherAdmin, who, async (q) => {
        expect(await q(`select * from action_items_done`)).toEqual([]);
        await fails(q, mark, ['emails', '3 emails failed', who], /row-level security/);
        expect(await q(`delete from action_items_done returning item_key`)).toEqual([]);
      });
    }
    await as(anon, async (q) => {
      await expect(q(`select * from action_items_done`)).rejects.toThrow(/permission denied/);
    });
  });
});
