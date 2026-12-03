import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { ids, withClient } from './helpers';

// Migration 20261204000003_past_members.sql: past members get a profile so business they gave can be recorded,
// but they stay out of the directory and member lists (owner, 2026-12-04).

const past = '00000000-0000-4000-8000-0000000000f1';

async function actAs(c: pg.Client, id: string | null) {
  if (id === null) {
    await c.query(`set local role anon`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: 'anon' })]);
    return;
  }
  await c.query(`set local role authenticated`);
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: id, role: 'authenticated' })]);
}
async function tx<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  return withClient(async (c) => {
    await c.query('begin');
    try {
      return await fn(c);
    } finally {
      await c.query('rollback');
    }
  });
}

/** A past member the way Claude adds one: an auth user with no password, then the profile marked past + inactive. */
async function addPastMember(c: pg.Client) {
  await c.query(
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
       created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
       phone_change, phone_change_token, reauthentication_token)
     values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', 'pat.past@past-member.invalid', null, now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{"first_name":"Pat","last_name":"Past"}'::jsonb, now(), now(), '', '', '', '', '', '', '', '')`,
    [past],
  );
  await c.query(`update profiles set status = 'inactive', is_past_member = true, show_in_directory = false where id = $1`, [past]);
  await c.query(
    `insert into referrals (from_id, to_id, contact_name, status, amount, closed_at, created_at) values ($1, $2, '1 Test Rd', 'closed_deal', 1000, '2026-04-10', '2026-04-10')`,
    [past, ids.member],
  );
}

describe('past members', () => {
  it('a past member must be inactive', async () => {
    await tx(async (c) => {
      await addPastMember(c);
      await c.query('savepoint s');
      await expect(c.query(`update profiles set status = 'approved' where id = $1`, [past])).rejects.toThrow(/profiles_past_member_inactive/);
      await c.query('rollback to savepoint s');
      await expect(c.query(`update profiles set is_past_member = true where id = $1`, [ids.member3])).rejects.toThrow(/profiles_past_member_inactive/);
    });
  });

  it('visitors never see a past member; a member sees one only across a shared slip', async () => {
    await tx(async (c) => {
      await addPastMember(c);

      await actAs(c, null);
      expect((await c.query(`select id from profiles where id = $1`, [past])).rowCount).toBe(0);
      await c.query('reset role');

      // The receiver of the slip sees the giver's name.
      await actAs(c, ids.member);
      const mine = await c.query(
        `select r.contact_name, f.first_name, f.last_name from referrals r join profiles f on f.id = r.from_id where r.to_id = $1 and r.contact_name = '1 Test Rd'`,
        [ids.member],
      );
      expect(mine.rows).toEqual([{ contact_name: '1 Test Rd', first_name: 'Pat', last_name: 'Past' }]);
      // …but a plain list of approved members (directory, pickers) still leaves them out.
      expect((await c.query(`select id from profiles where status = 'approved' and id = $1`, [past])).rowCount).toBe(0);
      await c.query('reset role');

      // Another member, with no slip shared with the past member, can't read them at all.
      await actAs(c, ids.member3);
      expect((await c.query(`select id from profiles where id = $1`, [past])).rowCount).toBe(0);
      await c.query('reset role');

      // Admins see them (Admin → Members → Past members).
      await actAs(c, ids.admin);
      expect((await c.query(`select is_past_member from profiles where id = $1`, [past])).rows).toEqual([{ is_past_member: true }]);
    });
  });

  it('members cannot mark themselves as past members; admins can mark an inactive member', async () => {
    await tx(async (c) => {
      await actAs(c, ids.member);
      await c.query('savepoint s');
      await expect(c.query(`update profiles set is_past_member = true where id = $1`, [ids.member])).rejects.toThrow(/membership fields/);
      await c.query('rollback to savepoint s');
      await c.query('reset role');

      await actAs(c, ids.admin);
      await c.query(`update profiles set status = 'inactive' where id = $1`, [ids.member3]);
      await c.query(`update profiles set is_past_member = true where id = $1`, [ids.member3]);
      await c.query('reset role');
      expect((await c.query(`select is_past_member from profiles where id = $1`, [ids.member3])).rows[0].is_past_member).toBe(true);
    });
  });
});
