// RSVP choices (owner, 2026-10-21; "sending someone" added 2026-12-11 on David Flaig's suggestion): a member can
// attend, can't attend, or can't attend and sends a team member (someone from their own business) or an outside
// substitute in their place. Sending someone is counted, so Management can see how often a member does it.

export type RsvpValue = 'yes' | 'no' | 'team_member' | 'substitute';

export const RSVP_VALUES = ['yes', 'no', 'team_member', 'substitute'] as const;

export const rsvpLabels: Record<RsvpValue, string> = {
  yes: 'Can attend',
  no: 'Can’t attend',
  team_member: 'Sending a team member',
  substitute: 'Sending an outside substitute',
};

/** The admin list's short labels. */
export const rsvpShort: Record<RsvpValue, string> = {
  yes: 'Coming',
  no: 'Not coming',
  team_member: 'Sending a team member',
  substitute: 'Sending a substitute',
};

export const isRsvpValue = (x: unknown): x is RsvpValue => (RSVP_VALUES as readonly unknown[]).includes(x);

/** The stored row's choice. */
export function rsvpValue(r: { attending: boolean; sending?: string | null }): RsvpValue {
  if (r.attending) return 'yes';
  return r.sending === 'team_member' || r.sending === 'substitute' ? r.sending : 'no';
}

/** The columns to store for a choice. */
export function rsvpColumns(v: RsvpValue): { attending: boolean; sending: 'team_member' | 'substitute' | null } {
  return { attending: v === 'yes', sending: v === 'team_member' || v === 'substitute' ? v : null };
}
