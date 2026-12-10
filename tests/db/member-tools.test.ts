import { describe, expect, it } from 'vitest';
import { as, anon, ids, user, withClient, type Query } from './helpers';

// Migration 20261210000001_member_tools.sql (owner, 2026-12-10): the members-only Tools tab.
// Saved tool choices, debts and AI usage are private to their owner (admins can't read them). Public pages are readable
// while on, never switched off by an admin, and only while the owner is an approved, current member. A page always uses
// its owner's profile address. Admins can switch a page off but not change it. Members leaving the group (past members,
// always 'inactive') take their pages down with them.

const MEMBER_SLUG = 'northstar-wealth-partners';
const OTHER_SLUG = 'golden-years-placement';
const REVIEW_URL = 'https://g.page/r/CbAbc123xyz/review';

async function fails(q: Query, sql: string, params: unknown[], pattern: RegExp) {
  await q('savepoint expect_fail');
  await expect(q(sql, params)).rejects.toThrow(pattern);
  await q('rollback to savepoint expect_fail');
}

/** Runs setup as the database owner, then `fn` as `who`, then rolls everything back. */
async function asAfter(setup: string[], who: { kind: 'anon' } | { kind: 'user'; id: string }, fn: (q: Query) => Promise<void>) {
  await withClient(async (c) => {
    await c.query('begin');
    try {
      for (const sql of setup) await c.query(sql);
      if (who.kind === 'anon') {
        await c.query('set local role anon');
        await c.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`);
      } else {
        await c.query('set local role authenticated');
        await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who.id, role: 'authenticated' })]);
      }
      await fn(async (sql, p = []) => (await c.query(sql, p)).rows);
    } finally {
      await c.query('rollback');
    }
  });
}

const pageOf = (id: string, slug: string, kind = 'links', extra = '') =>
  `insert into member_pages (profile_id, kind, slug, business_name, google_review_url ${extra ? ', active' : ''}) values ('${id}', '${kind}', '${slug}', 'Biz', ${
    kind === 'review' ? `'${REVIEW_URL}'` : 'null'
  }${extra ? `, ${extra}` : ''})`;

describe('member tools', () => {
  it('a member makes their own link page at their own profile address, and edits it', async () => {
    await as(user(ids.member), async (q) => {
      await q(`insert into member_pages (profile_id, kind, slug, business_name, buttons) values ($1, 'links', $2, 'Northstar', '[{"id":"b1"}]')`, [
        ids.member,
        MEMBER_SLUG,
      ]);
      await q(`update member_pages set headline = 'Hello', visits = 999, admin_off = true, slug = 'stolen' where profile_id = $1`, [ids.member]);
      expect(await q(`select headline, visits, admin_off, slug from member_pages where profile_id = $1`, [ids.member])).toEqual([
        { headline: 'Hello', visits: 0, admin_off: false, slug: MEMBER_SLUG },
      ]);
      // Not someone else's address, not for someone else, not with preset counts, only one link page each.
      await fails(
        q,
        `insert into member_pages (profile_id, kind, slug, business_name) values ($1, 'review', $2, 'X')`,
        [ids.member, OTHER_SLUG],
        /row-level security|check constraint/,
      );
      await fails(
        q,
        `insert into member_pages (profile_id, kind, slug, business_name) values ($1, 'links', $2, 'X')`,
        [ids.member3, OTHER_SLUG],
        /row-level security/,
      );
      await fails(
        q,
        `insert into member_pages (profile_id, kind, slug, business_name, visits) values ($1, 'review', $2, 'X', 5)`,
        [ids.member, MEMBER_SLUG],
        /row-level security|check constraint/,
      );
      await fails(
        q,
        `insert into member_pages (profile_id, kind, slug, business_name) values ($1, 'links', $2, 'X')`,
        [ids.member, MEMBER_SLUG],
        /duplicate key/,
      );
    });
  });

  it('accepts only Google review links on a review page', async () => {
    await as(user(ids.member), async (q) => {
      for (const bad of ['https://evil.example/review', 'http://g.page/r/abc/review', 'javascript:alert(1)'])
        await fails(
          q,
          `insert into member_pages (profile_id, kind, slug, business_name, google_review_url) values ($1, 'review', $2, 'X', $3)`,
          [ids.member, MEMBER_SLUG, bad],
          /check constraint/,
        );
      await fails(
        q,
        `insert into member_pages (profile_id, kind, slug, business_name) values ($1, 'review', $2, 'X')`,
        [ids.member, MEMBER_SLUG],
        /check constraint/,
      );
      await q(`insert into member_pages (profile_id, kind, slug, business_name, google_review_url) values ($1, 'review', $2, 'X', $3)`, [
        ids.member,
        MEMBER_SLUG,
        REVIEW_URL,
      ]);
    });
  });

  it('visitors see pages that are on, never ones switched off, switched off by an admin, or of a past member', async () => {
    const setup = [pageOf(ids.member, MEMBER_SLUG), pageOf(ids.member3, OTHER_SLUG, 'review')];
    await asAfter(setup, anon, async (q) => {
      expect((await q(`select slug from member_pages order by slug`)).map((r) => r.slug)).toEqual([OTHER_SLUG, MEMBER_SLUG]);
      await fails(q, `update member_pages set headline = 'x'`, [], /permission denied/);
      await fails(q, `insert into member_pages (profile_id, kind, slug, business_name) values ($1, 'links', 'x', 'X')`, [ids.member], /permission denied/);
    });
    await asAfter([...setup, `update member_pages set active = false where profile_id = '${ids.member}'`], anon, async (q) => {
      expect(await q(`select slug from member_pages`)).toEqual([{ slug: OTHER_SLUG }]);
    });
    await asAfter([...setup, `update profiles set status = 'inactive', is_past_member = true where id = '${ids.member3}'`], anon, async (q) => {
      expect(await q(`select slug from member_pages`)).toEqual([{ slug: MEMBER_SLUG }]);
    });
  });

  it('admins switch a page off (members cannot switch it back) but cannot change what it says', async () => {
    const setup = [pageOf(ids.member, MEMBER_SLUG)];
    await asAfter(setup, user(ids.admin), async (q) => {
      const [p] = await q(`select id from member_pages where profile_id = $1`, [ids.member]);
      await q(`update member_pages set headline = 'admin edit' where id = $1`, [p!.id]);
      expect(await q(`select headline from member_pages where id = $1`, [p!.id])).toEqual([{ headline: null }]);
      await q(`select admin_set_member_page_off($1, true)`, [p!.id]);
      expect(await q(`select admin_off from member_pages where id = $1`, [p!.id])).toEqual([{ admin_off: true }]);
    });
    await asAfter(setup, user(ids.member), async (q) => {
      const [p] = await q(`select id from member_pages where profile_id = $1`, [ids.member]);
      await fails(q, `select admin_set_member_page_off($1, true)`, [p!.id], /not allowed/);
    });
    await asAfter([...setup, `update member_pages set admin_off = true`], user(ids.member), async (q) => {
      await q(`update member_pages set admin_off = false, active = true where profile_id = $1`, [ids.member]);
      expect(await q(`select admin_off from member_pages where profile_id = $1`, [ids.member])).toEqual([{ admin_off: true }]);
    });
  });

  it('counts visits and taps (numbers only) for pages that are on', async () => {
    const setup = [
      `insert into member_pages (profile_id, kind, slug, business_name, buttons) values ('${ids.member}', 'links', '${MEMBER_SLUG}', 'B', '[{"id":"b1"}]')`,
    ];
    await asAfter(setup, anon, async (q) => {
      await q(`select record_member_page_hit('links', $1)`, [MEMBER_SLUG]);
      await q(`select record_member_page_hit('links', $1, 'b1')`, [MEMBER_SLUG]);
      await q(`select record_member_page_hit('links', $1, 'b1')`, [MEMBER_SLUG]);
      await q(`select record_member_page_hit('links', $1, 'not-a-button')`, [MEMBER_SLUG]);
      await q(`select record_member_page_hit('links', $1, 'Bad Id!')`, [MEMBER_SLUG]);
      expect(await q(`select visits, taps from member_pages`)).toEqual([{ visits: 1, taps: { b1: 2 } }]);
    });
  });

  it('keeps saved settings and debts private: not even admins can read them', async () => {
    const setup = [
      `insert into member_tool_settings (profile_id, tool, settings) values ('${ids.member}', 'signature', '{"color":"#008080"}')`,
      `insert into member_debts (profile_id, client_name, description, amount_cents, due_date) values ('${ids.member}', 'Sam', 'Repair', 45000, '2026-12-01')`,
      `insert into member_debt_steps (debt_id, step) select id, 'friendly' from member_debts`,
    ];
    for (const who of [user(ids.admin), user(ids.member3), anon]) {
      await asAfter(setup, who, async (q) => {
        if (who.kind === 'anon') {
          await fails(q, `select * from member_debts`, [], /permission denied/);
          return;
        }
        expect(await q(`select * from member_tool_settings`)).toEqual([]);
        expect(await q(`select * from member_debts`)).toEqual([]);
        expect(await q(`select * from member_debt_steps`)).toEqual([]);
        await fails(q, `insert into member_debt_steps (debt_id, step) select gen_random_uuid(), 'note'`, [], /row-level security/);
      });
    }
    await asAfter(setup, user(ids.member), async (q) => {
      expect(await q(`select settings from member_tool_settings`)).toEqual([{ settings: { color: '#008080' } }]);
      expect(await q(`select client_name, status from member_debts`)).toEqual([{ client_name: 'Sam', status: 'open' }]);
      expect(await q(`select step from member_debt_steps`)).toEqual([{ step: 'friendly' }]);
      await fails(q, `update member_debts set paid_cents = 50000`, [], /check constraint/);
      await q(`delete from member_debts`);
      expect(await q(`select count(*)::int as n from member_debt_steps`)).toEqual([{ n: 0 }]);
    });
  });

  it('caps AI use: 10 drafts a day per member; 5 per visitor and 40 per review page', async () => {
    await as(user(ids.member), async (q) => {
      const left: number[] = [];
      for (let i = 0; i < 11; i++) left.push((await q(`select use_member_ai(10) as n`))[0]!.n as number);
      expect(left).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, -1]);
      // Asking for a higher cap doesn't raise it.
      expect((await q(`select use_member_ai(50) as n`))[0]!.n).toBe(-1);
      await fails(q, `select * from ai_usage`, [], /permission denied/);
    });
    await asAfter([pageOf(ids.member, MEMBER_SLUG, 'review')], anon, async (q) => {
      const a = 'a'.repeat(40);
      const got: boolean[] = [];
      for (let i = 0; i < 6; i++) got.push((await q(`select use_review_ai($1, $2) as ok`, [MEMBER_SLUG, a]))[0]!.ok as boolean);
      expect(got).toEqual([true, true, true, true, true, false]);
      expect((await q(`select use_review_ai($1, $2) as ok`, [MEMBER_SLUG, 'b'.repeat(40)]))[0]!.ok).toBe(true);
      expect((await q(`select use_review_ai($1, $2) as ok`, ['no-such-page', a]))[0]!.ok).toBe(false);
      expect((await q(`select use_review_ai($1, $2) as ok`, [MEMBER_SLUG, 'not hex']))[0]!.ok).toBe(false);
      // Visitors cannot call the members' AI counter at all (20261210000002).
      await fails(q, `select use_member_ai(10)`, [], /permission denied/);
      await fails(q, `select owns_debt(gen_random_uuid())`, [], /permission denied/);
      await fails(q, `select admin_set_member_page_off(gen_random_uuid(), true)`, [], /permission denied/);
    });
  });
});
