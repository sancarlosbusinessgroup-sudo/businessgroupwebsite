// Transactional email content. Pure functions (no I/O) so they are unit-tested.
// Each returns a subject plus HTML and plain-text bodies in the site's look (logo, brand colours).

import { INTERVIEW_GUIDELINES_PATH, site, slotTitles } from '../content';
import { ABSENCE_LIMIT } from '../zoom';

export type Email = { subject: string; html: string; text: string };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Link = [label: string, href: string];
type Item = { eyebrow?: string; title: string; lines: (string | Link)[]; links?: Link[] };
type Block =
  | { p: string }
  | { list: [string, string][] }
  | { quote: string }
  | { h: string }
  | { links: Link[] }
  | { item: Item }
  | { button: Link }
  /** Admin-written text (Email Blast): **bold**, web and email addresses become links, line breaks kept. */
  | { rich: string }
  | { bullets: string[] };

const linkHtml = ([label, href]: Link) => `<a href="${esc(href)}" style="color:#0c7b74;font-weight:700">${esc(label)}</a>`;
const linksHtml = (ls: Link[]) => ls.map(linkHtml).join(' &nbsp;·&nbsp; ');
const linksText = (ls: Link[]) => ls.map(([l, h]) => `${l}: ${h}`).join('\n');
/** A line inside an item: plain text, or a link (an address or website shows as itself in the plain-text email). */
const lineHtml = (l: string | Link) => (typeof l === 'string' ? esc(l) : linkHtml(l));
const lineText = (l: string | Link) => (typeof l === 'string' ? l : /^(mailto|tel):/.test(l[1]) || l[0] === l[1] ? l[0] : `${l[0]}: ${l[1]}`);

const URL_OR_EMAIL = /\b(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]|www\.[^\s<]+[^\s<.,;:!?)\]'"]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

/** Admin-written text as safe HTML: escaped first, then **bold**, links for addresses, and line breaks. */
export function richHtml(s: string): string {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(URL_OR_EMAIL, (m) => {
      const href = m.includes('@') && !m.includes('/') ? `mailto:${m}` : m.startsWith('www.') ? `https://${m}` : m;
      return `<a href="${href}" style="color:#0c7b74;font-weight:700">${m}</a>`;
    })
    .replace(/\n/g, '<br>');
}
const richText = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1');

/** Shared layout: logo header, white card, one call-to-action button, footer with the "why you got this" line. */
export function layout(o: {
  siteUrl: string;
  preheader: string;
  heading: string;
  blocks: Block[];
  cta?: { label: string; href: string };
  /** Who signs the email, after the button (Email Blast: the group's name). */
  signoff?: string;
  footer: string;
}): {
  html: string;
  text: string;
} {
  const body = o.blocks
    .map((b) => {
      if ('p' in b) return `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1c2e2e">${esc(b.p)}</p>`;
      if ('rich' in b) return `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1c2e2e">${richHtml(b.rich)}</p>`;
      if ('bullets' in b)
        return `<ul style="margin:0 0 14px;padding:0 0 0 22px;font-size:16px;line-height:1.55;color:#1c2e2e">${b.bullets
          .map((x) => `<li style="margin:0 0 6px">${richHtml(x)}</li>`)
          .join('')}</ul>`;
      if ('quote' in b)
        return `<p style="margin:0 0 14px;padding:12px 14px;border-left:4px solid #12a89d;background:#effbfc;font-size:15px;line-height:1.5;color:#1c2e2e">${esc(b.quote)}</p>`;
      if ('h' in b) return `<h2 style="margin:24px 0 10px;font-size:19px;line-height:1.3;color:#0c7b74">${esc(b.h)}</h2>`;
      if ('links' in b) return `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1c2e2e">${linksHtml(b.links)}</p>`;
      if ('button' in b)
        return `<p style="margin:4px 0 16px"><a href="${esc(b.button[1])}" style="display:inline-block;background:#0c7b74;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:10px 20px;border-radius:999px">${esc(b.button[0])}</a></p>`;
      if ('item' in b)
        return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px;width:100%;border-collapse:collapse"><tr><td style="border-left:4px solid #12a89d;padding:4px 0 4px 14px;font-size:15px;line-height:1.55;color:#1c2e2e">${
          b.item.eyebrow ? `<p style="margin:0;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#4f6464">${esc(b.item.eyebrow)}</p>` : ''
        }<p style="margin:2px 0 4px;font-size:17px;font-weight:700;color:#0b3b3b">${esc(b.item.title)}</p>${b.item.lines
          .map((l) => `<p style="margin:0 0 4px">${lineHtml(l)}</p>`)
          .join('')}${b.item.links?.length ? `<p style="margin:4px 0 0">${linksHtml(b.item.links)}</p>` : ''}</td></tr></table>`;
      return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px;width:100%;border-collapse:collapse">${b.list
        .map(
          ([k, v]) =>
            `<tr><td style="padding:6px 12px 6px 0;font-size:14px;color:#4f6464;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-size:15px;color:#1c2e2e">${esc(v)}</td></tr>`,
        )
        .join('')}</table>`;
    })
    .join('');
  const button = o.cta
    ? `<p style="margin:22px 0 6px"><a href="${esc(o.cta.href)}" style="display:inline-block;background:#0c7b74;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:12px 22px;border-radius:999px">${esc(o.cta.label)}</a></p>`
    : '';
  const signoff = o.signoff
    ? `<p style="margin:${o.cta ? '18px' : '4px'} 0 0;font-size:16px;line-height:1.55;color:#1c2e2e">Warm regards,<br><strong>${esc(o.signoff)}</strong></p>`
    : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.heading)}</title></head>
<body style="margin:0;padding:0;background:#f1fbfb;font-family:Arial,Helvetica,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(o.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1fbfb"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 0 16px"><a href="${esc(o.siteUrl)}" style="text-decoration:none;color:#0b3b3b;font-weight:700;font-size:18px"><img src="${esc(o.siteUrl)}/images/barp-logo-mark.png" width="40" height="40" alt="" style="vertical-align:middle;border:0;margin-right:8px">${esc(site.name)}</a></td></tr>
<tr><td style="background:#ffffff;border-top:4px solid #00c2cb;border-radius:12px;padding:26px 24px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;color:#0b3b3b">${esc(o.heading)}</h1>${body}${button}${signoff}
</td></tr>
<tr><td style="padding:16px 4px;font-size:12px;line-height:1.5;color:#4f6464">${esc(o.footer)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    o.heading,
    '',
    ...o.blocks.map((b) =>
      'p' in b
        ? b.p
        : 'rich' in b
          ? richText(b.rich)
          : 'bullets' in b
            ? b.bullets.map((x) => `• ${richText(x)}`).join('\n')
            : 'quote' in b
              ? `"${b.quote}"`
              : 'h' in b
                ? `\n${b.h.toUpperCase()}`
                : 'links' in b
                  ? linksText(b.links)
                  : 'button' in b
                    ? linksText([b.button])
                    : 'item' in b
                      ? [
                          ...(b.item.eyebrow ? [b.item.eyebrow] : []),
                          b.item.title,
                          ...b.item.lines.map(lineText),
                          ...(b.item.links ? [linksText(b.item.links)] : []),
                        ].join('\n')
                      : b.list.map(([k, v]) => `${k}: ${v}`).join('\n'),
    ),
    ...(o.cta ? ['', `${o.cta.label}: ${o.cta.href}`] : []),
    ...(o.signoff ? ['', 'Warm regards,', o.signoff] : []),
    '',
    '—',
    o.footer,
  ].join('\n');
  return { html, text };
}

