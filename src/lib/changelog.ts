/**
 * Changelog (owner, 2026-12-08): every change made to the website, newest first, shown on Admin → Changelog
 * (Super Admins only).
 *
 * RULE: every change to the website adds an entry here, in the same commit as the change, at the TOP of the list.
 * That includes changes made directly in the database (data fixes, schedules loaded, accounts changed): add a
 * `kind: 'data'` entry for those too. Write it for the members, not for developers: what changed, in plain words.
 *
 * - `date`: the day of the change in Pacific time (the group's time zone), YYYY-MM-DD. For a change made on a branch,
 *   the day it went live.
 * - `kind`: new (something that wasn't there), changed, fixed (a bug), removed, data (a change to the records, not
 *   the site's code).
 * - `ref`: the short commit id, when there is one.
 *
 * Entries up to 2026-12-07 were written from the code history and the project notes on 2026-12-08. Database-only
 * edits before that date are listed where they were recorded; small ones may be missing.
 */

export type ChangeKind = 'new' | 'changed' | 'fixed' | 'removed' | 'data';

export type ChangelogEntry = {
  date: string;
  kind: ChangeKind;
  title: string;
  details?: string;
  ref?: string;
};

export const changeKindLabels: Record<ChangeKind, string> = {
  new: 'New',
  changed: 'Changed',
  fixed: 'Fixed',
  removed: 'Removed',
  data: 'Data',
};

