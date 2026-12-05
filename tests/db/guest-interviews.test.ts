import { describe, expect, it } from 'vitest';
import { anon, as, ids, withClient } from './helpers';

// Migration 20261205000003_guest_interviews.sql (owner, 2026-12-05): three interviewers per guest.

type Q = (sql: string, p?: unknown[]) => Promise<Record<string, unknown>[]>;

/** Expects `sql` to fail without aborting the surrounding transaction. */
async function fails(q: Q, sql: string, params: unknown[], pattern: RegExp) {
  await q('savepoint expect_fail');
  await expect(q(sql, params)).rejects.toThrow(pattern);
  await q('rollback to savepoint expect_fail');
}

/** Runs `fn` as `who` after `setup` ran as the database owner, in one transaction that is rolled back. */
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

const guestId = '00000000-0000-4000-8000-0000000000b1';
const setup = [
  `insert into guest_requests (id, first_name, last_name, email) values ('${guestId}', 'Ivy', 'Interview', 'ivy.interview@example.com')`,
  `insert into guest_interviews (guest_id, seat, interviewer_id) values ('${guestId}', 1, '${ids.admin}')`,
];

describe('guest interviews (three interviewers per guest)', () => {
  it('admins see and manage them; members and visitors do not', async () => {
    await asAfter(setup, ids.member, async (q) => {
      expect(await q(`select seat from guest_interviews`)).toEqual([]);
      await fails(q, `insert into guest_interviews (guest_id, seat, interviewer_id) values ($1, 2, $2)`, [guestId, ids.member], /row-level security/);
    });
    await asAfter(setup, ids.admin, async (q) => {
      expect(await q(`select seat, interviewer_id from guest_interviews`)).toEqual([{ seat: 1, interviewer_id: ids.admin }]);
      await q(`insert into guest_interviews (guest_id, seat, interviewer_id) values ($1, 2, $2)`, [guestId, ids.member]);
      await q(
        `update guest_interviews set done_at = now(), done_by = $2, decision = 'approve', decided_at = now(), decided_by = $2 where guest_id = $1 and seat = 1`,
        [guestId, ids.admin],
      );
      const [row] = await q(`select decision, done_at is not null as done from guest_interviews where guest_id = $1 and seat = 1`, [guestId]);
      expect(row).toEqual({ decision: 'approve', done: true });
    });
    await as(anon, async (q) => {
      await expect(q(`select seat from guest_interviews`)).rejects.toThrow(/permission denied/);
    });
  });

  it('three seats at most, and a person holds only one of a guest’s seats', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await fails(q, `insert into guest_interviews (guest_id, seat, interviewer_id) values ($1, 4, $2)`, [guestId, ids.member], /check constraint/);
      await fails(q, `insert into guest_interviews (guest_id, seat, interviewer_id) values ($1, 0, $2)`, [guestId, ids.member], /check constraint/);
      await fails(q, `insert into guest_interviews (guest_id, seat, interviewer_id) values ($1, 1, $2)`, [guestId, ids.member], /duplicate key/);
      await fails(q, `insert into guest_interviews (guest_id, seat, interviewer_id) values ($1, 2, $2)`, [guestId, ids.admin], /duplicate key/);
      // Seats with nobody chosen yet do not clash with each other.
      await q(`insert into guest_interviews (guest_id, seat) values ($1, 2), ($1, 3)`, [guestId]);
    });
  });

  it('a decision is approve or disapprove, and only for an interview that is done', async () => {
    await asAfter(setup, ids.admin, async (q) => {
      await fails(q, `update guest_interviews set decision = 'approve' where guest_id = $1 and seat = 1`, [guestId], /check constraint/);
      await q(`update guest_interviews set done_at = now() where guest_id = $1 and seat = 1`, [guestId]);
      await fails(q, `update guest_interviews set decision = 'maybe' where guest_id = $1 and seat = 1`, [guestId], /check constraint/);
      await q(`update guest_interviews set decision = 'disapprove' where guest_id = $1 and seat = 1`, [guestId]);
      await fails(q, `update guest_interviews set done_at = null where guest_id = $1 and seat = 1`, [guestId], /check constraint/);
    });
  });

  it('removing a guest removes their interviews; removing an interviewer’s account keeps the seat', async () => {
    await asAfter(
      [...setup, `insert into guest_interviews (guest_id, seat, interviewer_id) values ('${guestId}', 2, '${ids.member3}')`],
      ids.admin,
      async (q) => {
        await q(`reset role`);
        await q(`delete from auth.users where id = $1`, [ids.member3]);
        expect(await q(`select seat, interviewer_id from guest_interviews where guest_id = $1 order by seat`, [guestId])).toEqual([
          { seat: 1, interviewer_id: ids.admin },
          { seat: 2, interviewer_id: null },
        ]);
        await q(`delete from guest_requests where id = $1`, [guestId]);
        expect(await q(`select seat from guest_interviews where guest_id = $1`, [guestId])).toEqual([]);
      },
    );
  });
});
