import { describe, expect, it } from 'vitest';
import { memberNav } from '@/lib/content';
import { toolsListed } from './visibility';

// Owner, 2026-12-10: Tools is a demo for now, so the tab is left out of the members' menu until the switch is on.
describe('Tools in the members’ menu', () => {
  const hrefs = memberNav.flatMap((i) => [i.href, ...(i.children ?? []).map((c) => c.href)]);

  it('follows the switch', () => {
    expect(hrefs.includes('/tools')).toBe(toolsListed);
  });

  it('is hidden for now (change this with the switch when Tools is released to members)', () => {
    expect(toolsListed).toBe(false);
  });

  it('leaves the rest of the menu as it was', () => {
    expect(hrefs).toEqual(expect.arrayContaining(['/', '/dashboard', '/meetings', '/members', '/gallery', '/events', '/invite-guest', '/support']));
  });
});
