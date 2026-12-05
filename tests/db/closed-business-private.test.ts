import { describe, expect, it } from 'vitest';
import { as, ids, user, withClient } from './helpers';

// Owner, 2026-12-05: closed business counts (BARP Champion, leaderboard), but its dollar value is seen only by the giver,
// the receiver and the Super Admins; everyone else sees the group's total.
describe('closed business dollars stay private (2026-12-05)', () => {
  it('the members’ leaderboard ranks closed business by count, with no dollars', async () => {
    await as(user(ids.member), async (q) => {
      const rows = await q(`select * from leaderboard(null, null, 20)`);
      expect(rows.some((r) => r.metric === 'closed_deals')).toBe(true);
      expect(Object.keys(rows[0] ?? {}).sort()).toEqual(['first_name', 'last_name', 'metric', 'profile_id', 'rank', 'value']);
    });
  });

  it('champion points saved in the public tables keep the count but never the dollars', async () => {
    await withClient(async (c) => {
      await c.query('begin');
      try {
        const { rows } = await c.query(
          `insert into champion_awards (month, profile_id, points)
           values ('2099-01-01', $1, '{"points": 20, "closed": 2, "closedAmount": 50000, "referrals": 1}') returning points`,
          [ids.member],
        );
        expect(rows[0].points).toEqual({ points: 20, closed: 2, referrals: 1 });
        const upd = await c.query(`update champion_awards set points = '{"points": 9, "closedAmount": 1}' where month = '2099-01-01' returning points`);
        expect(upd.rows[0].points).toEqual({ points: 9 });
      } finally {
        await c.query('rollback');
      }
    });
  });
});