export const changelog: readonly ChangelogEntry[] = [
  // ── December 2026 ──
  {
    date: '2026-12-10',
    kind: 'changed',
    title: 'Guest Invites & Applications: the Background Check and the Interviews now start together when the application form comes back',
    details:
      "Interviewers can be chosen straight away instead of after the Background Check. A guest moves on to Voting once the Background Check is approved and two interviews are approved, in either order. The guest's row says which one is still open. Undo from there goes back to the Application Form.",
    ref: '7f028aa',
  },
  {
    date: '2026-12-10',
    kind: 'new',
    ref: 'a6d9f07',
    title: 'Tools → Business card: 13 new front designs and 2 new backs',
    details:
      'Big name, Two-tone split, Diagonal, Ultra minimal, Monogram, Dark luxe, Classic frame, Dot pattern, Blueprint, Photo half, Round photo, Retro stripes and Corner circle, next to the six simple looks; new backs Big initials and Dot pattern. Picked with buttons like the signature maker. Text in your colour is darkened automatically when the colour is too light to read; without a logo or photo, your initials are used.',
  },
  {
    date: '2026-12-10',
    kind: 'fixed',
    ref: 'cd14247',
    title: 'Tools → Email signature: the page fits phone screens again',
    details:
      'After the new signature designs, the page was wider than a phone screen, so some design buttons were cut off. Now only the preview box scrolls sideways (with a hint to swipe), and keyboard users can scroll it too.',
  },
  {
    date: '2026-12-10',
    kind: 'changed',
    ref: 'f6badce',
    title: 'Tools is a demo for now: off the menu and off profiles, still open by its address',
    details:
      'The Tools tab is no longer in the members’ menu, My profile no longer shows the My pages box, and public profiles no longer show the “My links” and “Leave a review” buttons. Nothing was removed: a signed-in member can still open Tools at /tools, link pages and review pages already made still work at their own addresses, and Admin → Member Pages is unchanged. One switch in the code brings all three back.',
  },
  {
    date: '2026-12-10',
    kind: 'new',
    ref: '0f71008',
    title: 'Tools → Email signature: 8 new designs with icons, email-safe fonts and handwritten names',
    details:
      'Side panel, Classic, Elegant, Big photo, Corporate, Centred, Logo first and Brand circle, next to the four simple looks. Choose a font that works in every email app (Arial, Georgia, Trebuchet, Verdana, Tahoma, Times), a handwritten name (sent as a small picture, with the name as text if pictures are hidden), and icons for phone, email, website and address in your colour. New optional Address line. Photos and logos are now sent as PNG pictures so classic Outlook shows them, with photos already cut into a circle. The preview keeps the signature’s real width and scrolls sideways on phones.',
  },
  {
    date: '2026-12-10',
    kind: 'fixed',
    ref: '0f71008',
    title: 'Tools: the ready-made messages and page link boxes are easy to read again',
    details:
      'On the past-due kit (reminder and payment plan messages), the Google review page (the “Ask a client” message) and the boxes showing your page address, the text was dark on a dark green box. They are now dark text on a light teal box.',
  },
  {
    date: '2026-12-10',
    kind: 'new',
    ref: 'a578fbb',
    title: 'New Tools tab for members: email signature, business card, link page, review page, PDF, AI helpers and past-due kit',
    details:
      'Tools (members only, in the menu after Events): an email signature maker; a business card designer with a print-ready PDF; a link page and digital card with Save my contact; a Google review page for clients (same Google button for every rating); a PDF toolkit (merge, pick pages, make smaller, photos to PDF, rotate, sign) that works in the browser; 12 AI writing helpers (10 drafts a day each, switched on once the AI keys are added); and a past-due recovery kit with reminder messages, a payment plan, a final demand letter and an evidence pack. Link and review pages are saved to the member’s profile under My pages, where they can edit, switch off or delete them. New admin tab Member Pages lets admins switch a page off. Past-due records are private to the member.',
  },
  {
    date: '2026-12-10',
    kind: 'changed',
    ref: 'aec51c0',
    title: 'Video Guides: ready to play each chapter from YouTube',
    details:
      'Once the guide videos are uploaded to YouTube (unlisted) and their links added, each chapter plays from YouTube instead of from the website. Until then the videos play as before.',
  },
  {
    date: '2026-12-10',
    kind: 'changed',
    ref: '2dc77dd',
    title: 'Behind the scenes: the website now runs on Next.js 16.5.1',
    details:
      'The framework the website is built on was updated from 16.4.6 to 16.5.1, ready for the security update due on 15 December, which only comes for 16.5. Nothing changes in how the site looks or works.',
  },
  {
    date: '2026-12-09',
    kind: 'new',
    ref: '4be7aa8',
    title: 'Video Guides: a Copy link button for each chapter, and the link opens that chapter',
    details:
      'On Admin → Admin Video Guides and Support → Video Guides, every chapter and the full tour has a Copy link button. The link opens the page at that chapter and outlines it. Someone who isn’t logged in is asked to log in first and then comes back to the same chapter (this also keeps the rest of the address for any other members’ page opened before logging in).',
  },
  {
    date: '2026-12-09',
    kind: 'changed',
    ref: 'e8adb11',
    title: 'Video Guides: every chapter of the Member’s Guide and the Admin Guide now has a voice-over',
    details:
      'All 15 Member’s Guide chapters and all 19 Admin Guide chapters were re-recorded with a voice reading each step aloud. Each chapter presses every button, opens every pop-up and shows every email or download it produces (for example the Zoom link fetch and visitor sorting on Attendance, the Follow Up Email preview and send, Report Card PDFs, Resend on a failed email, answering a one-to-one request, changing your login email with the code, and approving a gallery photo you’re tagged in). Both full tours were rebuilt (Member’s Guide 19:48, Admin Guide 36:48).',
  },
  {
    date: '2026-12-09',
    kind: 'changed',
    ref: 'd02e949',
    title: 'Admin Video Guides: Guest Invites & Applications and Members now have a voice-over',
    details:
      'A voice reads each caption aloud in these two chapters, and in the full tour where they come. Members is re-recorded and longer: filters, adding a past member, editing a profile, the admin role, fixing what a member filed, photo and logo, and approving a pending member with the welcome email. Both chapters are marked “Voice-over” on the page.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    ref: '17c3ab2',
    title: 'Admin Video Guides: Getting to the Admin area, Overview and Guest Invites & Applications re-recorded for the latest changes',
    details:
      'They now show the DONE buttons on the notifications and the Overview, and the new guest steps: the voting invitation email to Management, the vote, then Membership Approval with the welcome emails. The full tour is rebuilt with the new chapters (18:29).',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    ref: '8da4b15',
    title: 'Guest steps: “Final Vote” is now “Voting”, followed by a new “Membership Approval” step, plus a voting invitation email to Management',
    details:
      'The last two columns of Guest Invites & Applications are now Voting, then Membership Approval. In Voting, “Send Voting Invitation to All Management” asks for a confirm, then emails everyone on the Management list to vote. When the majority approves, the guest moves to Membership Approval, which shows how many voted and the result; someone presses “Approve membership” to make them a member, then sends the welcome email.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    ref: '714e21b',
    title: 'Phones: the big row of admin tabs at the top of each admin page is hidden; use the Admin Menu instead',
    details:
      'On phones the admin pages open straight on their content, and the “Admin Menu” bar in the menu lists the same pages. On tablets and computers the tabs are still there.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    ref: 'aff2e78',
    title: 'Admin notifications: a DONE button on each one, to mark the task done for every admin',
    details:
      'In the notification bell, each notification has a small DONE button (with Undo right after). On Admin → Overview, each item in “Items that Need Immediate Action” has a DONE button too, and a “Marked done” list shows who marked each one and when, with Undo. Notifications still clear by themselves when the task is finished on its tab; a task that comes up again (the next meeting, a guest’s next step) shows again.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    ref: 'e6caa50',
    title: 'Phones: the bottom bar for members now has Referrals, One-to-ones and Closed Bus. (Closed Business)',
    details:
      'Closed Bus. (short for Closed Business, so every button fits on one line) takes the place of the round chat button on the members’ bottom bar. Members can still start a chat from Support → Contact Us. Visitors still see the chat button beside Log In.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    title: 'Phones: the Admin button is now a boxed “Admin Menu” bar that shows it opens a list of admin pages',
    details:
      'It has an icon, a round arrow and the line “Tap to see all … admin pages” (“Tap to close” when open), and the open list has a teal edge. On computers the tab still reads “Admin”.',
  },
  {
    date: '2026-12-08',
    kind: 'fixed',
    ref: '69d4771',
    title: 'Phones: tapping a page in the Admin menu now closes the menu, so the page can be scrolled right away',
    details: 'The main menu links already did this. Now the Admin dropdown’s links, your name and My profile close the phone menu too.',
  },
  {
    date: '2026-12-08',
    kind: 'fixed',
    ref: '181d4be',
    title: '“Chat with support” opens the chat again for signed-in members',
    details:
      'For at least one member the chat never started and “The chat window didn’t open” appeared instead. The chat now passes only the member’s name and email to the support team (no member number), and clears the old saved chat state in the browser once so it can start fresh.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    title: 'Video Guides re-recorded for members and admins, with the latest menus, buttons and pop-ups',
    details:
      'Every chapter of the Member’s Guide (now 15, with a new Leaderboard chapter and Suggest a Website Change under Getting help) and the Admin Guide (now 19, with a new Changelog chapter for Super Admins). After each action that sends an email, the video shows that email as it arrives and says who gets it. Captions explain each step; there is no voice-over this time.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    ref: '6021b91',
    title: 'Wide tables have big ◀ ▶ buttons to scroll sideways, and a “Swipe to see more” hint on phones',
    details:
      'On every wide table (Guest Invites & Applications, Attendance, Member Stats and others). The buttons stay beside the table while you scroll the page, and each shows only when there is more to see that way. On Guest Invites the guest’s name column stays in place while the steps scroll.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    ref: '6021b91',
    title: 'The menu at the top stays on screen while you scroll, and gets slimmer on computers',
    details: 'On phones and computers. On a computer, scrolling down makes the logo, your photo and the spacing smaller; every menu stays visible.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Suggest a Website Change: a pop-up for ideas and problems with the website',
    details:
      'Support → Suggest a Website Change opens it on any page; there is also a button on Contact Us. Members choose the kind (something isn’t working, change something, add something new), the page (filled in for them) and what they’d like. The website team checks new suggestions every day. No email is sent.',
    ref: '8c9d6e2',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: '“Group meeting ended” button on the meeting slides, so people who stay to the end aren’t marked “Left early”',
    details:
      'On the slides’ bottom bar, for everyone; it works only while the meeting is on. Left early is then judged against that time instead of when Zoom closed (Zoom often stays open for the management meeting). Admins can also type the time on Admin → Attendance.',
  },
  {
    date: '2026-12-08',
    kind: 'data',
    title: 'Dec 7 meeting: nobody is marked “Left early” any more',
    details:
      'The group meeting ended around 9:30 while Zoom stayed open for the management meeting, so 16 members were wrongly marked as leaving early. All 16 are now set to “Not left early” on Admin → Attendance.',
  },
  {
    date: '2026-12-08',
    kind: 'data',
    title: 'Laura Biche and Bob Padrick get the guest update emails again',
    details:
      'Ticked “Gets the guest update emails” for them on the Management list (they stopped getting them when they left the Membership Committee on Dec 7).',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Guest steps: new Background Check between Application Form and Interviews',
    details:
      'A checklist pop-up (website, LinkedIn, Google and Yelp reviews, Better Business Bureau, business registration, licenses and insurance, time in business) with a “Look it up” link for each. Each tick shows who checked and when, with notes and a findings box. Only an approved Background Check moves a guest on to the Interviews. Guests already in Interviews with no interview done move back to the Background Check.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    title: 'Guest steps: interviews in a pop-up; two approved interviews move a guest on',
    details:
      'The Interviews column has a button that opens the three interviewers, with comments for each interview. Two interviews done and approved take the guest to the Final Vote; otherwise they stay. Forward no longer skips a step.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    title: 'Final Vote: everyone on the Management list votes; the majority decides',
    details:
      'Each person votes Approve or Disapprove for themselves and can change their vote until it is decided. The vote is decided as soon as one side has more than half.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Guest steps: Archive and Bring back',
    details: 'Past guests can be put away from the list; they are listed under Archived guests.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Online applications are emailed to the Membership Committee as a PDF',
    details: 'Every question and answer, with the date and time the application was sent.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Management: “Gets the guest update emails” checkbox',
    details: 'People outside the Membership Committee can get the guest update emails too.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'New members: email to all members, a welcome slide, and a reminder for the Team Leader',
    details:
      'After the approval email, admins can email all members to welcome the new member. The next meeting’s slides welcome them with their photo and contact details, and the Team Leader gets a reminder the day before.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Interview Guidelines page',
    details: 'The group’s vetting criteria on one page for members, linked from the interviews and the emails about them.',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Attendance: admins can change a member’s Late status',
    details: 'A Late column with “From Zoom”, “Late” and “Not late”, like Left early.',
  },
  {
    date: '2026-12-08',
    kind: 'changed',
    title: '“Member Recap” is now “Follow Up Email”',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Meeting days: a pop-up with the Zoom link',
    details: 'Members see it once per visit on the day of a meeting (not over the slides).',
  },
  {
    date: '2026-12-08',
    kind: 'new',
    title: 'Meetings → Past Meeting Slides',
    details: 'Every past meeting’s slides, with the 5- and 10-minute presenters and their materials.',
  },
  {
    date: '2026-12-07',
    kind: 'new',
    title: 'Member Recap: leave out visitors who didn’t come, and add your own message with forms to download',
    details:
      'On Admin → Member Recap, untick a visitor who asked to come but didn’t: they leave the recap and don’t get it. A message of your own (with an optional heading) can go at the bottom, styled like the rest of the email, with Download links to forms and documents uploaded on the same page. The links work for visitors too.',
  },
  {
    date: '2026-12-07',
    kind: 'new',
    title: 'Changelog page for Super Admins',
    details: 'Admin → Changelog lists every change to the website and the date it was made. Only Super Admins can see it.',
  },
  {
    date: '2026-12-07',
    kind: 'new',
    title: 'Meetings page: Meeting slides card',
    details: 'A card with a short description and buttons to open the next and the last meeting’s slides.',
    ref: '681eda4',
  },
  {
    date: '2026-12-07',
    kind: 'data',
    title: 'Late flag removed for Jowett San Miguel (Dec 7 meeting)',
    details: 'His Zoom join time was 7 seconds past the late cut-off; it was set to the cut-off so he no longer shows as late.',
  },
  {
    date: '2026-12-07',
    kind: 'data',
    title: '2027 speaker schedule loaded',
    details:
      'Meetings added through Dec 20, 2027, the Jan–Jun 2027 meetings shown again (Jan 18 and Feb 15 stay hidden as holidays), and 40 speakers placed in their slots. Later the same day: Matt Beck moved to Feb 1, 2027 and the Jan 4 5-minute slot opened.',
  },
  {
    date: '2026-12-07',
    kind: 'changed',
    title: 'Wording: “One-on-one” is now “One-to-one” everywhere',
    details: 'Across the site, the emails and the slides.',
    ref: '1e92b6c',
  },
  {
    date: '2026-12-07',
    kind: 'changed',
    title: 'Meeting slides: presenters’ 5- and 10-minute materials open in a new tab',
    ref: 'bd6cca5',
  },
  {
    date: '2026-12-05',
    kind: 'changed',
    title: 'Admin Video Guides re-recorded',
    details: 'Now showing the buttons, pop-ups and the emails each step sends.',
    ref: '7b3ec5d',
  },
  {
    date: '2026-12-05',
    kind: 'new',
    title: 'Guest steps: Final Vote and Forward',
    details: 'Committee update emails, a 30-day deadline for the application with Monday reminders, and a way to record paper applications.',
    ref: '5dbe80b',
  },
  {
    date: '2026-12-05',
    kind: 'new',
    title: 'Interviews column on Guest Invites & Applications',
    details: 'Three interviewers per applicant, each with Interview Done and Approve or Disapprove. Panel interviews were removed.',
    ref: '7ef869b, 3b0c590',
  },
  {
    date: '2026-12-04',
    kind: 'changed',
    title: 'Closed business counts for BARP Champion and the leaderboards; dollar amounts stay private',
    ref: 'c6b7299',
  },
  {
    date: '2026-12-04',
    kind: 'changed',
    title: 'Closed business: members no longer see other members’ closed business details',
    ref: 'e360f90',
  },
  {
    date: '2026-12-04',
    kind: 'changed',
    title: 'Email Blast emails are sent and signed by Bay Area Referral Partners',
    ref: '13d9a06',
  },
  {
    date: '2026-12-04',
    kind: 'new',
    title: 'Guest steps show who sent the Zoom link',
    ref: '4ab3743',
  },
  {
    date: '2026-12-04',
    kind: 'new',
    title: 'Email Blast tab and Admin Video Guides',
    details: 'Admins can write their own email in the site’s design and send it to members. Video guides for every admin tab, later with a voice-over.',
    ref: 'c2e5c90, 04b79b5',
  },
  {
    date: '2026-12-04',
    kind: 'new',
    title: 'Canva presentations can be shown in the meeting slides',
    ref: '5e523d5',
  },
  {
    date: '2026-12-04',
    kind: 'new',
    title: 'Presentation Materials: the support team can upload presentations for members',
    ref: '11ff87b',
  },
  {
    date: '2026-12-03',
    kind: 'changed',
    title: 'Closed business is visible only to the giver, the receiver and Super Admins',
    details: 'Also an “Add a past member” button.',
    ref: '46c408f',
  },
  {
    date: '2026-12-03',
    kind: 'new',
    title: 'Past members',
    details: 'A former member’s profile is kept for the business they gave, in an admin-only list, and left out of the directory.',
    ref: 'a3fce11',
  },
  {
    date: '2026-12-03',
    kind: 'changed',
    title: 'One-on-ones count as soon as they are reported; no email when a referral is filed',
    ref: '5c98789',
  },
  {
    date: '2026-12-03',
    kind: 'changed',
    title: 'Closed business emails say “No action needed”; closed slips have an “Update value” button',
    ref: '5055203',
  },
  {
    date: '2026-12-03',
    kind: 'data',
    title: 'Closed business records corrected',
    details:
      'Slips where the giver and receiver were the wrong way round were swapped at the owner’s request (amounts unchanged, no emails sent), and two test slips were deleted.',
  },
  {
    date: '2026-12-03',
    kind: 'changed',
    title: 'File a closed business from either side (I gave / I received)',
    ref: '51a4e7a',
  },
  {
    date: '2026-12-02',
    kind: 'changed',
    title: 'Cancelled meetings left out of attendance history; 30-second infomercial and 30-second reporting slide',
    ref: '4317048',
  },

  // ── November 2026 ──
  {
    date: '2026-11-26',
    kind: 'new',
    title: 'Pop-up after filing a report',
    details: 'Says whether it counts now or waits for the other member to confirm, in the owner’s wording.',
    ref: 'e2eb2ff, 02f1f43',
  },
  {
    date: '2026-11-26',
    kind: 'new',
    title: 'Live highlight: numbers that change count up and glow BARP teal',
    ref: '342f13d',
  },
  {
    date: '2026-11-25',
    kind: 'new',
    title: 'Leaderboard page with period filters; month and year on the slides',
    ref: '53f09f7',
  },
  {
    date: '2026-11-25',
    kind: 'new',
    title: 'Live activity: reports, leaderboards and slides update by themselves without reloading',
    ref: '702b345',
  },
  {
    date: '2026-11-24',
    kind: 'fixed',
    title: 'Security update for the website’s framework (Next.js)',
    ref: 'fe44ac2',
  },
  {
    date: '2026-11-24',
    kind: 'removed',
    title: 'Guest board removed',
    details: '“Add a guest” moved to Guest invite requests; the visitor sign-in link only marks meeting-day visitors.',
    ref: '765550c',
  },
  {
    date: '2026-11-24',
    kind: 'changed',
    title: 'Pending applications: Approve asks before sending the welcome email',
    ref: 'cacfc4c',
  },
  {
    date: '2026-11-24',
    kind: 'changed',
    title: 'Guest steps without automatic emails, panel interviews, champion per meeting in the directory, live leaderboard, narrated videos',
    ref: '1a49cca',
  },
  {
    date: '2026-11-23',
    kind: 'changed',
    title: 'Management meeting follow-ups',
    ref: 'e47bf8e',
  },
  {
    date: '2026-11-23',
    kind: 'new',
    title: 'Support menu: Video Guides (Member’s Guide videos) and Contact Us',
    ref: '41a51c8',
  },
  {
    date: '2026-11-23',
    kind: 'changed',
    title: 'Admin Overview reorganised',
    details: 'Action items and tab cards, sections moved to their own tabs, new tab order, Gallery for Super Admins only.',
    ref: 'f12bfcc',
  },
  {
    date: '2026-11-23',
    kind: 'new',
    title: 'Meetings page: Upload presentation pop-up beside the 5- and 10-minute presenters',
    ref: 'a44daf4',
  },
  {
    date: '2026-11-23',
    kind: 'new',
    title: 'Presenter reminder 7 days before; BARP Champion per meeting; My Presentations',
    ref: 'd5f16eb',
  },
  {
    date: '2026-11-23',
    kind: 'removed',
    title: 'Admin member page: “member since” removed from the header line',
    ref: 'bd135c0',
  },
  {
    date: '2026-11-23',
    kind: 'new',
    title: 'Admin: Guest Invites & Applications tab',
    ref: 'fb52959',
  },
  {
    date: '2026-11-09',
    kind: 'new',
    title: 'Zoom-only visitors: company, email and phone on Attendance; saved “Also send to” list for the Member Recap',
    ref: 'b46162c',
  },
  {
    date: '2026-11-09',
    kind: 'new',
    title: 'Live attendance during the meeting from Zoom',
    ref: '025f7bd, 80f63b9',
  },
  {
    date: '2026-11-09',
    kind: 'changed',
    title: 'Member Recap is no longer sent automatically',
    details: 'A Send button with extra addresses; the meeting’s visitors get it too.',
    ref: '23da67b',
  },
  {
    date: '2026-11-09',
    kind: 'changed',
    title: 'Zoom-only visitors get “Invited by” on Attendance and appear in both recaps',
    details: 'The Claim-a-spot button and the profile section were taken out of the Member Recap.',
    ref: '75aa5ba',
  },
  {
    date: '2026-11-09',
    kind: 'new',
    title: 'Event links, map links, “Hosted by” label, birthday artwork and event images on the slides',
    ref: '9b13c40',
  },
  {
    date: '2026-11-06',
    kind: 'new',
    title: 'Presenters upload their own slides; Post an event banner; gallery reordering',
    ref: 'c6e6f9b',
  },
  {
    date: '2026-11-03',
    kind: 'changed',
    title: 'Categories: “Other” listed last in every dropdown',
    ref: 'c42cb26',
  },
  {
    date: '2026-11-03',
    kind: 'new',
    title: 'Member events can be free or paid, with the price and where to pay',
    ref: '50975cb',
  },

  // ── October 2026 ──
  {
    date: '2026-10-31',
    kind: 'changed',
    title: 'Home page wording for steps 3 and 4 (know, like and trust; trusted relationships turn into referrals)',
    ref: 'bbf2c59, 5f8134d',
  },
  {
    date: '2026-10-31',
    kind: 'changed',
    title: 'Directory champion section: members only, photo on the left and text on the right',
    ref: 'a434122',
  },
  {
    date: '2026-10-31',
    kind: 'new',
    title: 'Meeting follow-ups: guest survey, birthdays, second business, 2027 points',
    ref: 'd41d2a3',
  },
  {
    date: '2026-10-31',
    kind: 'changed',
    title: 'Changes from the website review meeting (Oct 30)',
    ref: 'c0a7895',
  },
  {
    date: '2026-10-31',
    kind: 'changed',
    title: 'Footer reads “Provided By Vabrato Inc.”; “Other” member event category',
    ref: 'e2e70b8, d54719d',
  },
  {
    date: '2026-10-31',
    kind: 'new',
    title: 'Member events: several dates, members-only option, My Events and an Events tab',
    ref: 'e41fd41',
  },
  {
    date: '2026-10-31',
    kind: 'changed',
    title: 'Support page: profile links open the support team’s profiles',
    ref: '67864ee',
  },
  {
    date: '2026-10-30',
    kind: 'changed',
    title: 'Header menus open on hover with a fade, with a hover highlight on tabs and links',
    ref: '044b755, 5099689',
  },
  {
    date: '2026-10-30',
    kind: 'removed',
    title: 'Support staff profiles: no “How to refer me”',
    ref: 'f48f749',
  },
  {
    date: '2026-10-30',
    kind: 'changed',
    title: 'Round person icons show the member’s profile photo',
    ref: '7f4292b',
  },
  {
    date: '2026-10-30',
    kind: 'new',
    title: 'Admin dropdown in the header; Meeting Slides right after Overview',
    ref: '6b2d1a0',
  },
  {
    date: '2026-10-30',
    kind: 'changed',
    title: 'Signed-in header: account links on top, tabs on their own row; Home tab before Dashboard',
    ref: 'd8c909b, 7233988',
  },
  {
    date: '2026-10-30',
    kind: 'new',
    title: 'Invite A Guest: members’ version of the guest form, a tab beside Support and a pop-up on the Home page',
    ref: '71f1278, 7e91b27, 3c8ed28',
  },
  {
    date: '2026-10-30',
    kind: 'changed',
    title: 'New logo everywhere, with a transparent background',
    ref: 'd737f18',
  },
  {
    date: '2026-10-30',
    kind: 'changed',
    title: 'Management Team slide: Member Coach in its own box',
    ref: '3e017b4',
  },
  {
    date: '2026-10-30',
    kind: 'new',
    title: 'Guest invite request asks about the guest’s business',
    ref: 'ec9f31f',
  },
  {
    date: '2026-10-30',
    kind: 'fixed',
    title: 'Empty page after choosing a new password',
    ref: 'c0efef1',
  },
  {
    date: '2026-10-30',
    kind: 'changed',
    title: 'Admin → Meetings: action buttons in one tidy bar per meeting',
    ref: '62a1d4f',
  },
  {
    date: '2026-10-30',
    kind: 'new',
    title: 'Admin tabs: a short description with “Read more” (How This Works)',
    ref: '7170c0f',
  },
  {
    date: '2026-10-30',
    kind: 'new',
    title: 'The site can be installed as an app on phones and computers',
    details: 'Plus matching wording on Join and Login.',
    ref: '6b93c5e',
  },
  {
    date: '2026-10-30',
    kind: 'fixed',
    title: '“Invited by …” is filled in again from members’ invite links',
    ref: '24b5e10',
  },
  {
    date: '2026-10-30',
    kind: 'changed',
    title: 'Owner batch: wording, calendar menu, champion points, How This Works, visitor sign-in, Management Recap',
    ref: '7a104a6',
  },
  {
    date: '2026-10-28',
    kind: 'new',
    title: 'Passwords that have appeared in a data breach are refused',
    ref: '14d15b8',
  },
  {
    date: '2026-10-27',
    kind: 'new',
    title: 'A full year of meetings on the Meetings pages',
    details: 'Cancel and hide moved to Admin → Meetings, with an add-a-year button.',
    ref: 'a71d9e1',
  },
  {
    date: '2026-10-27',
    kind: 'changed',
    title: 'Faster public pages, search-engine files, clearer focus and form fields',
    ref: '6df610e',
  },
  {
    date: '2026-10-27',
    kind: 'changed',
    title: 'Owner batch: no LinkedIn share, cancelled meetings not shown, admin “Hide from website”, presenter reminder 5 days before',
    ref: 'ec468d8',
  },
  {
    date: '2026-10-27',
    kind: 'new',
    title: 'Members can backdate referrals and closed business',
    ref: 'f992029, 4670a19',
  },
  {
    date: '2026-10-27',
    kind: 'changed',
    title: 'New profile photo for Ranger Kielak',
    ref: 'd6e3889',
  },
  {
    date: '2026-10-26',
    kind: 'new',
    title: 'One-on-ones can be reported for any past date',
    ref: '5e8d09f',
  },
  {
    date: '2026-10-26',
    kind: 'new',
    title: 'Admin full-edit screens, owner-only admin roles and Change History',
    details: 'Plus the security fixes from the site audit.',
    ref: '1240261',
  },
  {
    date: '2026-10-26',
    kind: 'new',
    title: 'Admin page listing every presentation file with its size and the storage used',
    ref: 'f26206e',
  },
  {
    date: '2026-10-26',
    kind: 'new',
    title: 'Members change their own login email with a code sent to the new address',
    ref: '3645fc4',
  },
  {
    date: '2026-10-26',
    kind: 'new',
    title: 'PowerPoint files as presentation materials',
    ref: 'c444eb7',
  },
  {
    date: '2026-10-26',
    kind: 'new',
    title: 'Admin switch to turn the automatic meeting recap email off or on',
    ref: 'faffb9f',
  },
  {
    date: '2026-10-25',
    kind: 'new',
    title: 'Closed Businesses page',
    details: 'Reminder to mark received referrals closed, closed business lists and a File a closed business form.',
    ref: '6e30c77',
  },
  {
    date: '2026-10-25',
    kind: 'changed',
    title: 'Slide 1 photo, Statistics cards and BARP Champion slide (top scorer so far)',
    details: 'Slide 1 tried a BARP flag photo, then went back to the original Golden Gate photo.',
    ref: 'd004d33, aa80127, dcf985b, 5861c2e',
  },
  {
    date: '2026-10-25',
    kind: 'removed',
    title: '“Member since” removed from profiles; Support page shows the team’s positions and profile links',
    ref: 'aa80127',
  },
  {
    date: '2026-10-25',
    kind: 'changed',
    title: 'Visit, About and Home wording: meeting time, “no membership fees”, Membership Committee; Open professions removed',
    ref: 'e73e6c0, 79312e9',
  },
  {
    date: '2026-10-24',
    kind: 'changed',
    title: 'Admin tabs in an even grid on phones and laptops',
    ref: 'f881aee',
  },
  {
    date: '2026-10-24',
    kind: 'fixed',
    title: 'Chat not opening on phones',
    ref: 'b9ce023',
  },
  {
    date: '2026-10-24',
    kind: 'new',
    title: 'Meeting recap preview for admins; chat button on the phone meeting bar',
    ref: '9f53644',
  },
  {
    date: '2026-10-24',
    kind: 'new',
    title: 'Phone bar: Log In, Join in Zoom, and Referrals / One-on-ones buttons',
    ref: '4b38a9d',
  },
  {
    date: '2026-10-24',
    kind: 'fixed',
    title: 'Pages wider than phone screens; labelled referral details; login box first on phones',
    ref: '22fc425',
  },
  {
    date: '2026-10-24',
    kind: 'new',
    title: 'One-on-one requests: Accept, Decline or Send a message',
    ref: '351481a',
  },
  {
    date: '2026-10-23',
    kind: 'new',
    title: 'Only approved members can log in',
    details: 'Password-reset links keep working.',
    ref: '02c09c0, 18275b8',
  },
  {
    date: '2026-10-23',
    kind: 'new',
    title: 'Presenters can write or change their presentation topic on the Meetings page',
    ref: '7ee18e6',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: 'Slides: new photos, BARP Champion artwork, Introduction of Visitors slide; support team photos on Support',
    ref: '2df8ac0, 46f3b38, 59eb96e, f16faf7',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: 'Meeting recap email in the group’s own format',
    details: 'Visitors, presenters’ materials and the next presenters.',
    ref: '9ff7ee8',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: 'Referrals form heading: “Give a referral”',
    ref: '3eac352',
  },
  {
    date: '2026-10-23',
    kind: 'new',
    title: 'Admins can resend an email that failed',
    ref: '2e8cde1',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: 'The site says why a new password is refused',
    ref: '3012e32',
  },
  {
    date: '2026-10-23',
    kind: 'fixed',
    title: 'Email links survive email scanners (a confirm page with a button)',
    ref: '37232b8',
  },
  {
    date: '2026-10-23',
    kind: 'removed',
    title: '“Email me a code” login removed; password login only',
    ref: '035d1b3',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: '“Request an invite” replaces “Visit or join” and “Apply to join”',
    ref: '4ef7cf6',
  },
  {
    date: '2026-10-23',
    kind: 'new',
    title: 'Admin: start the Zoom meeting as host',
    ref: '0117a1c',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: 'Directory: the BARP Google Sheet button opens the group’s sheet',
    ref: '12854a6',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: 'Live chat switched from tawk.to to Tidio',
    ref: 'c37742e',
  },
  {
    date: '2026-10-23',
    kind: 'changed',
    title: 'Zoom attendance switched on (Zoom app connected)',
    ref: '071c4a6',
  },
  {
    date: '2026-10-23',
    kind: 'new',
    title: 'Support page: profile boxes for the support team',
    ref: '033692f',
  },
  {
    date: '2026-10-23',
    kind: 'new',
    title: 'BARP Champion and “Delete my account”',
    details: 'Champion points and ranking with admin confirmation; members can delete their own account; private one-on-one notes shown to their author.',
    ref: '2ebee04',
  },
  {
    date: '2026-10-23',
    kind: 'new',
    title: 'Delete what you filed, with a confirm step; admin Member Activity page',
    ref: '8239c8f',
  },
  {
    date: '2026-10-22',
    kind: 'new',
    title: 'My profile: remove photo or logo',
    ref: '65a740b',
  },
  {
    date: '2026-10-22',
    kind: 'new',
    title: 'Temporary passwords: members choose their own password the first time they log in',
    ref: '5830ee8',
  },
  {
    date: '2026-10-22',
    kind: 'data',
    title: 'Members given a temporary password; test data cleared',
    details: 'Test events, test accounts, the sample speaker and all test referrals and one-on-ones were deleted with the owner’s OK.',
  },
  {
    date: '2026-10-22',
    kind: 'changed',
    title: 'Wording: “closed deals” is now “closed business”',
    ref: '9244e82',
  },
  {
    date: '2026-10-22',
    kind: 'new',
    title: 'Zoom attendance; members-only Support page; one-on-one history; show/change password',
    ref: '5ca4926',
  },
  {
    date: '2026-10-21',
    kind: 'changed',
    title: 'Slides redesigned from the owner’s samples',
    details: 'Numbered Visitors flow, silence-phone icon, Welcome boxes, Management Team grouped like the printed slide, bigger logo, timers off by default.',
    ref: '909bf31, d3a56db, f9b5088',
  },
  {
    date: '2026-10-21',
    kind: 'changed',
    title: 'New photos for Judi Teran, Kathy Kaufmann, Kristina Yannotta and Karen Thompson',
    ref: 'bf3d325, f68259e',
  },
  {
    date: '2026-10-21',
    kind: 'new',
    title: 'Slides: timers switch on or off per slide',
    ref: '8847f11',
  },
  {
    date: '2026-10-21',
    kind: 'new',
    title: 'Live chat on the Support page',
    ref: '27d8420',
  },
  {
    date: '2026-10-21',
    kind: 'new',
    title: 'Slides: presentation timer on presenters’ slides; websites as slides',
    ref: 'd9e7887',
  },
  {
    date: '2026-10-21',
    kind: 'new',
    title: 'Meeting recap email to all members after each meeting',
    ref: '2481576',
  },
  {
    date: '2026-10-21',
    kind: 'changed',
    title: 'Meetings: RSVP as a dropdown (Can attend / Can’t attend)',
    ref: '7276264',
  },
  {
    date: '2026-10-21',
    kind: 'removed',
    title: 'Footer: artwork credit line removed',
    ref: '535e379',
  },
  {
    date: '2026-10-20',
    kind: 'changed',
    title: 'Slides: owner’s layout changes, presenters’ materials, Golden Gate photos and centred text',
    ref: '9158185, 12a70fb, 0339fc1, 422cec4, da0a31b',
  },
  {
    date: '2026-10-20',
    kind: 'new',
    title: 'New agenda slides with uploads and YouTube; paper application form; Invite to apply',
    ref: 'd689c86',
  },
  {
    date: '2026-10-20',
    kind: 'changed',
    title: 'Site address is now www.bayareareferralpartners.com',
    ref: 'd4bdcd4',
  },
  {
    date: '2026-10-20',
    kind: 'new',
    title: 'Emails through Brevo',
    details: 'Welcome and onboarding, referral and one-on-one notices, guest thank-yous, meeting-day reminders and the weekly admin digest.',
    ref: '3c1490a',
  },
  {
    date: '2026-10-19',
    kind: 'new',
    title: 'Member profile photos',
    ref: 'e0196c1, 5468530',
  },
  {
    date: '2026-10-19',
    kind: 'data',
    title: 'Profile text for 25 members filled in from their public websites (empty fields only)',
  },
  {
    date: '2026-10-17',
    kind: 'changed',
    title: 'Home countdown card as a light see-through panel; Support in the main menu',
    ref: '2fb33ac',
  },
  {
    date: '2026-10-17',
    kind: 'new',
    title: 'Brighter bridge photo on Home and page titles; photos on directory cards; Support page',
    ref: '9e8ef81',
  },
  {
    date: '2026-10-17',
    kind: 'data',
    title: 'Real members imported from the members spreadsheet; sample members removed',
  },
  {
    date: '2026-10-16',
    kind: 'changed',
    title: 'Owner changes: Home and menu, Report Activity menu, one-on-one requests, referral dollar values, new colours, cancelled meetings, white slides',
    ref: 'd22ee9d',
  },
  {
    date: '2026-10-16',
    kind: 'changed',
    title: 'Named Bay Area Referral Partners, with the logo and the Golden Gate photo; separate Meetings and Events pages',
    ref: '66e094f',
  },
  {
    date: '2026-10-16',
    kind: 'new',
    title: 'One-page membership application, Bylaws & Procedures page, official agenda',
    ref: 'a81ba4c',
  },
  {
    date: '2026-10-16',
    kind: 'new',
    title: 'Member events calendar, speaker topics and the meeting slide deck',
    ref: '59b973d',
  },
  {
    date: '2026-10-16',
    kind: 'removed',
    title: 'Referral slips: temperature choice removed',
    ref: 'd44001d',
  },
  {
    date: '2026-10-16',
    kind: 'new',
    title: 'Referral slips, stats and leaderboard, Management list, directory downloads, weekly ask, open categories',
    ref: 'df0c490',
  },
  {
    date: '2026-10-15',
    kind: 'new',
    title: 'Website built and launched',
    details: 'Public pages, member login, directory, profiles, meetings and admin area. Colours, logo and meeting times set the same day.',
    ref: 'e708c01, 4e85356, 1d58a09, 1e71c29, 5de7431',
  },
];

/** Entries grouped by month (newest first), then by day, for the page. */
export function groupChangelog(entries: readonly ChangelogEntry[]) {
  const months: { key: string; days: { date: string; entries: ChangelogEntry[] }[] }[] = [];
  for (const e of entries) {
    const key = e.date.slice(0, 7);
    let month = months.find((m) => m.key === key);
    if (!month) months.push((month = { key, days: [] }));
    let day = month.days.find((d) => d.date === e.date);
    if (!day) month.days.push((day = { date: e.date, entries: [] }));
    day.entries.push(e);
  }
  return months;
}

const at = (date: string) => new Date(`${date}T12:00:00Z`);

/** "December 2026" for a YYYY-MM key. */
export const formatChangelogMonth = (key: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(at(`${key}-01`));

/** "Monday, Dec 7, 2026" for a YYYY-MM-DD date. */
export const formatChangelogDay = (date: string) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(at(date));
