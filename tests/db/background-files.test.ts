import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261209000002_background_files.sql (owner, 2026-12-09): screenshots, documents and links attached to a
// guest's Background Check, kept in the private "background-files" bucket. Admins only.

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

const guestId = '00000000-0000-4000-8000-0000000000d1';
const path = `${guestId}/00000000-0000-4000-8000-0000000000d2.png`;
const setup = [`insert into guest_requests (id, first_name, last_name, email) values ('${guestId}', 'Fiona', 'Files', 'fiona.files@example.com')`];

describe('Background Check files', () => {
  it('admins add files and links to an item or the whole check; each is a file or a link, never both', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await q(
        `insert into guest_background_files (guest_id, item, title, storage_path, content_type, size_bytes, created_by)
         values ($1, 'yelp', 'yelp.png', $2, 'image/png', 1200, $3)`,
        [guestId, path, ids.admin],
      );
      await q(
        `insert into guest_background_files (guest_id, item, title, url, created_by) values ($1, null, 'Google Drive file', 'https://drive.google.com/x', $2)`,
        [guestId, ids.admin],
      );
      expect(await q(`select item, title from guest_background_files order by created_at, title`)).toEqual(
        expect.arrayContaining([
          { item: 'yelp', title: 'yelp.png' },
          { item: null, title: 'Google Drive file' },
        ]),
      );
      await fails(q, `insert into guest_background_files (guest_id, title) values ($1, 'nothing')`, [guestId], /check constraint/);
      await fails(
        q,
        `insert into guest_background_files (guest_id, title, storage_path, url) values ($1, 'both', 'a/b.png', 'https://x.example')`,
        [guestId],
        /check constraint/,
      );
      await fails(q, `insert into guest_background_files (guest_id, title, url) values ($1, 'plain', 'http://x.example')`, [guestId], /check constraint/);
      await fails(
        q,
        `insert into guest_background_files (guest_id, item, title, url) values ($1, 'Not An Item!', 'x', 'https://x.example')`,
        [guestId],
        /check constraint/,
      );
      await fails(
        q,
        `insert into guest_background_files (guest_id, title, storage_path, size_bytes) values ($1, 'big', 'a/c.png', 30000000)`,
        [guestId],
        /check constraint/,
      );
    });
  });

  it('members and visitors cannot see or add them', async () => {
    const withFile = [
      ...setup,
      `insert into guest_background_files (guest_id, item, title, url) values ('${guestId}', 'bbb', 'BBB page', 'https://www.bbb.org/x')`,
    ];
    await asAfter(withFile, ids.member, async (q) => {
      expect(await q(`select title from guest_background_files`)).toEqual([]);
      await fails(q, `insert into guest_background_files (guest_id, title, url) values ($1, 'x', 'https://x.example')`, [guestId], /row-level security/);
    });
    await as(anon, async (q) => {
      await expect(q(`select title from guest_background_files`)).rejects.toThrow(/permission denied/);
    });
  });

  it('go when the guest is deleted', async () => {
    await asAfter(
      [
        ...setup,
        `insert into guest_background_files (guest_id, title, url) values ('${guestId}', 'x', 'https://x.example')`,
        `delete from guest_requests where id = '${guestId}'`,
      ],
      ids.admin,
      async (q) => {
        expect(await q(`select count(*)::int as n from guest_background_files`)).toEqual([{ n: 0 }]);
      },
    );
  });

  it('the bucket is private, 20 MB, and only admins can read, upload or delete in it', async () => {
    await withClient(async (c) => {
      const { rows } = await c.query(`select public, file_size_limit from storage.buckets where id = 'background-files'`);
      expect(rows).toEqual([{ public: false, file_size_limit: '20971520' }]);
      const { rows: policies } = await c.query(
        `select policyname, cmd, qual, with_check from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'background_files_%' order by policyname`,
      );
      expect(policies.map((p) => [p.policyname, p.cmd])).toEqual([
        ['background_files_storage_delete', 'DELETE'],
        ['background_files_storage_insert', 'INSERT'],
        ['background_files_storage_read', 'SELECT'],
      ]);
      for (const p of policies) expect(`${p.qual ?? ''} ${p.with_check ?? ''}`).toMatch(/background-files.*is_admin\(\)/s);
    });
  });
});
