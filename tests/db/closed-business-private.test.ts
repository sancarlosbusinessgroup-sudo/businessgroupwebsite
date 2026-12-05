import { describe, expect, it } from 'vitest';
import { as, ids, user, withClient } from './helpers';

// Owner, 2026-12-05: closed business is seen only by the giver, the receiver and the Super Admins.
describe('closed business stays private (2026-12-05)', () => {
  it('the members’ leaderboard has no closed business ranking', async () => {
    await as(user(ids.member), async (q) => {
      const rows = await q(`select * from leaderboard(null, null, 20)`);
      expect(rows.some((r) => r.metric === 'closed_deals')).toBe(false);
    });
  });

  it('champion points saved in the public tables never keep closed business', async () => {
    await withClient(async (c) => {
      await c.query('begin');
      try {
        const { rows } = await c.query(
          `insert into champion_awards (month, profile_id, points) values ('2099-01-01', $1, '{"points": 20, "closed": 2, "closedAmount": 50000, "referrals": 1}')
         returning points`,
          [ids.member],
        );
        expect(rows[0].points).toEqual({ points: 20, referrals: 1 });
        const upd = await c.query(`update champion_awards set points = '{"points": 9, "closedAmount": 1}' where month = '2099-01-01' returning points`);
        expect(upd.rows[0].points).toEqual({ points: 9 });
      } finally {
        await c.query('rollback');
      }
    });
  });
});
