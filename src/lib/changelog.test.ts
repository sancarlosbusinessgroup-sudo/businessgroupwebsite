import { describe, expect, it } from 'vitest';
import { changeKindLabels, changelog, formatChangelogDay, formatChangelogMonth, groupChangelog } from './changelog';

describe('changelog (owner, 2026-12-08)', () => {
  it('every entry has a real date, a known kind and a title', () => {
    for (const e of changelog) {
      expect(e.date, e.title).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(new Date(`${e.date}T12:00:00Z`).getTime()), e.title).toBe(false);
      expect(Object.keys(changeKindLabels), e.title).toContain(e.kind);
      expect(e.title.trim().length, e.date).toBeGreaterThan(0);
    }
  });

  it('is newest first, so new entries go at the top', () => {
    const dates = changelog.map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('starts with the website build and lists the changelog page itself', () => {
    expect(changelog.at(-1)?.date).toBe('2026-10-15');
    expect(changelog.some((e) => e.title === 'Changelog page for Super Admins')).toBe(true);
  });

  it('groups by month, then by day, keeping the order', () => {
    const groups = groupChangelog([
      { date: '2026-12-07', kind: 'new', title: 'B' },
      { date: '2026-12-07', kind: 'fixed', title: 'C' },
      { date: '2026-12-02', kind: 'changed', title: 'D' },
      { date: '2026-11-26', kind: 'data', title: 'E' },
    ]);
    expect(groups.map((g) => g.key)).toEqual(['2026-12', '2026-11']);
    expect(groups[0]!.days.map((d) => [d.date, d.entries.map((e) => e.title)])).toEqual([
      ['2026-12-07', ['B', 'C']],
      ['2026-12-02', ['D']],
    ]);
  });

  it('formats months and days without shifting the date', () => {
    expect(formatChangelogMonth('2026-12')).toBe('December 2026');
    expect(formatChangelogDay('2026-12-07')).toBe('Monday, Dec 7, 2026');
    expect(formatChangelogDay('2026-10-15')).toBe('Thursday, Oct 15, 2026');
  });
});