const prefsFooter = (siteUrl: string) =>
  `You get this email as a member of ${site.name}. Change which emails you receive in My profile: ${siteUrl}/profile?tab=edit#email`;
const accountFooter = `You get this email because of your ${site.name} account.`;

/**
 * The "membership approved" email (owner, 2026-12-05: offered once a guest's membership is approved, after the vote). `newAccount`: the
 * site made their account at the vote (their application came on paper), so they first choose a password.
 */
export function welcomeEmail(o: { siteUrl: string; firstName: string; newAccount?: boolean }): Email {
  const subject = `Your membership is approved, ${o.firstName}!`;
  return {
    subject,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: o.newAccount
        ? 'You’re approved. Choose your password, then fill in your onboarding form.'
        : 'You’re approved. One short step left: your onboarding form.',
      heading: `Welcome aboard, ${o.firstName}!`,
      blocks: o.newAccount
        ? [
            { p: `The Membership Committee has approved your membership in ${site.name}. We’re glad to have you.` },
            {
              p: 'We made your member account with this email address. To log in the first time, choose your password: open the link below, enter this email address and follow the link we send you.',
            },
            {
              p: 'Then please complete your short onboarding form: confirm your details, add a photo and tell members how to refer you. It takes about five minutes.',
            },
          ]
        : [
            { p: `The Membership Committee has approved your membership in ${site.name}. We’re glad to have you.` },
            {
              p: 'Please complete your short onboarding form: confirm your details, add a photo and tell members how to refer you. It takes about five minutes.',
            },
            { p: `Log in with the email and password you used to apply. Forgot your password? Use “Forgot password” on the login page.` },
          ],
      cta: o.newAccount
        ? { label: 'Choose my password', href: `${o.siteUrl}/forgot-password` }
        : { label: 'Complete my onboarding', href: `${o.siteUrl}/onboarding` },
      footer: accountFooter,
    }),
  };
}

export function onboardingReminderEmail(o: { siteUrl: string; firstName: string }): Email {
  return {
    subject: 'Reminder: finish your onboarding',
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Your member profile helps everyone refer you.',
      heading: `${o.firstName}, your onboarding is almost done`,
      blocks: [{ p: 'Your profile is how members learn who to send your way. Please take five minutes to finish your onboarding form.' }],
      cta: { label: 'Finish onboarding', href: `${o.siteUrl}/onboarding` },
      footer: accountFooter,
    }),
  };
}

