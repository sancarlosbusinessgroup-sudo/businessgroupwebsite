// Site copy that rarely changes. Everything that members create lives in Supabase.

import { toolsListed } from './tools/visibility';

export const site = {
  name: 'Bay Area Referral Partners',
  shortName: 'Bay Area Referral Partners',
  timezone: 'America/Los_Angeles',
  founded: 2016,
  meetingCadence: 'Every other Monday',
  meetingTime: '8:15 AM',
  serviceArea:
    // Owner meeting 2026-10-30: no city list (it always missed towns); the wider area instead.
    'the San Francisco Bay Area and Northern California',
  /** The group's own profiles elsewhere (LinkedIn, Facebook, Meetup…), listed as `sameAs` in the structured data.
   *  Add each one here as it is created (search plan, 2026-12-10). */
  profiles: [] as string[],
};

/** The Interview Guidelines page (owner, 2026-12-08), linked from the interviews and the emails about them. */
export const INTERVIEW_GUIDELINES_PATH = '/interview-guidelines';

export const publicNav = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About' },
  { href: '/group-meetings', label: 'Meetings' },
  { href: '/events', label: 'Events' },
  { href: '/members', label: 'Members' },
  { href: '/visit', label: 'Visit' },
  { href: '/gallery', label: 'Gallery' },
] as const;

/** `keepWith`: menu entries with the same value stay side by side when the menu wraps to a second row. */
/** `opens`: the entry opens a pop-up instead of a page ('suggest' = Suggest a Website Change, owner 2026-12-08). */
export type NavChild = { href: string; label: string; opens?: 'suggest' };
export type NavItem = { href: string; label: string; keepWith?: string; children?: readonly NavChild[] };

export const memberNav: readonly NavItem[] = [
  // Owner 2026-10-30: Home first, same page as the logo.
  { href: '/', label: 'Home' },
  { href: '/dashboard', label: 'Dashboard' },
  // Owner, 2026-12-08: Past Meeting Slides under Meetings.
  {
    href: '/meetings',
    label: 'Meetings',
    children: [
      { href: '/meetings', label: 'Meetings' },
      { href: '/past-meeting-slides', label: 'Past Meeting Slides' },
    ],
  },
  {
    href: '/referrals',
    label: 'Report Activity',
    children: [
      { href: '/referrals', label: 'Referrals' },
      { href: '/one-on-ones', label: 'One-to-ones' },
      { href: '/closed-business', label: 'Closed Businesses' },
      // Owner meeting 2026-10-30: members log the visitors they brought.
      { href: '/visitors-brought', label: 'Visitors brought' },
      // Owner, 2026-11-25: group totals and top members for any month, quarter, year or all time, live.
      { href: '/leaderboard', label: 'Leaderboard' },
    ],
  },
  { href: '/members', label: 'Directory' },
  { href: '/gallery', label: 'Gallery' },
  // Owner, 2026-10-31: member events, beside Gallery.
  { href: '/events', label: 'Events' },
  // Owner, 2026-12-10: free member tools (signature, business card, link page, review page, PDF, AI helpers, past-due kit).
  // Same day: a demo for now, so the tab is left out of the menu while `toolsListed` is false; /tools still opens by its address.
  ...(toolsListed ? [{ href: '/tools', label: 'Tools' }] : []),
  // "My profile" sits top right with Admin and Log out (owner, 2026-10-30).
  // Owner 2026-10-30: "Invite A Guest" sits right next to Support, even when the menu wraps.
  { href: '/invite-guest', label: 'Invite A Guest', keepWith: 'help' },
  // Owner 2026-11-24: Support is a dropdown: "Video Guides" (new) and "Contact Us" (the original Support page).
  {
    href: '/support',
    label: 'Support',
    keepWith: 'help',
    children: [
      { href: '/video-guides', label: 'Video Guides' },
      // Owner 2026-11-24: the rules from the Bylaws and Procedures.
      { href: '/rules', label: 'Rules' },
      { href: '/support', label: 'Contact Us' },
      // Owner, 2026-12-08: a pop-up for ideas and problems with the website, open from any page.
      { href: '/support#suggest', label: 'Suggest a Website Change', opens: 'suggest' },
    ],
  },
] as const;

