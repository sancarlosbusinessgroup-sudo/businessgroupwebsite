import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261208000004_group_meeting_end.sql (owner, 2026-12-08): when the group meeting really ended. Members read
// it (their own Left early depends on it); only admins write it directly. Members' presses on the slides go through a
// server action that checks the meeting is on and then writes with the server key.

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

const meetingId = '00000000-0000-4000-8000-0000000000e1';
const setup = [
  `insert into meetings (id, slug, title, category, starts_at, ends_at) values ('${meetingId}', 'group-end-test', 'Group end test', 'Networking', '2027-02-01T16:15:00Z', '2027-02-01T17:45:00Z')`,
];

describe('Group meeting ended', () => {
  it('admins set it; members read it but cannot write it; visitors see nothing', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await q(`insert into meeting_group_ends (meeting_id, ended_at, ended_by) values ($1, '2027-02-01T17:30:00Z', $2)`, [meetingId, ids.admin]);
      await fails(q, `insert into meeting_group_ends (meeting_id, ended_at) values ($1, now())`, [meetingId], /duplicate key/);
      await q(`update meeting_group_ends set ended_at = '2027-02-01T17:32:00Z' where meeting_id = $1`, [meetingId]);
      expect(await q(`select count(*)::int as n from meeting_group_ends where meeting_id = $1`, [meetingId])).toEqual([{ n: 1 }]);
    });
    const withEnd = [...setup, `insert into meeting_group_ends (meeting_id, ended_at) values ('${meetingId}', '2027-02-01T17:30:00Z')`];
    await asAfter(withEnd, ids.member, async (q) => {
      expect(await q(`select count(*)::int as n from meeting_group_ends where meeting_id = $1`, [meetingId])).toEqual([{ n: 1 }]);
      await q(`update meeting_group_ends set ended_at = now() where meeting_id = $1`, [meetingId]);
      await q(`delete from meeting_group_ends where meeting_id = $1`, [meetingId]);
      // RLS: the update and delete above touched nothing.
      expect(await q(`select (ended_at = '2027-02-01T17:30:00Z'::timestamptz) as same from meeting_group_ends where meeting_id = $1`, [meetingId])).toEqual([
        { same: true },
      ]);
      await fails(
        q,
        `insert into meeting_group_ends (meeting_id, ended_at) values ($1, now())`,
        ['00000000-0000-4000-8000-0000000000e2'],
        /row-level security|foreign key/,
      );
    });
    await as(anon, async (q) => {
      await expect(q(`select meeting_id from meeting_group_ends`)).rejects.toThrow(/permission denied/);
    });
  });
});