export function referralReceivedEmail(o: {
  siteUrl: string;
  toFirstName: string;
  fromName: string;
  prospect: string;
  phone?: string | null;
  email?: string | null;
  amount?: string | null;
  notes?: string | null;
  /** Filed afterwards from the Closed Businesses page: already closed business (owner, 2026-10-25). */
  closed?: boolean;
}): Email {
  const list: [string, string][] = [['Prospect', o.prospect]];
  if (o.phone) list.push(['Phone', o.phone]);
  if (o.email) list.push(['Email', o.email]);
  if (o.amount) list.push([o.closed ? 'Value' : 'Estimated value', o.amount]);
  if (o.closed) {
    return {
      subject: `Closed business recorded from ${o.fromName}: ${o.prospect}`,
      ...layout({
        siteUrl: o.siteUrl,
        // "No action needed" (Viv, 2026-12-04): members pressed Save on every slip, thinking they had to confirm it.
        preheader: `No action needed: ${o.fromName} recorded a referral that became business for you.`,
        heading: `Closed business recorded, ${o.toFirstName}`,
        blocks: [
          {
            p: `No action needed. ${o.fromName} filed a referral they passed you earlier. It is already closed business and already counts in the group’s totals.`,
          },
          { list },
          ...(o.notes ? [{ quote: o.notes }] : []),
          { p: 'Only if the value is not right, or this was not closed business: change it on the Closed Businesses page and press Update value.' },
        ],
        cta: { label: 'Open Closed Businesses', href: `${o.siteUrl}/closed-business` },
        footer: prefsFooter(o.siteUrl),
      }),
    };
  }
  return {
    subject: `New referral from ${o.fromName}: ${o.prospect}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.fromName} passed you a referral.`,
      heading: `You have a new referral, ${o.toFirstName}`,
      blocks: [
        { p: `${o.fromName} filed a referral slip for you.` },
        { list },
        ...(o.notes ? [{ quote: o.notes }] : []),
        { p: 'Reach out soon, then update the status so they know how it went.' },
      ],
      cta: { label: 'Open my referrals', href: `${o.siteUrl}/referrals` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

export function referralStatusEmail(o: {
  siteUrl: string;
  toFirstName: string;
  receiverName: string;
  prospect: string;
  status: string;
  amount?: string | null;
}): Email {
  return {
    subject: `Referral update: ${o.prospect} is now “${o.status}”`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.receiverName} updated your referral.`,
      heading: `Your referral was updated, ${o.toFirstName}`,
      blocks: [
        { p: `${o.receiverName} updated the referral you gave them.` },
        { list: [['Prospect', o.prospect], ['Status', o.status], ...(o.amount ? ([['Value', o.amount]] as [string, string][]) : [])] },
        ...(o.status === 'Closed business'
          ? [{ p: 'Congratulations: your referral turned into business! No action needed: it already counts in the group’s totals.' }]
          : []),
      ],
      cta: { label: 'See my referrals', href: `${o.siteUrl}/referrals` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

export function oneOnOneConfirmEmail(o: { siteUrl: string; toFirstName: string; reporterName: string; date: string }): Email {
  return {
    subject: `Please confirm your one-to-one with ${o.reporterName}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'One click to confirm.',
      heading: `Confirm your one-to-one, ${o.toFirstName}`,
      blocks: [{ p: `${o.reporterName} reported a one-to-one with you on ${o.date}. Please confirm it so it counts for both of you.` }],
      cta: { label: 'Confirm it', href: `${o.siteUrl}/one-on-ones` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

export function oneOnOneRequestEmail(o: {
  siteUrl: string;
  toFirstName: string;
  requesterName: string;
  business: string;
  date?: string | null;
  message?: string | null;
}): Email {
  return {
    subject: `${o.requesterName} would like a one-to-one`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Accept or decline on your One-to-ones page.',
      heading: `${o.requesterName} would like to meet, ${o.toFirstName}`,
      blocks: [
        { p: `${o.requesterName} (${o.business}) asked for a one-to-one with you${o.date ? ` and suggested ${o.date}` : ''}.` },
        ...(o.message ? [{ quote: o.message }] : []),
      ],
      cta: { label: 'Accept or decline', href: `${o.siteUrl}/one-on-ones` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

export function oneOnOneAnswerEmail(o: {
  siteUrl: string;
  toFirstName: string;
  inviteeName: string;
  accepted: boolean;
  /** The latest message the invitee sent with "Send a message" (owner, 2026-10-24). */
  message?: string | null;
}): Email {
  return {
    subject: o.accepted ? `${o.inviteeName} accepted your one-to-one request` : `${o.inviteeName} declined your one-to-one request`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: o.accepted ? 'Time to set a date.' : 'Maybe another time.',
      heading: o.accepted ? 'Your one-to-one is on' : 'One-to-one request declined',
      blocks: [
        {
          p: o.accepted
            ? `${o.inviteeName} accepted your request, ${o.toFirstName}. Reach out to set a time, then report it on the One-to-ones page once you’ve met.`
            : `${o.inviteeName} can’t meet right now, ${o.toFirstName}. There are plenty of other members to get to know.`,
        },
        ...(o.message ? [{ p: `Their message:` }, { quote: o.message }] : []),
      ],
      cta: { label: 'Open One-to-ones', href: `${o.siteUrl}/one-on-ones` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

/** The invitee pressed "Send a message" on a one-to-one request, e.g. to explain why they need to decline (owner, 2026-10-24). */
export function oneOnOneMessageEmail(o: { siteUrl: string; toFirstName: string; inviteeName: string; message: string }): Email {
  return {
    subject: `${o.inviteeName} sent you a message about your one-to-one request`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `A note from ${o.inviteeName} about your request.`,
      heading: `A message from ${o.inviteeName}`,
      blocks: [{ p: `${o.inviteeName} replied to your one-to-one request, ${o.toFirstName}:` }, { quote: o.message }],
      cta: { label: 'Open One-to-ones', href: `${o.siteUrl}/one-on-ones` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

/** `invitedBy`: a member filled in the request for this guest (owner, 2026-10-30). */
export function guestThanksEmail(o: { siteUrl: string; firstName: string; meeting?: string | null; invitedBy?: string | null }): Email {
  const when = o.meeting ? ` on ${o.meeting}` : '';
  return {
    subject: o.invitedBy ? `${o.invitedBy} invited you to visit ${site.name}` : `Thanks for your interest in ${site.name}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: o.invitedBy ? 'You’re invited as a guest.' : 'We’ve got your request.',
      heading: o.invitedBy ? `You’re invited, ${o.firstName}!` : `Thanks, ${o.firstName}!`,
      blocks: [
        {
          p: o.invitedBy
            ? `${o.invitedBy} invited you to visit ${site.name} as their guest${when}. A member of our team will send you the Zoom link before the meeting.`
            : `We’ve received your request to visit ${site.name}${when}. A member of our team will send you the Zoom link before the meeting.`,
        },
        {
          p: `We meet ${site.meetingCadence.toLowerCase()} at ${site.meetingTime} PT. Come ready with a 60-second introduction: your name, your business and who you help.`,
        },
      ],
      cta: { label: 'What to expect', href: `${o.siteUrl}/visit` },
      footer: o.invitedBy
        ? `You get this email because ${o.invitedBy}, a ${site.name} member, invited you.`
        : `You get this email because you asked to visit ${site.name}.`,
    }),
  };
}

export function guestNoticeEmail(o: {
  siteUrl: string;
  toFirstName: string;
  forAdmins: boolean;
  guestName: string;
  guestEmail: string;
  business?: string | null;
  /** Admins only: what the guest does, to check for a category overlap with a member. */
  businessDescription?: string | null;
  invitedBy?: string | null;
  meeting?: string | null;
}): Email {
  const list: [string, string][] = [
    ['Name', o.guestName],
    ['Email', o.guestEmail],
  ];
  if (o.business) list.push(['Business', o.business]);
  if (o.forAdmins && o.businessDescription) list.push(['About their business', o.businessDescription]);
  if (o.invitedBy) list.push(['Invited by', o.invitedBy]);
  if (o.meeting) list.push(['Meeting', o.meeting]);
  return {
    subject: o.forAdmins ? `New guest request: ${o.guestName}` : `Your guest ${o.guestName} asked to visit`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: o.forAdmins ? 'Send them the Zoom link.' : 'Say hello before the meeting.',
      heading: o.forAdmins ? 'New guest request' : `Your guest is coming, ${o.toFirstName}`,
      blocks: [
        {
          p: o.forAdmins
            ? 'Someone asked to visit a meeting. Check that their business doesn’t overlap with a member’s category, then send them the Zoom link and mark them “Visited” on the Admin page after the meeting.'
            : `${o.guestName} used your invite to request a visit. A quick hello before the meeting goes a long way.`,
        },
        { list },
      ],
      cta: o.forAdmins ? { label: 'Open Admin', href: `${o.siteUrl}/admin` } : { label: 'See my guests', href: `${o.siteUrl}/dashboard#invite` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

export function meetingReminderEmail(o: {
  siteUrl: string;
  firstName: string;
  when: string;
  title: string;
  joinUrl?: string | null;
  five?: string | null;
  ten?: string | null;
}): Email {
  const list: [string, string][] = [['When', o.when]];
  list.push([slotTitles.education, o.five ?? 'Open']);
  list.push([slotTitles.presentation, o.ten ?? 'Open']);
  return {
    subject: `Today: ${o.title}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `See you at ${o.when}.`,
      heading: `See you this morning, ${o.firstName}`,
      blocks: [
        { list },
        {
          p: 'Have your 60-second infomercial ready: referrals, one-to-ones, closed business, thank-yous, testimonials and leads. Open networking starts at 8:15 AM; we call the meeting to order at 8:30 AM sharp.',
        },
        ...(o.joinUrl ? [{ p: `Zoom link: ${o.joinUrl}` }] : []),
      ],
      cta: o.joinUrl ? { label: 'Join on Zoom', href: o.joinUrl } : { label: 'Open Meetings', href: `${o.siteUrl}/meetings` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

/**
 * Sent by the daily job to each presenter PRESENTER_REMINDER_DAYS before their meeting (once per meeting and slot):
 * a reminder to prepare, with the topic they saved (or a nudge to add one) and where to upload materials.
 */
/** Days before the meeting that presenters get their reminder (owner 2026-11-23: 7, was 5). */
export const PRESENTER_REMINDER_DAYS = 7;

export function presentationReminderEmail(o: {
  siteUrl: string;
  firstName: string;
  slot: 'education' | 'presentation';
  when: string;
  title: string;
  topic?: string | null;
}): Email {
  const slotTitle = slotTitles[o.slot];
  const minutes = o.slot === 'education' ? '5 minutes' : '10 minutes';
  return {
    subject: `Your ${slotTitle} is in ${PRESENTER_REMINDER_DAYS} days: ${o.when}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `Time to prepare your ${minutes} for ${o.title}.`,
      heading: `${o.firstName}, you're presenting on ${o.when}`,
      blocks: [
        {
          p: `A friendly reminder: you have the ${slotTitle} at ${o.title}, in ${PRESENTER_REMINDER_DAYS} days. Now is a good time to prepare your ${minutes}.`,
        },
        {
          list: [
            ['Meeting', `${o.title}, ${o.when}`],
            ['Your slot', slotTitle],
            ['Topic', o.topic ?? 'Not added yet'],
          ],
        },
        {
          p: o.topic
            ? 'Keep your talk to the time allotted, and think about what members should listen for so they can refer you better.'
            : 'Please add your topic on the Meetings page so it can appear in the meeting reminder, on the slides and in the recap.',
        },
        {
          p: 'If you want to show slides, a PDF, a PowerPoint, an image, a video or a website during your presentation, add it under your slot on the Meetings page, or under My Presentations in your profile, before the meeting starts. Your presentation slide in the meeting slides gets an “Open in a new tab” button for it, so you can open it while you present.',
        },
      ],
      cta: { label: o.topic ? 'Open Meetings' : 'Add your topic', href: `${o.siteUrl}/meetings` },
      footer: accountFooter,
    }),
  };
}

/** A presenter added their own material for their slot (owner, 2026-11-07): admins are told, so nothing surprises them. */
export function presenterMaterialEmail(o: {
  siteUrl: string;
  toFirstName: string;
  presenter: string;
  slot: 'education' | 'presentation';
  when: string;
  what: string;
  title?: string | null;
  setupUrl: string;
}): Email {
  const slotTitle = slotTitles[o.slot];
  return {
    subject: `${o.presenter} added a ${o.what} for their ${slotTitle}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `It opens in a new tab from their presentation slide, ${o.when}.`,
      heading: 'New presentation material',
      blocks: [
        {
          p: `Hi ${o.toFirstName}, ${o.presenter} added material for their presentation. Their presentation slide shows an “Open in a new tab” button for it.`,
        },
        {
          list: [
            ['Presenter', o.presenter],
            ['Slot', slotTitle],
            ['Meeting', o.when],
            ['Added', o.title ? `${o.what}: ${o.title}` : o.what],
          ],
        },
        { p: 'You can check it, move it or remove it in Customize slides.' },
      ],
      cta: { label: 'Open Customize slides', href: o.setupUrl },
      footer: accountFooter,
    }),
  };
}

/** Admin "Send Zoom link" on the guest list: the meeting's Zoom link for someone who requested an invite. */
export function guestZoomLinkEmail(o: { siteUrl: string; firstName: string; when: string; joinUrl: string; passcode?: string | null }): Email {
  return {
    subject: `Your Zoom link for ${site.name}, ${o.when}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Here is your link to join us as a guest.',
      heading: `See you soon, ${o.firstName}!`,
      blocks: [
        { p: `Here is your link to join ${site.name} as our guest.` },
        { list: [['When', o.when], ...(o.passcode ? ([['Passcode', o.passcode]] as [string, string][]) : [])] },
        {
          p: 'Please join a few minutes early with your camera on, and come ready with a 60-second introduction: your name, your business and who you help.',
        },
        { links: [['What to expect at the meeting', `${o.siteUrl}/visit`]] },
      ],
      cta: { label: 'Join on Zoom', href: o.joinUrl },
      footer: `You get this email because you asked to visit ${site.name}.`,
    }),
  };
}

/**
 * A guest's visit request was declined and the admin chose "Send the email" (owner, 2026-11-24). Kind and brief: the
 * Membership Committee prefers to phone, so this is only for when a call isn't possible.
 */
export function guestDeclinedEmail(o: { siteUrl: string; firstName: string }): Email {
  return {
    subject: `Your request to visit ${site.name}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Thank you for your interest in our group.',
      heading: `Thank you, ${o.firstName}`,
      blocks: [
        { p: `Thank you for your interest in visiting ${site.name}. We keep one member per business category so our members never compete for referrals.` },
        {
          p: 'After looking at the categories in our group, we don’t think it would be a good fit for you to visit right now. We truly appreciate you thinking of us, and we wish you every success with your business.',
        },
      ],
      footer: `You get this email because you asked to visit ${site.name}.`,
    }),
  };
}

/** A member tagged you in a gallery photo (owner, 2026-11-24): it goes live only after everyone tagged approves. */
export function galleryTagEmail(o: { siteUrl: string; toFirstName: string; uploaderName: string; caption: string }): Email {
  return {
    subject: `${o.uploaderName} tagged you in a photo`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Approve it or say no before it appears in the gallery.',
      heading: `You’re in a photo, ${o.toFirstName}`,
      blocks: [
        { p: `${o.uploaderName} uploaded a photo to the ${site.name} gallery and tagged you in it:` },
        { quote: o.caption },
        { p: 'The photo appears on the website only after everyone tagged in it approves. If you say no, it stays hidden.' },
      ],
      cta: { label: 'Approve or decline', href: `${o.siteUrl}/gallery#tagged` },
      footer: accountFooter,
    }),
  };
}

/** The uploader hears how the tags on their photo turned out (owner, 2026-11-24). */
export function galleryTagOutcomeEmail(o: { siteUrl: string; toFirstName: string; caption: string; live: boolean; declinedBy?: string | null }): Email {
  return {
    subject: o.live ? 'Your photo is in the gallery' : 'Your photo won’t be shown',
    ...layout({
      siteUrl: o.siteUrl,
      preheader: o.live ? 'Everyone you tagged approved it.' : 'Someone you tagged said no.',
      heading: o.live ? `Your photo is live, ${o.toFirstName}` : `About your photo, ${o.toFirstName}`,
      blocks: [
        { quote: o.caption },
        {
          p: o.live
            ? 'Everyone you tagged approved it, so it now shows in the gallery and on their profiles.'
            : `${o.declinedBy ?? 'Someone you tagged'} would rather not appear in this photo, so it stays hidden. You can delete it, or upload another one.`,
        },
      ],
      cta: { label: 'Open the gallery', href: `${o.siteUrl}/gallery` },
      footer: accountFooter,
    }),
  };
}

/** An admin gave the member a presentation slot (owner, 2026-10-27). */
export function slotAssignedEmail(o: { siteUrl: string; firstName: string; slot: keyof typeof slotTitles; when: string; topic?: string | null }): Email {
  const title = slotTitles[o.slot];
  return {
    subject: `You’re presenting: ${title}, ${o.when}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `An admin signed you up for the ${title} slot.`,
      heading: `You’re on, ${o.firstName}!`,
      blocks: [
        { p: `An admin has signed you up for the ${title} at the ${site.name} meeting.` },
        { list: [['When', o.when], ['Slot', title], ...(o.topic ? ([['Topic', o.topic]] as [string, string][]) : [])] },
        { p: 'You can add or change your topic on the Meetings page so it shows on the slides. If this doesn’t work for you, reply to let an admin know.' },
      ],
      cta: { label: 'See the meeting', href: `${o.siteUrl}/meetings` },
      footer: accountFooter,
    }),
  };
}

/** An admin took the member off a presentation slot (owner, 2026-10-27). */
export function slotRevokedEmail(o: { siteUrl: string; firstName: string; slot: keyof typeof slotTitles; when: string }): Email {
  const title = slotTitles[o.slot];
  return {
    subject: `Change to your ${title} slot, ${o.when}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `Your ${title} slot was released by an admin.`,
      heading: `Hi ${o.firstName},`,
      blocks: [
        { p: `An admin has released your ${title} slot for the ${site.name} meeting on ${o.when}.` },
        { p: 'If that’s a surprise, reply to this email and an admin will sort it out. You’re welcome to claim another open slot on the Meetings page.' },
      ],
      cta: { label: 'See open slots', href: `${o.siteUrl}/meetings` },
      footer: accountFooter,
    }),
  };
}

export function visitorFollowupEmail(o: { siteUrl: string; firstName: string }): Email {
  return {
    subject: `Thanks for visiting ${site.name}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'We hope you enjoyed the meeting.',
      heading: `Thanks for joining us, ${o.firstName}!`,
      blocks: [
        { p: "It was great to have you at our meeting. It's one business profession per person." },
        { p: 'If it felt like a good fit, the next step is a short application. The Membership Committee will be in touch about one-to-ones.' },
      ],
      cta: { label: 'Apply to join', href: `${o.siteUrl}/join` },
      footer: `You get this email because you visited ${site.name}.`,
    }),
  };
}

/** Guest follow-up survey (owner meeting 2026-10-30): sent with the visitor follow-up, on top of it. */
export function guestSurveyEmail(o: { siteUrl: string; firstName: string; link: string }): Email {
  return {
    subject: `Quick question about your visit to ${site.name}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Five short questions, about a minute.',
      heading: `How was the meeting, ${o.firstName}?`,
      blocks: [
        { p: 'We’d love to hear what you thought. It’s five short questions and takes about a minute.' },
        { p: 'Are you coming back? Interested in joining? What was most interesting? Who would you like a one-to-one with?' },
      ],
      cta: { label: 'Answer the survey', href: o.link },
      footer: `You get this email because you visited ${site.name}.`,
    }),
  };
}

const answerLabel = (v: string | null) => (v === 'yes' ? 'Yes' : v === 'maybe' ? 'Maybe' : v === 'no' ? 'No' : '—');

/** A guest answered the survey: to admins and the member who invited them. */
export function guestSurveyAnswerEmail(o: {
  siteUrl: string;
  toFirstName: string;
  guestName: string;
  guestBusiness: string | null;
  comingBack: string | null;
  interestedInJoining: string | null;
  mostInteresting: string | null;
  oneOnOneWith: string | null;
  comments: string | null;
}): Email {
  const list: [string, string][] = [
    ['Coming back?', answerLabel(o.comingBack)],
    ['Interested in joining?', answerLabel(o.interestedInJoining)],
    ['Most interesting part', o.mostInteresting || '—'],
    ['Would like a one-to-one with', o.oneOnOneWith || '—'],
  ];
  if (o.comments) list.push(['Anything else', o.comments]);
  return {
    subject: `Survey answers from ${o.guestName}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.guestName} answered the visitor survey.`,
      heading: `${o.guestName} answered the visitor survey`,
      blocks: [{ p: `Hi ${o.toFirstName}, here is what ${o.guestName}${o.guestBusiness ? ` (${o.guestBusiness})` : ''} said about the meeting.` }, { list }],
      cta: { label: 'Open the guest list', href: `${o.siteUrl}/admin#guests` },
      footer: `You get this email because you are an admin of ${site.name} or invited this guest.`,
    }),
  };
}

export function memberFollowupEmail(o: { siteUrl: string; toFirstName: string; guests: string[] }): Email {
  return {
    subject: o.guests.length === 1 ? `Follow up with your guest ${o.guests[0]}` : `Follow up with your ${o.guests.length} guests`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'A quick thank-you keeps the momentum going.',
      heading: `Thanks for bringing visitors, ${o.toFirstName}`,
      blocks: [
        { p: `Your guest${o.guests.length === 1 ? '' : 's'} visited yesterday: ${o.guests.join(', ')}.` },
        { p: 'A quick thank-you call or note today goes a long way, and you can share the application link if it felt like a fit.' },
      ],
      cta: { label: 'See my guests', href: `${o.siteUrl}/dashboard#invite` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

export function adminDigestEmail(o: {
  siteUrl: string;
  firstName: string;
  week: string;
  pending: number;
  guests: number;
  referrals: number;
  oneOnOnes: number;
  closedDeals: number;
  closedAmount: string;
  nextMeeting?: string | null;
  openSlots?: string | null;
}): Email {
  return {
    subject: `Weekly digest: ${o.week}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.referrals} referrals, ${o.oneOnOnes} one-to-ones, ${o.pending} pending applicants.`,
      heading: `This week at ${site.name}`,
      blocks: [
        {
          list: [
            ['Pending applicants', String(o.pending)],
            ['New guest requests', String(o.guests)],
            ['Referrals filed', String(o.referrals)],
            ['One-to-ones confirmed', String(o.oneOnOnes)],
            ['Closed business', `${o.closedDeals} (${o.closedAmount})`],
            ...(o.nextMeeting ? ([['Next meeting', o.nextMeeting]] as [string, string][]) : []),
            ...(o.openSlots ? ([['Open speaker slots', o.openSlots]] as [string, string][]) : []),
          ],
        },
      ],
      cta: { label: 'Open Admin', href: `${o.siteUrl}/admin` },
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

export function applyInviteEmail(o: { siteUrl: string; firstName: string; link: string; due?: string | null }): Email {
  return {
    subject: `You're invited to apply to ${site.name}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Your membership application form is ready.',
      heading: `${o.firstName}, you're invited to apply`,
      blocks: [
        { p: `Thank you for visiting ${site.name}. The Membership Committee would love to have you apply for membership.` },
        {
          p: 'The membership application form takes about 10 minutes. You will need two business references, and you will be asked to agree to our terms, so please read the Bylaws and Procedures first.',
        },
        ...(o.due ? [{ rich: `Please send it back by **${o.due}** (30 days from today).` }] : []),
        { p: 'Next, you will have one-to-ones with three members of our Membership Committee, who then review your application.' },
      ],
      cta: { label: 'Open the membership form', href: o.link },
      footer: `You get this email because you visited ${site.name}.`,
    }),
  };
}

/** Monday reminder while a guest's application form is not back and its 30 days are not over (owner, 2026-12-05). */
export function applyReminderEmail(o: { siteUrl: string; firstName: string; link: string; due: string }): Email {
  return {
    subject: `Reminder: your ${site.name} application form`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `Please send it back by ${o.due}.`,
      heading: `${o.firstName}, your application form is waiting`,
      blocks: [
        { p: `Just a friendly reminder: the Membership Committee is looking forward to your membership application for ${site.name}.` },
        { rich: `Please fill it in and send it back by **${o.due}**. It takes about 10 minutes, and you will need two business references.` },
        { p: 'Already sent it, or have a question? Just reply to this email.' },
      ],
      cta: { label: 'Open the membership form', href: o.link },
      footer: `You get this email because you were invited to apply to ${site.name}. Reminders stop when your form comes back or after ${o.due}.`,
    }),
  };
}

/** Sent to the guest when their application form is marked as received (after a confirm; owner, 2026-12-05). */
export function applicationReceivedEmail(o: { siteUrl: string; firstName: string }): Email {
  return {
    subject: `We received your ${site.name} application`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Next: interviews with three members of Management.',
      heading: `Thank you, ${o.firstName}!`,
      blocks: [
        { p: `We received your membership application for ${site.name}. Thank you for taking the time.` },
        {
          p: 'Next, three members of our Management team will each have a short interview with you. We will be in touch to set the times. After the interviews, the Membership Committee holds its final vote and lets you know.',
        },
      ],
      footer: `You get this email because you applied to ${site.name}.`,
    }),
  };
}

/**
 * The Membership Committee's update when a guest moves on a step (owner, 2026-12-05: only the committee gets these, and
 * the guest gets their own emails).
 */
export function guestStepUpdateEmail(o: {
  siteUrl: string;
  toFirstName: string;
  guestName: string;
  business?: string | null;
  /** What happened, as a sentence: "Accepted. The Zoom link email was not sent yet." */
  update: string;
  /** The step they are on now: "Application Form". */
  step: string;
  by?: string | null;
}): Email {
  const list: [string, string][] = [['Guest', o.guestName]];
  if (o.business) list.push(['Business', o.business]);
  list.push(['Now at', o.step]);
  if (o.by) list.push(['By', o.by]);
  return {
    subject: `Guest update: ${o.guestName}, ${o.step}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: o.update,
      heading: `${o.guestName}: ${o.step}`,
      blocks: [
        { p: `Hi ${o.toFirstName}, here is an update on a guest for the Membership Committee.` },
        { p: o.update },
        { list },
        // Owner, 2026-12-08: notices about interviews link to the Interview Guidelines.
        ...(/interview/i.test(`${o.step} ${o.update}`)
          ? [{ links: [['Interview Guidelines: what to look for', `${o.siteUrl}${INTERVIEW_GUIDELINES_PATH}`]] as Link[] }]
          : []),
      ],
      cta: { label: 'Open Guest Invites & Applications', href: `${o.siteUrl}/admin/guests` },
      footer: `You get this email because you are on the ${site.name} Membership Committee or get its guest updates.`,
    }),
  };
}

/**
 * "Send Voting Invitation" (owner, 2026-12-09; to the Membership Committee's voters since 2026-12-11): a guest is up for the vote.
 * Everyone on the Management list who votes gets it, after an admin confirms.
 */
export function votingInvitationEmail(o: {
  siteUrl: string;
  toFirstName: string;
  guestName: string;
  business?: string | null;
  by?: string | null;
  /** How many people vote (the Membership Committee's voters, owner 2026-12-11). */
  voters: number;
  /** Who can vote in place of a voter who is away. */
  subs?: string[];
}): Email {
  const list: [string, string][] = [['Guest', o.guestName]];
  if (o.business) list.push(['Business', o.business]);
  if (o.by) list.push(['Sent by', o.by]);
  const subs = o.subs?.length ? o.subs.join(', ') : null;
  return {
    subject: `Please vote: ${o.guestName} for membership`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.guestName} passed the Background Check and the interviews and is up for your vote.`,
      heading: `Your vote: ${o.guestName}`,
      blocks: [
        { p: `Hi ${o.toFirstName}, ${o.guestName} passed the Background Check and the interviews and is up for the Membership Committee’s vote.` },
        { list },
        {
          p: `Please log in and vote Approve or Disapprove in the Voting column of Guest Invites & Applications. All ${o.voters} voters must approve; one Disapprove means they are not approved. You can change your vote until it is decided.`,
        },
        ...(subs ? [{ p: `Away? Ask one of the subs (${subs}) to vote in your place. They choose your name when they vote.` }] : []),
      ],
      cta: { label: 'Vote now', href: `${o.siteUrl}/admin/guests` },
      footer: `You get this email because you vote on new members for the ${site.name} Membership Committee.`,
    }),
  };
}

export type RecapVisitor = { name: string; business?: string | null; email?: string | null; website?: string | null; phone?: string | null };
export type RecapTalk = { name: string; business?: string | null; topic?: string | null; description?: string | null; materials?: Link[] };
export type RecapEvent = { when: string; title: string; href: string; where?: string | null };

/** "A", "A & B", "A, B & C". */
const andList = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} & ${xs[xs.length - 1]}`);
/** "Company, Person" the way the group writes presenters (just the person when there is no company). */
export const companyAndPerson = (name: string, business?: string | null) => (business ? `${business}, ${name}` : name);

/**
 * Sent to every member after a meeting ends, in the group's own recap order: today's visitors and who invited them,
 * the slides and reporting links, today's presentations with their materials, member events, next meeting presenters.
 */
export function meetingRecapEmail(o: {
  siteUrl: string;
  firstName: string;
  meetingTitle: string;
  slidesHref: string;
  visitors: RecapVisitor[];
  inviters: string[];
  five?: RecapTalk | null;
  ten?: RecapTalk | null;
  events: RecapEvent[];
  next?: { date: string; location: string; five?: string | null; ten?: string | null } | null;
  /** The admin's own message at the bottom, with download links (owner, 2026-12-08). */
  closing?: { title: string | null; paragraphs: string[]; files: Link[] } | null;
}): Email {
  const blocks: Block[] = [];
  if (o.visitors.length) {
    blocks.push({ h: 'Please take a moment to welcome today’s visitors!' });
    for (const v of o.visitors) {
      const lines: (string | Link)[] = [];
      if (v.business) lines.push(v.business);
      if (v.email) lines.push([v.email, `mailto:${v.email}`]);
      if (v.website) lines.push([v.website, v.website]);
      if (v.phone) lines.push([v.phone, `tel:${v.phone.replace(/[^0-9+]/g, '')}`]);
      blocks.push({ item: { title: v.name, lines } });
    }
    if (o.inviters.length) blocks.push({ p: `Thanks to ${andList(o.inviters)} for inviting our guest${o.visitors.length > 1 ? 's' : ''}!` });
  }
  blocks.push({
    p: 'Here are the resources and presentations we had, and other items we discussed this morning. Remember, there may be links in the presentations that could be helpful to you as well.',
  });
  blocks.push({ links: [['Main meeting presentation', o.slidesHref]] });
  blocks.push({ h: 'Please report your networking activity' });
  blocks.push({ p: 'Passed a referral or had a one-to-one? It takes under a minute, and it feeds the leaderboard and group totals we show at each meeting.' });
  blocks.push({ button: ['Report my activity', `${o.siteUrl}/dashboard`] });
  blocks.push({
    links: [
      ['Report a referral', `${o.siteUrl}/referrals`],
      ['Report a one-to-one', `${o.siteUrl}/one-on-ones`],
      ['Help & how-to', `${o.siteUrl}/support`],
    ],
  });
  const talk = (eyebrow: string, t: RecapTalk): Block => ({
    item: {
      eyebrow,
      title: companyAndPerson(t.name, t.business),
      lines: [...(t.topic ? [t.topic] : []), ...(t.description ? [t.description] : [])],
      links: t.materials?.length ? t.materials : undefined,
    },
  });
  if (o.five || o.ten) {
    blocks.push({ h: 'Today’s presentations' });
    if (o.five) blocks.push(talk('5-Minute Education', o.five));
    if (o.ten) blocks.push(talk('10-Minute Presentation', o.ten));
  }
  blocks.push({ h: 'Please be sure to support our member-hosted events' });
  for (const e of o.events) blocks.push({ item: { eyebrow: e.when, title: e.title, lines: e.where ? [e.where] : [], links: [['Details', e.href]] } });
  if (!o.events.length) blocks.push({ p: 'No member events are on the calendar for the next two weeks yet.' });
  blocks.push({
    links: [
      ['See all member events', `${o.siteUrl}/events`],
      ['Post your own event', `${o.siteUrl}/events/new`],
    ],
  });
  if (o.next) {
    const open = 'No one yet… Maybe YOU?';
    blocks.push({ h: `Next meeting presenters on ${o.next.date}` });
    blocks.push({
      list: [
        ['Location', o.next.location],
        ['5-Minute Educator', o.next.five ?? open],
        ['10-Minute Presenter', o.next.ten ?? open],
      ],
    });
    // "Claim a spot for future presentations" button removed for now (owner, 2026-11-10); she decides in 2027 whether
    // to bring it back: blocks.push({ button: ['Claim a spot for future presentations', `${o.siteUrl}/meetings`] });
  }
  // "Is your profile pulling its weight?" section removed (owner, 2026-11-10).
  // Owner, 2026-12-08: the admin's own message, styled like the other sections, with download links for uploaded forms.
  if (o.closing && (o.closing.paragraphs.length || o.closing.files.length)) {
    if (o.closing.title) blocks.push({ h: o.closing.title });
    for (const p of o.closing.paragraphs) blocks.push({ rich: p });
    for (const [label, href] of o.closing.files) blocks.push({ item: { title: label, lines: [], links: [['Download', href]] } });
  }
  blocks.push({ p: 'Go make it a great week. See you next meeting!' });
  return {
    subject: `Meeting recap: ${o.meetingTitle}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: o.visitors.length
        ? 'Welcome today’s visitors, plus the slides, presentations, member events and who’s up next.'
        : 'Slides, presentations, member events and who’s up next.',
      heading: o.firstName ? `Thanks for coming, ${o.firstName}!` : 'Thanks for coming!',
      blocks,
      footer: prefsFooter(o.siteUrl),
    }),
  };
}