/**
 * Member's Guide video chapters on /video-guides (owner, 2026-11-24; all re-recorded 2026-12-08 for the new menus, pop-ups,
 * leaderboard, closed business and Suggest a Website Change). Recorded on a private copy of the site with made-up sample
 * members; files in public/videos/members-guide/ (H.264 MP4, 1920×1080, captions on screen and a voice reading each
 * caption, owner 2026-12-09), poster frames beside them as .webp. Each chapter clicks through the buttons and pop-ups
 * and shows the emails an action sends (from the local email stand-in, fictional addresses). `narrated`: whether the files
 * have a voice-over (the page text says so).
 */
export const memberGuideVideos = {
  narrated: true,
  full: { file: 'members-guide-full', title: "Member's Guide: the full tour", duration: '19:48' },
  chapters: [
    {
      file: '01-logging-in',
      title: 'Logging in for the first time',
      duration: '1:11',
      text: 'Log in with your temporary password, choose your own, and Forgot your password.',
    },
    { file: '02-onboarding', title: 'Finishing your onboarding', duration: '1:26', text: 'Headshot and logo, your details, and the two agreements.' },
    {
      file: '03-dashboard',
      title: 'Your Dashboard',
      duration: '1:39',
      text: 'Next meeting, the live leaderboard, your weekly ask, events and your invite link.',
    },
    {
      file: '04-meetings',
      title: 'Meetings and attendance',
      duration: '2:41',
      text: 'RSVP, join on Zoom, the meeting-day pop-up, sign up to speak, upload your slides, past slides and your attendance.',
    },
    {
      file: '05-referrals',
      title: 'Giving a referral',
      duration: '1:26',
      text: 'Send a referral slip, see the confirmation, and update the ones you received.',
    },
    {
      file: '06-one-on-ones',
      title: 'One-to-ones',
      duration: '1:33',
      text: 'Answer a request (with a message), report a one-to-one, request one, and the emails each step sends.',
    },
    {
      file: '07-closed-business',
      title: 'Closed business',
      duration: '1:14',
      text: 'File a closed business from either side, and mark a referral you received as closed.',
    },
    { file: '08-visitors-brought', title: 'Visitors you brought', duration: '0:47', text: 'Log a guest you brought to a meeting, so it counts for you.' },
    { file: '09-invite-guest', title: 'Inviting a guest', duration: '1:01', text: 'Invite someone to an upcoming meeting, and the emails it sends.' },
    { file: '10-leaderboard', title: 'Leaderboard', duration: '0:39', text: 'The group’s totals and top members for any month, quarter or year, live.' },
    { file: '11-directory', title: 'Member Directory', duration: '1:04', text: 'Search members, filter and sort, download the contacts, and open a profile.' },
    { file: '12-events', title: 'Events', duration: '0:58', text: 'See member events and post your own workshop, mixer or open house.' },
    {
      file: '13-gallery',
      title: 'Gallery',
      duration: '1:08',
      text: 'Browse photos, upload your own, tag the members in them, and approve a photo you’re tagged in.',
    },
    {
      file: '14-my-profile',
      title: 'My profile',
      duration: '1:35',
      text: 'Edit your profile, your email settings, change your email (with the code) or password, and My Presentations.',
    },
    {
      file: '15-support',
      title: 'Getting help',
      duration: '1:26',
      text: 'Video guides, the rules, contacting the support team, and suggesting a website change.',
    },
  ],
} as const;

/**
 * Admin Guide video chapters on /admin/video-guides (owner, 2026-12-05), one per admin tab in the tab order. Re-recorded
 * 2026-12-08 for the changes since (Follow Up Email, Attendance Late column and Group meeting ended, guest Background Check,
 * Interviews pop-up and Final Vote by the Management list, new-member emails, Management checkbox, Changelog), and on
 * 2026-12-09 chapters 1, 2 and 10 again (the DONE buttons; Voting, the voting invitation and Membership Approval). Chapters
 * 10 and 11 got a voice-over first (owner, 2026-12-09); then every chapter of both guides was re-recorded with a voice
 * reading each caption (offline Piper voice, owner 2026-12-09). Recorded like
 * the Member's Guide on a private copy of the site with made-up sample members; files in public/videos/admins-guide/ with
 * .webp posters. Captions on screen; `narrated` says whether the files have a voice-over. `superAdmin` chapters (Gallery,
 * Changelog) are shown only to Super Admins and left out of the full video. The chapters click through the buttons and
 * pop-ups and show each email the site sends (from the local email stand-in, fictional addresses).
 */
