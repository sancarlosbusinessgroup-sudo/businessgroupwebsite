import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261208000003_guest_vetting.sql (owner, 2026-12-08): Background Check items, the Final Vote by the
// Management list, archive, interview comments, the guest-updates flag and the Late correction.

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
const setup = [`insert into guest_requests (id, first_name, last_name, email) values ('${guestId}', 'Vera', 'Vetting', 'vera.vetting@example.com')`];

describe('Background Check items', () => {
  it('admins tick them; members and visitors cannot see them', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await q(`insert into guest_background_checks (guest_id, item, checked_by, note) values ($1, 'linkedin', $2, 'Matches')`, [guestId, ids.admin]);
      expect(await q(`select item, note from guest_background_checks`)).toEqual([{ item: 'linkedin', note: 'Matches' }]);
      await fails(q, `insert into guest_background_checks (guest_id, item) values ($1, 'linkedin')`, [guestId], /duplicate key/);
      await fails(q, `insert into guest_background_checks (guest_id, item) values ($1, 'Not An Item!')`, [guestId], /check constraint/);
      await q(`update guest_requests set background_decision = 'approve', background_decided_by = $2, background_decided_at = now() where id = $1`, [
        guestId,
        ids.admin,
      ]);
      await fails(q, `update guest_requests set background_decision = 'maybe' where id = $1`, [guestId], /check constraint/);
    });
    await asAfter([...setup, `insert into guest_background_checks (guest_id, item) values ('${guestId}', 'bbb')`], ids.member, async (q) => {
      expect(await q(`select item from guest_background_checks`)).toEqual([]);
      await fails(q, `insert into guest_background_checks (guest_id, item) values ($1, 'yelp')`, [guestId], /row-level security/);
    });
    await as(anon, async (q) => {
      await expect(q(`select item from guest_background_checks`)).rejects.toThrow(/permission denied/);
    });
  });
});

describe('Final Vote', () => {
  it('only people on the Management list with an admin login vote, and only for themselves', async () => {
    // ids.admin (Avery) is on the Management list in the seed data; ids.member (Marcus) is on it but not an admin.
    await asAfter(setup, ids.admin, async (q) => {
      expect(await q(`select public.is_final_voter() as v`)).toEqual([{ v: true }]);
      await q(`insert into guest_final_votes (guest_id, voter_id, vote) values ($1, $2, 'approve')`, [guestId, ids.admin]);
      await q(`update guest_final_votes set vote = 'disapprove' where guest_id = $1 and voter_id = $2`, [guestId, ids.admin]);
      await fails(q, `insert into guest_final_votes (guest_id, voter_id, vote) values ($1, $2, 'approve')`, [guestId, ids.member], /row-level security/);
      await fails(q, `update guest_final_votes set vote = 'maybe' where guest_id = $1`, [guestId], /check constraint/);
      expect(await q(`select vote from guest_final_votes`)).toEqual([{ vote: 'disapprove' }]);
    });
    await asAfter(setup, ids.member, async (q) => {
      expect(await q(`select public.is_final_voter() as v`)).toEqual([{ v: false }]);
      await fails(q, `insert into guest_final_votes (guest_id, voter_id, vote) values ($1, $2, 'approve')`, [guestId, ids.member], /row-level security/);
    });
    // An admin who is not on the Management list (like the Super Admins) cannot vote.
    await asAfter([...setup, `delete from leadership where profile_id = '${ids.admin}'`], ids.admin, async (q) => {
      await fails(q, `insert into guest_final_votes (guest_id, voter_id, vote) values ($1, $2, 'approve')`, [guestId, ids.admin], /row-level security/);
    });
    await as(anon, async (q) => {
      await expect(q(`select vote from guest_final_votes`)).rejects.toThrow(/permission denied/);
    });
  });

  it('any admin can clear the votes (Undo of a decision); removing a guest removes them', async () => {
    const withVote = [...setup, `insert into guest_final_votes (guest_id, voter_id, vote) values ('${guestId}', '${ids.member}', 'approve')`];
    await asAfter(withVote, ids.admin, async (q) => {
      await q(`delete from guest_final_votes where guest_id = $1`, [guestId]);
      expect(await q(`select vote from guest_final_votes where guest_id = $1`, [guestId])).toEqual([]);
    });
    await asAfter(withVote, ids.admin, async (q) => {
      await q(`reset role`);
      await q(`delete from guest_requests where id = $1`, [guestId]);
      expect(await q(`select vote from guest_final_votes where guest_id = $1`, [guestId])).toEqual([]);
    });
  });
});

describe('archive, interview comments, guest updates, Late correction', () => {
  it('stores them, with the allowed values only', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await q(`update guest_requests set archived_at = now(), archived_by = $2 where id = $1`, [guestId, ids.admin]);
      await q(`insert into guest_interviews (guest_id, seat, interviewer_id, comment) values ($1, 1, $2, 'Good fit')`, [guestId, ids.admin]);
      await q(`update leadership set guest_updates = true where profile_id = $1`, [ids.member]);
      expect(await q(`select count(*)::int as n from leadership where guest_updates`)).toEqual([{ n: 1 }]);
      await fails(q, `update attendance set late_override = 'maybe'`, [], /check constraint/);
    });
  });
});