/** To admins when a member deletes their own account (owner, 2026-10-23). */
export function accountDeletedEmail(o: { siteUrl: string; toFirstName: string; name: string; business: string }): Email {
  return {
    subject: `${o.name} deleted their member account`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.name} (${o.business}) is no longer a member on the website.`,
      heading: `${o.name} deleted their account`,
      blocks: [
        { p: `Hi ${o.toFirstName}, ${o.name} (${o.business}) deleted their account on the website today. Their profile, photo and contact details are gone.` },
        {
          p: 'Referral slips and one-to-ones they shared with other members are kept and now show as "Former member". If they were on the Management list or held a presentation slot, please update those.',
        },
      ],
      cta: { label: 'Open Admin', href: `${o.siteUrl}/admin` },
      footer: accountFooter,
    }),
  };
}

/** The code a member types on My profile to confirm a new login email (owner, 2026-10-27). The code is not in the subject. */
export function emailChangeCodeEmail(o: { siteUrl: string; firstName: string; code: string }): Email {
  return {
    subject: `Confirm your new email for ${site.name}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Your code to confirm this email address. It works for 15 minutes.',
      heading: 'Confirm your new email',
      blocks: [
        { p: `Hi ${o.firstName}, you asked to use this address to log in to ${site.name}. Type this code on My profile to confirm it:` },
        { h: o.code },
        { p: 'The code works for 15 minutes. If you didn’t ask for this, ignore this email: nothing changes.' },
      ],
      footer: accountFooter,
    }),
  };
}

