import { describe, expect, it } from 'vitest';
import { isRsvpValue, rsvpColumns, rsvpLabels, rsvpValue } from './rsvp';

describe('RSVP choices (owner, 2026-12-11)', () => {
  it('has the four choices, in order', () => {
    expect(Object.values(rsvpLabels)).toEqual(['Can attend', 'Can’t attend', 'Sending a team member', 'Sending an outside substitute']);
  });

  it('stores and reads each choice', () => {
    for (const v of ['yes', 'no', 'team_member', 'substitute'] as const) expect(rsvpValue(rsvpColumns(v))).toBe(v);
    expect(rsvpColumns('team_member')).toEqual({ attending: false, sending: 'team_member' });
    expect(rsvpColumns('yes')).toEqual({ attending: true, sending: null });
    // Rows from before 2026-12-11 have no `sending`.
    expect(rsvpValue({ attending: false })).toBe('no');
    expect(isRsvpValue('maybe')).toBe(false);
  });
});
