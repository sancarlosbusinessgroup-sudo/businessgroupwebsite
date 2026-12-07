import { describe, expect, it } from 'vitest';
import { filingNotices, type FilingKind } from './filing-notices';

// Pop-up after filing (owner, 2026-11-26). The "counted" flags must match the database's counting rules
// (leaderboard_window / group_totals_window). Since 2026-12-03 nothing waits for another member.
describe('filing notices', () => {
  const kinds = Object.keys(filingNotices) as FilingKind[];
  it('covers referrals, one-to-ones (both cases), closed business (both ways) and visitors', () => {
    expect(kinds.sort()).toEqual([
      'closed_business_filed',
      'closed_business_marked',
      'one_on_one_already_reported',
      'one_on_one_counted',
      'referral',
      'visitor',
    ]);
  });
  it('nothing waits for confirmation (owner, 2026-12-03)', () => {
    expect(kinds.filter((k) => !filingNotices[k].counted)).toEqual([]);
    expect(filingNotices.one_on_one_counted.next).toMatch(/doesn’t need to do anything/);
    expect(filingNotices.referral.next).not.toMatch(/email/);
  });
  it('every notice says plainly where it counts', () => {
    for (const k of kinds) {
      const n = filingNotices[k];
      expect(n.title.length).toBeGreaterThan(5);
      expect(n.body).toMatch(/stats|totals/);
      if (n.counted) expect(n.title).toMatch(/confirmed/);
    }
  });
});

describe('the pop-up does not repeat the page’s own saved messages word for word', () => {
  it('no title or text contains them', () => {
    const pageMessages = [
      'referral slip sent',
      'closed business filed',
      'one-to-one reported',
      'is logged as your visitor',
      'had already reported this one-to-one',
    ];
    for (const n of Object.values(filingNotices)) for (const m of pageMessages) expect(`${n.title} ${n.body} ${n.next ?? ''}`.toLowerCase()).not.toContain(m);
  });
});