/** Sent to the old address once the login email has changed, so the member knows if it wasn't them. */
export function emailChangedNoticeEmail(o: { siteUrl: string; firstName: string; newEmail: string }): Email {
  return {
    subject: `Your ${site.name} login email was changed`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'You now log in with your new email address.',
      heading: 'Your login email was changed',
      blocks: [
        {
          p: `Hi ${o.firstName}, the email you use to log in to ${site.name} is now ${o.newEmail}. Your password stays the same, and emails from the group go to the new address.`,
        },
        { p: 'If you didn’t make this change, contact the Support Team right away.' },
      ],
      cta: { label: 'Contact Support', href: `${o.siteUrl}/support` },
      footer: accountFooter,
    }),
  };
}

export type MgmtVisitor = {
  name: string;
  business?: string | null;
  invitedBy?: string | null;
  email?: string | null;
  phone?: string | null;
  signedIn?: boolean;
  /** Only in the Zoom report: never filled in the guest form (owner, 2026-11-10). */
  zoomOnly?: boolean;
};

export type ManagementRecap = {
  meetingTitle: string;
  meetingWhen: string;
  /** null = attendance not taken yet. */
  taken: { source: 'zoom' | 'manual' } | null;
  totalMembers: number;
  present: string[];
  substitutes: string[];
  excused: string[];
  absent: string[];
  late: string[];
  leftEarly: string[];
  visitors: MgmtVisitor[];
  atLimit: { name: string; missed: number }[];
  unmatchedZoom: number;
  pendingApplications: number;
  guestsAwaitingOneOnOnes: string[];
  next?: { when: string; openSlots: string[] } | null;
};

