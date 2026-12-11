// "How This Works" text for each Admin tab (owner, 2026-10-30): shown as a closed accordion under the page title.
// `summary` is the one-paragraph description under the tab menu; `steps` drop down under "Read more".
// One place to edit the wording. Keep each bullet short and plain.

export type AdminTab =
  | '/admin'
  | '/admin/guests'
  | '/admin/members'
  | '/admin/meetings'
  | '/admin/attendance'
  | '/admin/activity'
  | '/admin/champion'
  | '/admin/stats'
  | '/admin/report-cards'
  | '/admin/leadership'
  | '/admin/recap'
  | '/admin/management-recap'
  | '/admin/email'
  | '/admin/video-guides'
  | '/admin/materials'
  | '/admin/gallery'
  | '/admin/history'
  | '/admin/member-pages'
  | '/admin/changelog';

export type AdminHelp = { summary: string; steps: string[] };

export const adminHelp: Record<AdminTab, AdminHelp> = {
  '/admin': {
    summary:
      'What needs an admin now, pulled from every tab: attendance to take, recaps to send, guests to move along, applications to approve, open presentation slots and failed emails. Below it: the Zoom host button and a card for every admin tab.',
    steps: [
      'Items that Need Immediate Action: each line says what to do, where things stand (for guests, the stage they are at) and has a button to the tab that does it. Urgent items come first. A line disappears by itself once it is done.',
      'It checks: attendance and Zoom names for the last meeting, the Follow Up Email (never sent automatically) and the Management recap, the absence limit, attendance correction requests, every guest from Zoom link to approval, applications, onboarding, the next meeting’s Zoom link and presentation slots, and emails that failed this week.',
      'Zoom: shows the next meeting and its Zoom number. “Start meeting as host” opens Zoom as the host; the first manager in makes the others co-hosts.',
      'Admin tabs: a short description of every tab, with a button to open it.',
    ],
  },
  '/admin/guests': {
    summary:
      'Everyone on the way to membership, in one place: the guest invite requests with their steps, applications waiting for a decision, the visitor sign-in link for the Zoom chat, every guest invite request, new members’ onboarding and the category seats.',
    steps: [
      'Guest invite requests: every guest, newest first, one column per step (Accept or Reject, Zoom Link, Application Form, Background Check, Interviews, Voting, Membership Approval) with a progress bar. No email is ever sent by itself: each one asks you first in a pop-up, and an email you don’t send leaves a reminder (⏰) in its step. “Undo” moves a guest back one step; “Forward” opens the decision of the step they are on (nothing can be skipped). Email, phone, who invited them and the request date are under “Details” below the name.',
      '+ Add a guest (top of Guest invite requests): for someone who joined the Zoom with a friend’s link. Choose the step they are at (usually Send Application Form). No email is sent.',
      'Accept or Reject: check the membership rules and for a category conflict first. Accept then asks whether to email the Zoom link for the next meeting. Reject sends no email: their phone number shows with a reminder to call them, and “Undo reject” puts them back.',
      'Zoom Link: send the link (or “Not needed” if a friend sent it), then press First Zoom Done once they have joined a meeting.',
      'Application Form: Send Form (after a confirm). It shows when the form was sent and when it came back. A form filled in online is emailed to the Membership Committee as a PDF.',
      'Background Check: press the button to open the checklist. Look the applicant up online (each item has a “Look it up” link: website, LinkedIn, Google and Yelp reviews, the Better Business Bureau, the state business and license lookups), then tick each item you checked, with a note if you like. Your name and the time show beside it. Every item is optional (not every business has a Yelp page or a BBB listing): tick what you checked, at least one. Add your findings, then Approve or Disapprove and press Confirm. The Membership Committee’s voters take turns being in charge of the Background Checks, one month each, in alphabetical order; the name shows in the column and the pop-up. The Background Check and the Interviews both start as soon as the application form is back, and are worked at the same time.',
      'Interviews: press the button to open them. Choose up to three interviewers from the Management list. After each interview, press Interview Done, then Approve or Disapprove and Confirm, and add comments. Two interviews done and approved, together with an approved Background Check, move them on to Voting. The Interview Guidelines are linked beside each decision.',
      'Voting: press “Send Voting Invitation to the Membership Committee” and confirm in the pop-up: the three voters get an email asking them to vote. Each votes Approve or Disapprove, then Confirm my vote, and can change or take back their vote until it is decided. All three must approve; one Disapprove means they are not approved. A sub can vote in place of a voter who is away: open the vote, choose who you are voting for, then vote. Who votes and who subs is set on Admin → Management (“Votes on new members”). Approved moves them on to the Membership Approval; disapproved sends no email (a reminder to call them).',
      'Membership Approval: after the vote approves them, press “Approve membership” to make them a member. Then send the welcome (“membership approved”) email to them, and “Email all members” to welcome them. The next meeting’s slides welcome them with their photo and contact details, and the Team Leader gets a reminder the day before.',
      'Archive (under a guest’s name): puts a past guest away from the list. Archived guests are listed at the bottom, with “Bring back”.',
      'Pending applications: people who filled in the membership application. Read their answers and references, then Approve (they get the welcome email) or Decline.',
      'Visitor sign-in link: copy it and paste it in the Zoom chat during a meeting. Visitors who came without asking for an invite fill in their details, and they appear in Guest invite requests with First Zoom Done and “Signed in at the meeting”.',
      'Onboarding: who has finished their new-member onboarding, and “Sync newsletter list” to copy every approved member into the Brevo newsletter list.',
      'Category seats: how many members each profession may have (usually 1). Full categories show as taken on the Visit and Join pages.',
    ],
  },
  '/admin/members': {
    summary:
      "Open a member to edit their profile, contact phone, category, status, photo and logo, and to fix anything they filed. Every change you make to someone else's record is kept in the change history.",
    steps: [
      'Lists every member account. Open a member to change their profile, phone, category, status, photo and logo.',
      'From a member’s page you can also fix or delete the referrals, one-to-ones, events and gallery photos they filed.',
      'Only Viv, Ced, Rachanee and Shermaine can make someone an admin or remove the admin role. Nobody can change their own role.',
      'Admins can’t change a member’s sign-in email; members change it themselves in My profile.',
      'Every change you make to someone else’s record is saved in Change history.',
    ],
  },
  '/admin/meetings': {
    summary:
      'Open a meeting to change its date, time or Zoom link, and to revoke or assign the 5- and 10-minute presentation slots. Cancel a meeting for a holiday or hide one from the website; both can be undone here.',
    steps: [
      'Lists the upcoming group meetings (switch to past meetings at the top). Open one to change its date, time, title or Zoom link.',
      'Inside a meeting you can see RSVPs and revoke or assign the 5- and 10-minute presentation slots; the member is emailed when their slot changes.',
      'Cancel a meeting for a holiday (it stays listed, marked cancelled) or Hide it from the website. Restore or Show undoes it.',
      '“Add meetings for the next 12 months” adds a meeting every other Monday after the last one, with the same time and title. Add the Zoom links afterwards.',
      'Removing a meeting deletes it for good, with its RSVPs, attendance and slots. Use Cancel instead if you want it to stay listed.',
    ],
  },
  '/admin/attendance': {
    summary: 'Who was at each meeting, read from Zoom or taken by hand, with late arrivals, early leavers and who is near the absence limit.',
    steps: [
      'During the meeting, “Live attendance” at the top shows who has joined Zoom, who is late (after 8:30 AM) and who isn’t here yet, refreshed every 10 seconds. Link an unknown Zoom name to a member right there.',
      'Pick a meeting. Around noon Pacific on meeting days the site reads the Zoom participant list and marks members present, with join and leave times.',
      '“Needs review” lists Zoom names the site couldn’t match. Link each to a member (it remembers the name next time), mark it as a visitor, or ignore it.',
      'You can change anyone’s attendance by hand and save. “Sent a substitute” counts as present; “Excused” still counts as missed.',
      '“Left early” comes from Zoom, but Zoom isn’t always right: set it by hand when needed. “Excused – left early (emergency)” is for someone who told us about an emergency: they keep their 60-second infomercial at the next meeting.',
      'Members who left early (and weren’t excused) can’t do their 60-second infomercial at the next meeting. They are listed on the Overview and on Customize slides, with a PDF to download.',
      'Late = joined after 8:30 AM. Left early = left before the group meeting ended: the time someone pressed “Group meeting ended” on the slides (or typed under Members), otherwise 9:45 AM, or the Zoom end if the meeting ended earlier.',
      'Press “Group meeting ended” on the slides’ bottom bar when the group meeting ends, so members who stay until then aren’t marked Left early while Zoom stays open for the management meeting. It works only while the meeting is on.',
      'The absence limit is 2 missed meetings in 6 months. Members at the limit are listed at the top and on the Overview.',
      'Attendance correction requests: members asking to fix their attendance. Fix it in the table, then mark the request resolved.',
      'If Zoom isn’t connected, take attendance by hand; it counts the same.',
    ],
  },
  '/admin/activity': {
    summary:
      'Referral slips, one-to-ones and member events, newest first. Delete a duplicate or a mistake here; it is removed for everyone and from the stats.',
    steps: [
      'Every referral slip, one-to-one and member event, newest first.',
      'Delete a duplicate or a mistake here. It is removed for everyone and from the stats, leaderboard and BARP Champion points.',
      'To edit (rather than delete) something a member filed, open that member on the Members tab.',
      'Directory downloads: who downloaded the member directory, and when.',
    ],
  },
  '/admin/champion': {
    summary:
      'A BARP Champion at every meeting: the ranking of points earned since the previous meeting, the automatic pick, and where you confirm it or choose someone else with a reason. Lifetime points are shown too.',
    steps: [
      'Each meeting has its own champion (owner, 2026-11-23): points earned from the end of the previous meeting to the end of this one. Points reported during the meeting count.',
      'Points: 1 for each referral given, 1 for each one-to-one done (once per pair of members), 1 for attending the meeting, 1 for each visitor brought who attended and 1 for each closed business (to the member who gave the referral; the dollar value earns nothing extra). From January 2027 also 1 for a 5-minute presentation and 2 for a 10-minute presentation.',
      'To qualify, a member must attend the meeting (a substitute counts) once its attendance is taken. Ties go to more closed business (by value), then more referrals.',
      'The slide shows the leader live: press Refresh (or R) on the slides to include points reported during the meeting.',
      'After the meeting the top qualifying member is recorded automatically, once the attendance is in (or a day later). You can confirm the pick earlier or choose someone else with a reason.',
      'The champion gets a badge on their profile and directory card until the next meeting’s champion is recorded.',
      'Lifetime points keep adding up and never reset: see the Lifetime column, or choose “Lifetime points” in the meeting list.',
    ],
  },
  '/admin/report-cards': {
    summary:
      'A report card per member for each quarter, for coaching check-ins: attendance, lateness, one-to-ones, referrals, visitors and presentations, compared with the goals you set.',
    steps: [
      'Pick a quarter. The website started tracking in October 2026, so Q4 2026 is the first one.',
      'Set the group’s quarterly goals (one-to-ones, referrals, visitors, attendance %). Leave a goal blank for no goal. Goals apply to every quarter shown.',
      'Meetings count only once their attendance was taken, and only those after the member joined. “Left early” follows the corrections made on Attendance.',
      'Closed business shows as counts only, never dollars.',
      'Download one member’s card as a PDF from their row, or every card in one PDF.',
    ],
  },
  '/admin/stats': {
    summary:
      'Per-member counts for any period: one-to-ones, referrals, closed business and visitors. Admins only; members see the leaderboard and group totals.',
    steps: [
      'Per-member counts for the period you choose: one-to-ones, referrals given and received, closed business given and received with its dollar value, and visitors brought.',
      'Only admins see these numbers. Members see the leaderboard and group totals on their dashboard.',
      'A one-to-one counts for both members as soon as one of them reports it. Referrals and closed business count for the member who gave the referral.',
      'Sort by any column, and download the table as a CSV file for a spreadsheet.',
    ],
  },
  '/admin/leadership': {
    summary: 'The people listed here appear in the Management section of the About page and on the Management Team slide, in sort order.',
    steps: [
      'The people listed here show in the Management section of the About page and on the Management Team slide, in sort order.',
      'Add a person, give them a role (for example “Time Manager · Membership Committee”), link them to their member profile so their photo shows, and set the order.',
      'While the list is empty, the About page shows the original leadership text.',
    ],
  },
  '/admin/recap': {
    summary:
      "The email members and visitors get after a meeting: today's visitors, the slides and presentations, member events and who presents next. Check it here, then send it.",
    steps: [
      'The Follow Up Email is the email members and that meeting’s visitors get after each meeting. It is never sent automatically: you send it from this page.',
      'It welcomes the day’s visitors and thanks who invited them, links the slides and the presenters’ materials, lists member events and who presents next time.',
      'The preview below is built from the most recent meeting’s live data, exactly as members will see it (with your first name in the greeting).',
      'When it looks right, check the “Also send to” list (saved from last time; edit it and press Save list any time), press Send recap, then confirm. Each address gets it once per meeting; sending again only reaches new addresses.',
      'Tip: for a Zoom-only visitor to be listed and get the recap, mark them as a visitor on Attendance and fill in who invited them and their email (company and phone too if you have them) before you send.',
      'Visitors in this recap: everyone who asked to visit this meeting is listed automatically. Untick anyone who didn’t come and press Save visitors: they leave the recap, the thank-you to whoever invited them, and the email list.',
      'Your message at the bottom: an optional heading and message for this meeting’s recap, styled like the rest of the email (blank line = new paragraph, **two stars** = bold, addresses become links). Tick uploaded files to add a Download link for each, then press Save message; the preview updates.',
      'Files to download: upload forms or documents (PDF, Word, Excel, PowerPoint, images; up to 20 MB). Their links work for anyone who gets the recap, visitors included. Delete a file and its links stop working.',
      'Members can turn the recap off for themselves in My profile → Edit → Email notifications.',
    ],
  },
  '/admin/management-recap': {
    summary:
      "The attendance email the Management Team gets after each meeting, with the day's visitors and notes on what needs attention. Preview it and switch it on or off here.",
    steps: [
      'The Management recap goes to every admin (the Management Team) after each meeting, once that meeting’s attendance has been taken.',
      'It lists who was present, late, left early, sent a substitute or was absent, the day’s visitors and who invited them, and notes for the team: members at the absence limit, Zoom names still to review, applications and guests waiting, and open presentation slots.',
      'It is sent around noon Pacific after the Zoom attendance is read. If attendance hasn’t been taken by the next morning, it goes out then with a note to take it.',
      'The preview below is built from the most recent meeting’s live data. Nothing is sent from this page.',
      'Use the switch to turn the automatic Management recap off or on.',
    ],
  },
  '/admin/email': {
    summary:
      'Write your own email and send it to all members, the Management Team or only the members you pick. It looks like every other email from the site: logo, white card and teal button.',
    steps: [
      'Choose who gets it: All members, the Management Team (admins), or Only the members I pick (tick their names). You can also add extra email addresses, one per line.',
      'Write the subject, an optional title (the big heading inside the email; the subject is used when it is empty) and your message.',
      'In the message: leave an empty line between paragraphs. Start a line with “- ” for a bullet, “## ” for a small heading, and put **two stars** around words to make them bold. Web and email addresses become links by themselves.',
      'Optional button: its text and the web address it opens, for example the Events page or a sign-up form.',
      '“Hi {first name},” is added at the top for each person unless you untick it.',
      'The preview on the right updates as you type. Press Send me a test to get it in your own inbox first.',
      'It goes out from Bay Area Referral Partners and is signed “Warm regards, Bay Area Referral Partners”, so you don’t need to sign it yourself. Replies come to you.',
      'Press Send email, check the number of people, then Yes, send. Nothing is sent until you confirm.',
      'Sent emails lists everything sent from this tab, by whom and to how many. If some could not be delivered, press Try again; Use again copies an old email into the form.',
      'Your unsent draft is kept on this computer until you send it or press Clear.',
    ],
  },
  '/admin/video-guides': {
    summary: 'Short videos that walk through every admin tab, with captions for each step. Only admins and the Management Team can open this page.',
    steps: [
      'Watch the full Admin Guide, or pick the chapter for the tab you need. Each chapter is one to five minutes long.',
      'The videos press the real buttons, open the pop-ups and show each email the website sends, as the person receives it.',
      'Captions at the bottom of the screen explain each step.',
      'The videos were recorded on a private copy of the site with made-up sample members, so the names you see are not real.',
      'Members have their own videos under Support → Video Guides.',
    ],
  },
  '/admin/materials': {
    summary:
      'Every file, video and website link presenters added to their presentations, newest meeting first, with how much storage they use. The support team can upload a presentation for a member here.',
    steps: [
      'Every file, video and website link presenters added to their 5- and 10-minute presentations, newest meeting first.',
      'Space used shows how much of the free 1 GB file storage the uploaded files take. Videos and website links take no file storage.',
      'Delete old files here to free up space. Materials are added on each meeting’s Customize slides page.',
      'Upload for a presenter (Viv, Ced, Rachanee and Shermaine only): “Upload presentation” beside a member’s name adds their PDF, PowerPoint, image, YouTube video or website to their 5- or 10-minute presentation, for meetings from the last 30 days and the next 10 weeks. Remove something in the same pop-up.',
    ],
  },
  '/admin/gallery': {
    summary: 'Every photo members have uploaded, newest first. Fix a caption, move a photo to another album, or remove it.',
    steps: [
      'Every photo members uploaded, newest first. Only Viv, Ced, Rachanee and Shermaine see this tab.',
      'Fix a caption or date, move a photo to another album, or remove it.',
      'Members upload photos on the Gallery page. Changes you make are saved in Change history.',
    ],
  },
  '/admin/history': {
    summary:
      "Every change an admin makes to another member's profile, slots, events, photos or activity records: who, what, before and after. Below it, the Email Logs.",
    steps: [
      'Every change an admin made to another member’s profile, slots, events, photos or activity records: who made it, when, and what it was before and after.',
      'Only admins can see this list. Changes members make to their own data are not listed.',
      'Email Logs: the last 25 emails the site sent and whether they went out. Resend any that failed.',
    ],
  },
  '/admin/member-pages': {
    summary:
      'Every public page members made with their Tools: link pages and Google review pages. Open any page, and switch one off if it breaks the rules or someone reports it.',
    steps: [
      'Members make these pages in Tools and edit them from My profile → My pages. Each page uses the member’s own profile address, so it can’t take someone else’s.',
      'Switch off: the page shows “not found” until an admin switches it back on. The member sees it was switched off by an admin and can’t switch it back themselves.',
      'Admins can’t change what a page says; only the member can. Pages switch off by themselves when a member leaves the group.',
      'Visits and taps are counts only. Nothing about who visited is kept.',
    ],
  },
  '/admin/changelog': {
    summary: 'Every change made to the website, newest first, with the date it was made (Pacific time).',
    steps: [
      'Each change has a label: New, Changed, Fixed, Removed, or Data (a change to the records, such as a schedule loaded or a slip corrected, rather than to the site itself).',
      'Search by any word, or pick a label to see only those changes.',
      'A new entry is added with every change to the website. Only Viv, Ced, Rachanee and Shermaine see this tab.',
    ],
  },
};