export const adminGuideVideos = {
  narrated: true,
  full: { file: 'admins-guide-full', title: 'Admin Guide: the full tour', duration: '36:48' },
  chapters: [
    {
      file: '01-admin-area',
      title: 'Getting to the Admin area',
      duration: '0:46',
      text: 'The Admin menu, the tabs, How This Works and the notifications bell with its DONE buttons.',
    },
    {
      file: '02-overview',
      title: 'Overview',
      duration: '1:39',
      text: 'Items that need action now, marking one DONE (and Undo), opening one, the Zoom box and a card for every tab.',
    },
    {
      file: '03-meetings',
      title: 'Meetings',
      duration: '3:08',
      text: 'Dates and Zoom links; revoking and assigning a presentation slot, with the emails the presenters get.',
    },
    {
      file: '04-meeting-slides',
      title: 'Meeting Slides',
      duration: '2:48',
      text: 'Present the next meeting, the Group meeting ended button, and customizing the slides.',
    },
    {
      file: '05-presentation-materials',
      title: 'Presentation Materials',
      duration: '1:14',
      text: 'Presenters’ files and links, uploading for a presenter, the email it sends, and storage used.',
    },
    {
      file: '06-attendance',
      title: 'Attendance',
      duration: '2:14',
      text: 'Fetch from Zoom, sort out Zoom names and visitors, Late and Left early, when the group meeting ended, by-hand changes and correction requests.',
    },
    {
      file: '07-member-recap',
      title: 'Follow Up Email',
      duration: '2:09',
      text: 'Check the after-meeting email, choose the visitors, add your message and files, send it, and see it as a member receives it.',
    },
    {
      file: '08-management-recap',
      title: 'Management Recap',
      duration: '1:09',
      text: 'The Management Team’s attendance email, its preview and switch, and the email as an admin receives it.',
    },
    {
      file: '09-email-blast',
      title: 'Email Blast',
      duration: '2:06',
      text: 'Choose who gets it, write it, send yourself a test, send it, see it in a member’s inbox, and use it again.',
    },
    {
      file: '10-guests',
      title: 'Guest Invites & Applications',
      duration: '7:11',
      text: 'Every step from invite request to Membership Approval: each button, pop-up and email the guest, Management, the committee and the members get, including the voting invitation and the vote.',
    },
    {
      file: '11-members',
      title: 'Members',
      duration: '4:15',
      text: 'Filters, adding a past member, search, editing a profile, the admin role, fixing what a member filed, photo and logo, and approving a pending member (with the welcome email).',
    },
    {
      file: '12-member-activity',
      title: 'Member Activity',
      duration: '1:19',
      text: 'Every report members filed, live as it comes in; delete duplicates and mistakes.',
    },
    {
      file: '13-member-stats',
      title: 'Member Stats',
      duration: '1:29',
      text: 'Each member’s numbers for any period or dates, closed business, sorting, and the CSV.',
    },
    { file: '14-report-cards', title: 'Report Cards', duration: '1:17', text: 'A quarterly check-in sheet per member: goals, a member’s card, and the PDFs.' },
    {
      file: '15-barp-champion',
      title: 'BARP Champion',
      duration: '1:34',
      text: 'How points add up, the rankings, choosing a champion with a reason, and removing one.',
    },
    {
      file: '16-management',
      title: 'Management',
      duration: '1:29',
      text: 'Who is listed on the About page and the slide, adding and removing people, and who gets the guest update emails.',
    },
    {
      file: '17-gallery',
      title: 'Gallery',
      duration: '1:06',
      text: 'Put photos in order, fix a caption or album, or remove a photo (Super Admins).',
      superAdmin: true,
    },
    {
      file: '18-change-history',
      title: 'Change History',
      duration: '1:02',
      text: 'Who changed what in members’ data, and every email the site sent, with Resend for any that failed.',
    },
    {
      file: '19-changelog',
      title: 'Changelog',
      duration: '0:45',
      text: 'Every change made to the website, and when: search it or show one kind (Super Admins).',
      superAdmin: true,
    },
  ],
} as const;

/**
 * Admin sections: the tabs on every admin page and the header's Admin dropdown (owner, 2026-10-30: Meeting slides
 * right after Overview).
 */
/**
 * The admin tabs, in the owner's order (2026-11-24), with the one-line description shown on the Overview's tab cards.
 * `superAdmin` tabs are only listed for, and only open to, the Super Admins (`profiles.is_owner`). "Guest Invites &
 * Applications" (owner, 2026-11-23) wasn't in the new list; it sits with the member tabs, just before Members.
 */