/**
 * Management recap (owner, 2026-10-30): sent to every admin (the Management Team) after each meeting, once its
 * attendance is taken: who was there, the visitors, and what needs the team's attention.
 */
export function managementRecapEmail(o: ManagementRecap & { siteUrl: string; firstName: string }): Email {
  const names = (xs: string[]) => (xs.length ? xs.join(', ') : 'None');
  const blocks: Block[] = [];
  const attendanceHref = `${o.siteUrl}/admin/attendance`;
  if (!o.taken) {
    blocks.push({
      quote: 'Attendance has not been taken for this meeting yet, so everyone shows as absent below. Take it on Admin → Attendance (from Zoom or by hand).',
    });
  }
  const attended = o.present.length + o.substitutes.length;
  blocks.push({ h: 'Attendance' });
  blocks.push({
    list: [
      ['Members present', `${attended} of ${o.totalMembers}${o.taken ? (o.taken.source === 'zoom' ? ' (from Zoom)' : ' (taken by hand)') : ''}`],
      ['Visitors', String(o.visitors.length)],
      ['Absent', String(o.absent.length + o.excused.length)],
    ],
  });
  blocks.push({
    list: [
      ['Present', names(o.present)],
      ...(o.substitutes.length ? ([['Sent a substitute', names(o.substitutes)]] as [string, string][]) : []),
      ['Late (after 8:30)', names(o.late)],
      ['Left early (before 9:45)', names(o.leftEarly)],
      ...(o.excused.length ? ([['Excused (counts as missed)', names(o.excused)]] as [string, string][]) : []),
      ['Absent', names(o.absent)],
    ],
  });
  blocks.push({ button: ['Open attendance', attendanceHref] });

  blocks.push({ h: 'Visitors' });
  if (!o.visitors.length) blocks.push({ p: 'No visitors were recorded for this meeting.' });
  for (const v of o.visitors) {
    const lines: (string | Link)[] = [];
    if (v.business) lines.push(v.business);
    lines.push(`Invited by: ${v.invitedBy || 'not given'}`);
    if (v.email) lines.push([v.email, `mailto:${v.email}`]);
    if (v.phone) lines.push([v.phone, `tel:${v.phone.replace(/[^0-9+]/g, '')}`]);
    const eyebrow = v.signedIn ? 'Signed in at the meeting' : v.zoomOnly ? 'In Zoom only (not signed up on the website)' : undefined;
    blocks.push({ item: { eyebrow, title: v.name, lines } });
  }
  if (o.visitors.length) blocks.push({ p: 'Next steps for each visitor are on Admin → Guest invite requests: Invite to apply, one-to-ones, then Approved.' });

  const notes: string[] = [];
  for (const m of o.atLimit) notes.push(`${m.name} has missed ${m.missed} meetings in the last 6 months (the limit is ${ABSENCE_LIMIT}).`);
  if (o.unmatchedZoom)
    notes.push(`${o.unmatchedZoom} Zoom ${o.unmatchedZoom === 1 ? 'name needs' : 'names need'} matching to a member or visitor on Admin → Attendance.`);
  if (o.pendingApplications)
    notes.push(`${o.pendingApplications} membership ${o.pendingApplications === 1 ? 'application is' : 'applications are'} waiting for approval.`);
  if (o.guestsAwaitingOneOnOnes.length) notes.push(`One-to-ones with the Membership Committee not done yet: ${o.guestsAwaitingOneOnOnes.join(', ')}.`);
  if (o.next) {
    notes.push(
      o.next.openSlots.length
        ? `Next meeting (${o.next.when}): the ${andList(o.next.openSlots)} ${o.next.openSlots.length === 1 ? 'slot is' : 'slots are'} still open.`
        : `Next meeting (${o.next.when}): both presentation slots are booked.`,
    );
  }
  blocks.push({ h: 'Notes for the team' });
  if (notes.length) blocks.push({ list: notes.map((n, i): [string, string] => [`${i + 1}.`, n]) });
  else blocks.push({ p: 'Nothing needs attention right now.' });

  return {
    subject: `Management recap: ${o.meetingWhen}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${attended} of ${o.totalMembers} members present, ${o.visitors.length} visitor${o.visitors.length === 1 ? '' : 's'}.`,
      heading: `Management recap, ${o.meetingWhen}`,
      blocks: [{ p: `Hi ${o.firstName}, here is the attendance for ${o.meetingTitle} and the notes for the Management Team.` }, ...blocks],
      cta: { label: 'Open Admin', href: `${o.siteUrl}/admin` },
      footer: `You get this email as an admin of ${site.name}. Admins can turn it off on Admin → Management recap.`,
    }),
  };
}

