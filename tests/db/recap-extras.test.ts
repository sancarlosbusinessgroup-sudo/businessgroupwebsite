import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261208000002_recap_extras.sql (owner, 2026-12-08): Member Recap choices per meeting and uploaded files.

type Q = (sql: string, p?: unknown[]) => Promise<Record<string, unknown>[]>;

async function fails(q: Q, sql: string, params: unknown[], pattern: RegExp) {
  await q('savepoint expect_fail');
  await expect(q(sql, params)).rejects.toThrow(pattern);
  await q('rollback to savepoint expect_fail');
}

async function asUser(who: string, fn: (q: Q) => Promise<void>) {
  await withClient(async (c) => {
    await c.query('begin');
    try {
      const meeting = await c.query(`select id from meetings order by starts_at limit 1`);
      await c.query(`set local role authenticated`);
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, role: 'authenticated' })]);
      await c.query(`select set_config('test.meeting', $1, true)`, [meeting.rows[0].id]);
      await fn(async (sql, p = []) => (await c.query(sql, p)).rows);
    } finally {
      await c.query('rollback');
    }
  });
}

describe('Member Recap choices and files', () => {
  it('admins save choices and files; members and visitors cannot see or change them', async () => {
    await asUser(ids.admin, async (q) => {
      const [{ m }] = (await q(`select current_setting('test.meeting') as m`)) as [{ m: string }];
      await q(`insert into meeting_recap_options (meeting_id, hidden_visitors, message_title, message) values ($1, '{g:x}', 'Forms', 'Hello')`, [m]);
      const [f] = await q(
        `insert into recap_files (title, storage_path, file_name, content_type, size_bytes, created_by) values ('Form', 'recap/a.pdf', 'a.pdf', 'application/pdf', 100, $1) returning id`,
        [ids.admin],
      );
      await q(`update meeting_recap_options set file_ids = array[$2::uuid] where meeting_id = $1`, [m, f!.id]);
      expect(await q(`select message_title, cardinality(file_ids) as n from meeting_recap_options`)).toEqual([{ message_title: 'Forms', n: 1 }]);
      await fails(
        q,
        `insert into recap_files (title, storage_path, file_name, content_type, size_bytes) values ('Big', 'recap/b.pdf', 'b.pdf', 'application/pdf', 30000000)`,
        [],
        /check constraint/,
      );
      await fails(q, `update meeting_recap_options set message = repeat('x', 5001)`, [], /check constraint/);
    });
    await asUser(ids.member, async (q) => {
      const [{ m }] = (await q(`select current_setting('test.meeting') as m`)) as [{ m: string }];
      expect(await q(`select meeting_id from meeting_recap_options`)).toEqual([]);
      expect(await q(`select id from recap_files`)).toEqual([]);
      await fails(q, `insert into meeting_recap_options (meeting_id) values ($1)`, [m], /row-level security/);
      await fails(
        q,
        `insert into recap_files (title, storage_path, file_name, content_type, size_bytes) values ('x', 'recap/c.pdf', 'c.pdf', 'application/pdf', 1)`,
        [],
        /row-level security/,
      );
      await fails(q, `insert into storage.objects (bucket_id, name) values ('recap-files', 'recap/d.pdf')`, [], /row-level security/);
    });
    await as(anon, async (q) => {
      await expect(q(`select id from recap_files`)).rejects.toThrow(/permission denied/);
    });
    await as(anon, async (q) => {
      await expect(q(`select meeting_id from meeting_recap_options`)).rejects.toThrow(/permission denied/);
    });
  });
});