export const adminLinks = [
  { href: '/admin', label: 'Overview', blurb: 'What needs attention now, and where everything is.' },
  {
    href: '/admin/meetings',
    label: 'Meetings',
    blurb: 'Change dates, times and Zoom links, cancel or hide meetings, and manage the 5- and 10-minute presentation slots.',
  },
  { href: '/present/next', label: 'Meeting Slides', blurb: 'Open the next meeting’s slides, or customize them: order, timers and the presenters’ files.' },
  {
    href: '/admin/materials',
    label: 'Presentation Materials',
    blurb: 'Every file, video and website link presenters added, how much storage they use, and uploads for presenters by the support team.',
  },
  {
    href: '/admin/attendance',
    label: 'Attendance',
    blurb: 'Who came to each meeting, from Zoom or by hand, attendance correction requests and the absence limit.',
  },
  { href: '/admin/recap', label: 'Follow Up Email', blurb: 'Preview and send the after-meeting email to members and the day’s visitors.' },
  {
    href: '/admin/management-recap',
    label: 'Management Recap',
    blurb: 'Preview the attendance email the Management Team gets after each meeting, and switch it on or off.',
  },
  {
    href: '/admin/email',
    label: 'Email Blast',
    blurb: 'Write your own email in the site’s email design and send it to all members, the Management Team or members you pick.',
  },
  {
    href: '/admin/guests',
    label: 'Guest Invites & Applications',
    blurb: 'Applications, the visitor sign-in link, every guest from Zoom link to approval, onboarding and category seats.',
  },
  { href: '/admin/members', label: 'Members', blurb: 'Edit any member’s profile, phone, category, status, photo and logo, and what they filed.' },
  {
    href: '/admin/activity',
    label: 'Member Activity',
    blurb: 'Referral slips, one-to-ones, member events and directory downloads. Delete duplicates or mistakes.',
  },
  { href: '/admin/stats', label: 'Member Stats', blurb: 'Per-member counts for any period: one-to-ones, referrals, closed business and visitors.' },
  {
    href: '/admin/report-cards',
    label: 'Report Cards',
    blurb: 'A quarterly check-in sheet per member for coaching: attendance, one-to-ones, referrals and visitors against the group’s goals.',
  },
  { href: '/admin/champion', label: 'BARP Champion', blurb: 'The points ranking for each meeting’s champion. Confirm the pick or choose someone else.' },
  { href: '/admin/leadership', label: 'Management', blurb: 'Who is listed in the Management section of the About page and on the Management Team slide.' },
  { href: '/admin/gallery', label: 'Gallery', blurb: 'Reorder, recaption or remove the photos members upload.', superAdmin: true },
  // Owner, 2026-12-10: the public pages members make with Tools, with a switch to turn any page off.
  { href: '/admin/member-pages', label: 'Member Pages', blurb: 'Every link page and Google review page members made with Tools. Open one, or switch it off.' },
  { href: '/admin/history', label: 'Change History', blurb: 'Every change an admin made to someone else’s data, and the log of every email the site sent.' },
  {
    href: '/admin/video-guides',
    label: 'Admin Video Guides',
    blurb: 'Short videos showing how to use every admin tab, with captions for each step. Only admins and the Management Team see them.',
  },
  // Changelog (owner, 2026-12-08): Super Admins only, last in the menu.
  { href: '/admin/changelog', label: 'Changelog', blurb: 'Every change made to the website, newest first, with the date it was made.', superAdmin: true },
] as const satisfies readonly { href: string; label: string; blurb: string; superAdmin?: boolean }[];

export type AdminLink = (typeof adminLinks)[number];

/** The admin tabs this admin may open: Super Admins see every tab, other admins all but the Super Admin ones. */
export const adminLinksFor = (superAdmin: boolean): readonly AdminLink[] => adminLinks.filter((l) => superAdmin || !('superAdmin' in l && l.superAdmin));

/** Owner meeting 2026-10-30: the four membership steps, reworded by the group. */
export const howItWorks = [
  { title: 'Visit up to twice as a guest', text: 'Get invited by a member and attend up to two meetings, then submit your application.' },
  { title: 'Meet the Membership Committee', text: 'One-to-ones with three Membership Committee members.' },
  { title: 'Connect with members', text: 'Keep having one-to-ones with fellow members so they get to know, like and trust you.' },
  { title: 'Grow your business', text: 'Trusted relationships turn into referrals. Give them, receive them, and report them to track the group’s growth.' },
];