// --- Panel interviews (owner, 2026-11-25) -----------------------------------------------------------------------

const formatWords = { zoom: 'On Zoom', phone: 'By phone', in_person: 'In person' } as const;
export type PanelFormat = keyof typeof formatWords;

/** A panelist is asked which of the proposed times they can make for a guest's panel interview. */
export function panelAvailabilityEmail(o: {
  siteUrl: string;
  toFirstName: string;
  guestName: string;
  guestBusiness?: string | null;
  askedBy: string;
  /** The other panelists. */
  panel: string[];
  times: string[];
  link: string;
}): Email {
  return {
    subject: `When can you interview ${o.guestName}?`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `Pick the times you can make for ${o.guestName}'s panel interview.`,
      heading: `${o.toFirstName}, you're on a panel interview`,
      blocks: [
        {
          p: `${o.askedBy} has asked you to interview ${o.guestName}${o.guestBusiness ? ` (${o.guestBusiness})` : ''} for membership${
            o.panel.length ? `, together with ${andList(o.panel)}` : ''
          }.`,
        },
        { p: 'Please mark which of these times you can make. As soon as one time works for all three of you, it can be confirmed.' },
        { list: o.times.map((t, i) => [`Option ${i + 1}`, t] as [string, string]) },
        { p: 'None of them work? Add another time on the same page.' },
      ],
      cta: { label: 'Mark my availability', href: o.link },
      footer: `You get this email because you are on the Management team of ${site.name}.`,
    }),
  };
}

