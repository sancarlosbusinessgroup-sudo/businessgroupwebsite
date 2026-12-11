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
  // Owner, 2026-12-11 (migration 20261211000001): only the people set to vote on the Management list vote (all must
  // approve), each in their own seat; a sub votes in the seat of a voter who is away. Was: everyone on the list.
  const voter = `update leadership set guest_vote = 'voter' where profile_id = '${ids.admin}'`;
  // Marcus (ids.member) made an admin and a sub for these tests.
  const sub = [
    `update profiles set role = 'admin' where id = '${ids.member}'`,
    `update leadership set guest_vote = 'sub' where profile_id = '${ids.member}'`,
  ];

  it('a voter votes in their own seat only; an admin who is not set to vote cannot vote', async () => {
    await asAfter([...setup, voter], ids.admin, async (q) => {
      expect(await q(`select public.is_final_voter() as v`)).toEqual([{ v: true }]);
      await q(`insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ($1, $2, $2, 'approve')`, [guestId, ids.admin]);
      await q(`update guest_final_votes set vote = 'disapprove' where guest_id = $1 and voter_id = $2`, [guestId, ids.admin]);
      await fails(q, `update guest_final_votes set vote = 'maybe' where guest_id = $1`, [guestId], /check constraint/);
      await fails(
        q,
        `insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ($1, $2, $2, 'approve')`,
        [guestId, ids.member],
        /row-level security/,
      );
      expect(await q(`select vote from guest_final_votes`)).toEqual([{ vote: 'disapprove' }]);
    });
    // A voter cannot fill someone else's seat.
    await asAfter([...setup, voter, `update leadership set guest_vote = 'voter' where profile_id = '${ids.member}'`], ids.admin, async (q) => {
      await fails(
        q,
        `insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ($1, $2, $3, 'approve')`,
        [guestId, ids.admin, ids.member],
        /row-level security/,
      );
    });
    // On the Management list, an admin, but not set to vote.
    await asAfter(setup, ids.admin, async (q) => {
      expect(await q(`select public.is_final_voter() as v`)).toEqual([{ v: false }]);
      await fails(
        q,
        `insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ($1, $2, $2, 'approve')`,
        [guestId, ids.admin],
        /row-level security/,
      );
    });
    await asAfter([...setup, `update leadership set guest_vote = 'voter' where profile_id = '${ids.member}'`], ids.member, async (q) => {
      // Set to vote but not an admin.
      expect(await q(`select public.is_final_voter() as v`)).toEqual([{ v: false }]);
    });
    await as(anon, async (q) => {
      await expect(q(`select vote from guest_final_votes`)).rejects.toThrow(/permission denied/);
    });
  });

  it('a sub votes in the seat of a voter, never their own; one vote per seat', async () => {
    await asAfter([...setup, voter, ...sub], ids.member, async (q) => {
      expect(await q(`select public.is_final_voter() as v`)).toEqual([{ v: true }]);
      await fails(
        q,
        `insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ($1, $2, $2, 'approve')`,
        [guestId, ids.member],
        /row-level security/,
      );
      await q(`insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ($1, $2, $3, 'approve')`, [guestId, ids.member, ids.admin]);
      expect(await q(`select voter_id, seat_id, vote from guest_final_votes`)).toEqual([{ voter_id: ids.member, seat_id: ids.admin, vote: 'approve' }]);
    });
    // The voter's seat is taken by the sub: the voter's own vote is refused.
    await asAfter(
      [...setup, voter, ...sub, `insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ('${guestId}', '${ids.member}', '${ids.admin}', 'approve')`],
      ids.admin,
      async (q) => {
        await fails(
          q,
          `insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ($1, $2, $2, 'disapprove')`,
          [guestId, ids.admin],
          /duplicate key/,
        );
      },
    );
  });

  it('any admin can clear the votes (Undo of a decision); removing a guest removes them', async () => {
    const withVote = [...setup, `insert into guest_final_votes (guest_id, voter_id, seat_id, vote) values ('${guestId}', '${ids.member}', '${ids.member}', 'approve')`];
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