export const values = [
  { title: 'Real relationships', text: 'People do business with others they know, like and trust.' },
  { title: 'Shared growth', text: 'Members help each other grow their business by referral.' },
  { title: 'Accountability', text: 'We show up, follow through, and report activity to maintain momentum and visibility.' },
];

export const metrics = [
  { title: 'Referrals', text: 'Members share leads, introductions and opportunities. A referral is any warm connection that may help another business grow.' },
  {
    title: 'One-to-ones',
    text: "Friendly, focused meetings between members to learn how to refer each other's business, services, goals and ideal prospects, and to deepen relationships.",
  },
  { title: 'Closed business', text: "When a referral turns into closed business, it's counted. It shows how conversations have become real results." },
];

/** Shown on About only until admins add people to the Management list (Admin → Management). */
export const leadership = {
  name: 'Viv Kelvin',
  business: 'Vabrato Real Estate',
  photo: '/images/leadership.jpg',
  caption: 'Leading with heart and consistency since day one.',
};

/** Official meeting agenda (Procedures, effective October 19, 2026). Times are Pacific. */
export const meetingAgenda = [
  { time: '8:15', item: 'Open networking' },
  { time: '8:30', item: 'Meeting called to order' },
  { time: '8:31', item: 'Introduction of the Membership Committee' },
  { time: '8:32', item: 'Introduction of guests' },
  { time: '8:33', item: '60-second infomercials: referrals, one-to-ones, closed business, thank-yous, testimonials and leads' },
  { time: '9:00', item: 'Statistics' },
  { time: '9:05', item: '5-minute educational presentation' },
  { time: '9:10', item: '1 minute of questions for the 5-minute presentation' },
  { time: '9:11', item: '10-minute presentation' },
  { time: '9:21', item: '5 minutes of questions for the 10-minute presentation' },
  { time: '9:26', item: 'Announcements' },
  { time: '9:29', item: 'Thank you, visitors: we will contact you' },
  { time: '9:45', item: 'Adjourn' },
] as const;

export const visitTips = [
  'Come ready with a quick 60-second introduction: your name, your business, and who you help.',
  "If you've worked with anyone in the group before, feel free to share a quick thank-you.",
  "You'll hear two short presentations: a helpful tip, and a spotlight on a member's business.",
  "Bring any events or promos you'd like to share during the closing round.",
];

/** Visit page steps, aligned with the Home steps the group reworded (owner, 2026-11-01). */
export const joinSteps = [
  { title: 'Get invited', text: 'Through a member, or request an invite below.' },
  { title: 'Visit up to twice as a guest', text: 'Attend up to two meetings, then submit your application.' },
  { title: '3 one-to-ones', text: 'With three Membership Committee members, then the committee reviews your application.' },
  { title: 'Connect & grow', text: 'Keep having one-to-ones with your fellow referral partners and grow your business by referral.' },
];

/** Agreement terms from the Member Application Form. */
export const agreementTerms = [
  { title: 'Dues', text: 'Our networking group has no membership fees. We just ask you to adhere to our group rules.' },
  { title: 'Attendance', text: 'Attendance is expected at every meeting. Members are only allowed to miss 2 meetings in a 6-month period.' },
  {
    title: 'Understanding',
    text: "Failure to meet the above terms or the member expectations contained in the group's Procedures may be cause for removal from the group.",
  },
] as const;

/** Attendance policy (Bylaws / Procedures): absences allowed in a rolling period. */
export const attendancePolicy = { maxAbsences: 2, months: 6, substitutesCount: true } as const;

export const albums = [
  { value: 'meetings', label: 'Meetings' },
  { value: 'mixers', label: 'Mixers' },
  { value: 'spotlights', label: 'Spotlights' },
  { value: 'community', label: 'Community' },
] as const;

export const referralStatusLabels = {
  new: 'New',
  contacted: 'Contacted',
  meeting_set: 'Meeting set',
  closed_deal: 'Closed business',
  not_a_fit: 'Not a fit',
} as const;

/**
 * Member leaderboard columns (dashboard and slides). Owner meeting 2026-10-30: closed business is confidential, so it is
 * shown only as a group total, never next to names (admins still see who on Member stats).
 */
export const leaderboardMetrics = [
  { key: 'one_on_ones', label: 'One-to-ones' },
  { key: 'referrals', label: 'Referrals' },
  // Owner, 2026-12-05: closed business is ranked by how many (never by dollars; dollars are a group total only).
  { key: 'closed_deals', label: 'Closed business' },
  { key: 'visitors', label: 'Visitors brought' },
] as const;