/** The guest is told when their panel interview is, with whom and how (only when an admin confirms the email). */
export function panelInterviewGuestEmail(o: {
  siteUrl: string;
  firstName: string;
  when: string;
  minutes: number;
  format: PanelFormat;
  location?: string | null;
  panel: string[];
}): Email {
  const where = o.location?.trim() || null;
  return {
    subject: `Your membership interview with ${site.name}, ${o.when}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: 'Your panel interview with our Membership Committee is set.',
      heading: `Your interview is set, ${o.firstName}`,
      blocks: [
        { p: `Thank you for applying to ${site.name}. Three members of our Management team would like to meet you for a short panel interview.` },
        {
          list: [
            ['When', o.when],
            ['How long', `About ${o.minutes} minutes`],
            ['How', formatWords[o.format]],
            ...(where ? ([[o.format === 'in_person' ? 'Where' : o.format === 'zoom' ? 'Zoom link' : 'Phone', where]] as [string, string][]) : []),
            ['With', andList(o.panel)],
          ],
        },
        { p: 'If the time no longer works for you, simply reply to this email and we will find another one.' },
      ],
      footer: `You get this email because you applied to join ${site.name}.`,
    }),
  };
}

/** The panelists are told the time that was confirmed. */
export function panelConfirmedEmail(o: {
  siteUrl: string;
  toFirstName: string;
  guestName: string;
  when: string;
  minutes: number;
  format: PanelFormat;
  location?: string | null;
  panel: string[];
  link: string;
}): Email {
  return {
    subject: `Panel interview set: ${o.guestName}, ${o.when}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.guestName}'s panel interview is set for ${o.when}.`,
      heading: `${o.guestName}'s interview is set`,
      blocks: [
        {
          list: [
            ['When', o.when],
            ['How long', `About ${o.minutes} minutes`],
            ['How', formatWords[o.format]],
            ...(o.location?.trim() ? ([['Where / link', o.location.trim()]] as [string, string][]) : []),
            ['Panel', andList(o.panel)],
          ],
        },
        { p: `Their application is on the Guest Invites & Applications page. After the interview, mark it done there.` },
      ],
      cta: { label: 'Open the interview', href: o.link },
      footer: `You get this email because you are on ${o.guestName}'s interview panel.`,
    }),
  };
}

/**
 * A membership application was submitted online (owner, 2026-12-08): the Membership Committee gets it as a PDF with
 * every question, the answers and the date and time it was sent.
 */
export function applicationPdfEmail(o: { siteUrl: string; toFirstName: string; applicantName: string; business: string; submittedAt: string }): Email {
  return {
    subject: `New membership application: ${o.applicantName}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${o.applicantName} (${o.business}) applied on ${o.submittedAt}. The application is attached.`,
      heading: `New application: ${o.applicantName}`,
      blocks: [
        { p: `Hi ${o.toFirstName}, a membership application was just submitted on the website.` },
        {
          list: [
            ['Applicant', o.applicantName],
            ['Business', o.business],
            ['Submitted', o.submittedAt],
          ],
        },
        { p: 'The full application, with every question and answer, is attached as a PDF. Next for them: the Background Check.' },
      ],
      cta: { label: 'Open Guest Invites & Applications', href: `${o.siteUrl}/admin/guests` },
      footer: `You get this email because you are on the ${site.name} Membership Committee or get its guest updates.`,
    }),
  };
}

/** Every member is told about a new member (owner, 2026-12-08). */
export function newMemberAnnouncementEmail(o: {
  siteUrl: string;
  firstName: string;
  member: {
    name: string;
    business: string | null;
    category: string | null;
    website: string | null;
    email: string | null;
    phone: string | null;
    profileHref: string | null;
  };
}): Email {
  const m = o.member;
  const lines: (string | Link)[] = [];
  if (m.category) lines.push(m.category);
  if (m.email) lines.push([m.email, `mailto:${m.email}`]);
  if (m.phone) lines.push([m.phone, `tel:${m.phone.replace(/[^\d+]/g, '')}`]);
  if (m.website) lines.push([m.website.replace(/^https?:\/\//i, ''), m.website]);
  return {
    subject: `Please welcome our new member, ${m.name}!`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${m.name}${m.business ? ` of ${m.business}` : ''} is now a member of ${site.name}.`,
      heading: `Please welcome ${m.name}!`,
      blocks: [
        {
          p: `Hi ${o.firstName}, congratulations to our newest member! Please give them a warm welcome at the next meeting and book a one-to-one to get to know their business.`,
        },
        { item: { title: m.business ? `${m.name}, ${m.business}` : m.name, lines } },
      ],
      cta: m.profileHref
        ? { label: `See ${m.name.split(' ')[0]}’s profile`, href: m.profileHref }
        : { label: 'Open the Directory', href: `${o.siteUrl}/members` },
      footer: `You get this email because you are a member of ${site.name}.`,
    }),
  };
}

/** The day before a meeting with new members (owner, 2026-12-08): the Team Leader is reminded to welcome them. */
export function welcomeNewMembersReminderEmail(o: {
  siteUrl: string;
  firstName: string;
  when: string;
  members: { name: string; business: string | null; category: string | null }[];
  slidesHref: string;
}): Email {
  const names = o.members.map((m) => m.name);
  return {
    subject: `Tomorrow: welcome ${andList(names)} to ${site.shortName}`,
    ...layout({
      siteUrl: o.siteUrl,
      preheader: `${andList(names)} will be welcomed at the ${o.when} meeting.`,
      heading: `Welcome ${o.members.length === 1 ? 'our new member' : 'our new members'} tomorrow`,
      blocks: [
        {
          p: `Hi ${o.firstName}, a reminder for the ${o.when} meeting: ${o.members.length === 1 ? 'this new member joins' : 'these new members join'} us, and the slides have a welcome slide with their photo and contact details so you can welcome them personally.`,
        },
        ...o.members.map((m) => ({ item: { title: m.name, lines: [m.business, m.category].filter((x): x is string => !!x) } })),
      ],
      cta: { label: 'Open the meeting slides', href: o.slidesHref },
      footer: `You get this email because you are the ${site.name} Team Leader.`,
    }),
  };
}
