// Pop-up after filing activity (owner, 2026-11-26): tells the member that what they just filed already counts in the
// stats, leaderboards and meeting slides. Since 2026-12-03 nothing waits for another member: one-to-ones count when
// reported, and the receiver of a referral gets no email (the slip shows up live on their pages).

export type FilingKind = 'referral' | 'one_on_one_counted' | 'one_on_one_already_reported' | 'closed_business_filed' | 'closed_business_marked' | 'visitor';

export type FilingNotice = {
  title: string;
  /** true: already counted; false: waits for confirmation. Drives the badge. */
  counted: boolean;
  body: string;
  next?: string;
};

export const COUNTED_BADGE = 'Counted now';
export const WAITING_BADGE = 'Waiting for confirmation';

// Wording: the owner's own text (2026-11-26).
export const filingNotices: Record<FilingKind, FilingNotice> = {
  referral: {
    title: 'Your referral is confirmed!',
    counted: true,
    body: 'It is already included in the group’s stats, the leaderboards and the meeting slides.',
    next: 'The member you referred sees it on their Referrals page and will update the slip as they follow up.',
  },
  one_on_one_counted: {
    title: 'Your one-to-one is confirmed!',
    counted: true,
    body: 'It is already included in the group’s stats, the leaderboards and the meeting slides, once for each of you.',
    next: 'The other member doesn’t need to do anything. You can see it in your one-to-one history.',
  },
  one_on_one_already_reported: {
    title: 'Your one-to-one is confirmed!',
    counted: true,
    body: 'The other member had already reported it. It counts in the stats and leaderboards, once for each of you.',
  },
  closed_business_filed: {
    title: 'Your closed business is confirmed!',
    counted: true,
    body: 'It is now included in the group’s closed business totals and on the meeting slides.',
    next: 'It counts as a point toward BARP Champion and on the Closed business leaderboard. The dollar value is only seen by the two of you and the Super Admins; everyone else sees the group’s total.',
  },
  closed_business_marked: {
    title: 'Thank you! This closed business is confirmed',
    counted: true,
    body: 'It is now included in the group’s closed business totals and on the meeting slides, credited to the member who referred it.',
    next: 'It counts as a point toward BARP Champion and on the Closed business leaderboard for the member who referred it. The dollar value is only seen by the two of you and the Super Admins; everyone else sees the group’s total.',
  },
  visitor: {
    title: 'Your visitor is confirmed',
    counted: true,
    body: 'They are already included in your visitors brought, the group’s stats, the leaderboards and the meeting slides.',
  },
};