/** The visitor sign-in page management shares in the Zoom chat (owner, 2026-10-30). */
export const visitorSignInPath = '/visitor-sign-in';

export const guestStatusLabels = {
  requested: 'Invited',
  visited: 'First Zoom Done',
  applied: 'Applied',
  joined: 'Joined',
} as const;

/** Speaker slots: database values stay 'education' / 'presentation'. */
export const slotLabels = { education: '5-minute presentation', presentation: '10-minute presentation' } as const;
export const slotShort = { education: '5-minute', presentation: '10-minute' } as const;
/** What each speaker slot is for (owner's wording). */
export const slotTitles = { education: '5-Minute Member Education', presentation: '10-Minute Presentation' } as const;
export const slotDescriptions = {
  education: 'One member shares something they’ve learned — a helpful insight, tool, or business tip.',
  presentation: 'One member dives deeper into their business to teach the group how to refer them better.',
} as const;

/** "BARP Google Sheet" button on the directory (owner, 2026-10-23). Link as given by the owner. */
export const barpSheetUrl = 'https://docs.google.com/spreadsheets/d/12kjnHPKlKJUb8sxYQTpjfK0z9Ii7FgKE3US-5RgfNrI/edit?usp=sharing';

/** Support page (owner request, 2026-10-17). Position "Support Team" for all three; each photo links to their profile (owner, 2026-10-25). */
export const supportTeam = [
  { name: 'Cedrick Velasco', role: 'Support Team', photo: '/support/cedrick-velasco.webp', profile: '/members/cedrick-admin' },
  { name: 'Shermaine Benolirao', role: 'Support Team', photo: '/support/shermaine-benolirao.webp', profile: '/members/shermaine-admin' },
  { name: 'Rachanee Munar', role: 'Support Team', photo: '/support/rachanee-munar.webp', profile: '/members/rachanee-admin' },
] as const;

/** Support team introduction, shown under the team photos (owner's text, 2026-10-24). */
export const supportIntro = [
  'We’re happy to be part of the Bay Area Referral Partners community! As part of the team working alongside Viv Kelvin at Vabrato Real Estate, we help support the Bay Area Referral Partners website and ensure members can access and navigate it with ease.',
  'Our team assists with website-related concerns, including login difficulties, navigating the website, locating information, and troubleshooting basic technical issues.',
  'Our goal is to provide reliable website support, making it easier for members to access the information and resources available to them.',
  'We’re proud to play a part in keeping the Bay Area Referral Partners community connected, one click at a time!',
];

export const supportTopics = [
  { title: 'Logging in', text: 'First-time sign-in, forgotten passwords and email codes.' },
  { title: 'Your profile', text: 'Your photo, business details, website and weekly ask.' },
  { title: 'Reporting activity', text: 'Referral slips, dollar values and one-to-one reports or requests.' },
  { title: 'Meetings & events', text: 'The meeting schedule, Zoom links, speaker slots and member events.' },
  { title: 'Visiting & joining', text: 'Requesting a guest invite and the membership application.' },
  { title: 'Something not working', text: 'A page that looks wrong, an error message or a button that does nothing.' },
] as const;

export const supportFaq = [
  {
    q: 'How do I log in for the first time?',
    a: 'Go to Log in and choose “Forgot password”. Enter the email the group has for you and follow the link to set your password. If nothing arrives, check your spam folder or ask support.',
  },
  {
    q: 'How do I change my photo?',
    a: 'Log in, open My profile and choose “Change photo”. Your photo is shown on your directory card and profile. To take it off, choose “Remove photo”.',
  },
  {
    q: 'How do I report a referral or a one-to-one?',
    a: 'Log in and open Report Activity in the menu. Choose Referrals to file a referral slip, One-to-ones to report or request a one-to-one, or Closed Businesses to mark a referral as closed business or file closed business you forgot to report.',
  },
  { q: 'Where is the Zoom link?', a: 'Members find it on the Meetings page (“Open Zoom link”). It is shared with logged-in members only.' },
  {
    q: 'I’m not a member yet. How do I visit?',
    a: 'Use “Request an invite” at the top of any page. The Membership Committee will be in touch about the next meeting.',
  },
] as const;

/** "Vabrato Real Estate | Fedora Fiduciary": business name plus the optional second business (owner meeting 2026-10-30). */
export const businessLine = (p: { business_name: string; second_business_name?: string | null }) =>
  p.second_business_name ? `${p.business_name} | ${p.second_business_name}` : p.business_name;
