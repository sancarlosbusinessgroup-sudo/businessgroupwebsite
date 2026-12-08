import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261208000005_website_suggestions.sql (owner, 2026-12-08): "Suggest a Website Change". Approved members add
// their own suggestions (always 'new'); they see only their own; Super Admins (is_owner) see and update all; no deletes;
// visitors have no access.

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

const insert = `insert into website_suggestions (kind, area, suggestion, page_path, submitted_by, submitter_name) values ($1, 'Meetings', $2, '/meetings', $3, 'Test') returning id`;
const others = [
  `insert into website_suggestions (kind, suggestion, submitted_by, submitter_name) values ('problem', 'Other member idea', '${ids.member3}', 'Other')`,
];

describe('Website change suggestions', () => {
  it('members add their own and see only theirs; they cannot set a status, change, or delete', async () => {
    await asAfter(others, ids.member, async (q) => {
      await q(insert, ['change', 'Bigger buttons on Meetings', ids.member]);
      const mine = await q(`select suggestion, status, submitted_by from website_suggestions where submitted_by = $1`, [ids.member]);
      expect(mine).toEqual([{ suggestion: 'Bigger buttons on Meetings', status: 'new', submitted_by: ids.member }]);
      // Not for someone else, not already marked, not empty, not an unknown kind.
      await fails(q, insert, ['change', 'x', ids.member3], /row-level security/);
      await fails(q, `insert into website_suggestions (suggestion, submitter_name, status) values ('x', 'T', 'done')`, [], /row-level security/);
      await fails(q, insert, ['change', '   ', ids.member], /check constraint/);
      await fails(q, insert, ['other', 'x', ids.member], /check constraint/);
      await q(`update website_suggestions set status = 'done'`);
      expect(await q(`select status from website_suggestions where submitted_by = $1`, [ids.member])).toEqual([{ status: 'new' }]);
      // Only their own: the other member's suggestion is not visible.
      expect(await q(`select count(*)::int as n from website_suggestions where submitted_by <> $1`, [ids.member])).toEqual([{ n: 0 }]);
      await fails(q, `delete from website_suggestions`, [], /permission denied/);
    });
  });

  it('Super Admins see every suggestion and mark them; other admins see only their own', async () => {
    await asAfter([...others, `update profiles set is_owner = false where id = '${ids.admin}'`], ids.admin, async (q) => {
      expect(await q(`select count(*)::int as n from website_suggestions where submitted_by is distinct from $1`, [ids.admin])).toEqual([{ n: 0 }]);
    });
    await asAfter([...others, `update profiles set is_owner = true where id = '${ids.admin}'`], ids.admin, async (q) => {
      expect(await q(`select suggestion from website_suggestions where suggestion = 'Other member idea'`)).toEqual([{ suggestion: 'Other member idea' }]);
      await q(`update website_suggestions set status = 'seen', checked_at = now() where suggestion = 'Other member idea'`);
      expect(await q(`select status from website_suggestions where suggestion = 'Other member idea'`)).toEqual([{ status: 'seen' }]);
    });
  });

  it('pending applicants and visitors cannot send or read suggestions', async () => {
    await asAfter([], ids.pending, async (q) => {
      await fails(q, insert, ['new', 'x', ids.pending], /row-level security/);
    });
    await as(anon, async (q) => {
      await expect(q(`select id from website_suggestions`)).rejects.toThrow(/permission denied/);
    });
  });
});
