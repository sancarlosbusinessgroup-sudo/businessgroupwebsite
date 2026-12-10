/**
 * The members-only Tools tab (owner, 2026-12-10): tools modelled on paid apps, at no cost to members. One card per tool on /tools.
 * `needs`: shown on the card when the tool works but a part of it waits on a setting (for example the AI keys).
 */
export type ToolCard = { href: string; title: string; summary: string; icon: string };
export type ToolGroup = { id: string; title: string; lead: string; tools: readonly ToolCard[] };

export const toolGroups: readonly ToolGroup[] = [
  {
    id: 'brand',
    title: 'Your brand',
    lead: 'Filled in from your profile. Change your profile and these follow.',
    tools: [
      {
        href: '/tools/email-signature',
        title: 'Email signature',
        summary: 'A professional signature for Gmail, Outlook and Apple Mail, copied in one tap.',
        icon: '✉',
      },
      {
        href: '/tools/business-card',
        title: 'Business card designer',
        summary: 'Front and back, a print-ready PDF for any printer, and a sheet of 10 for home printing.',
        icon: '▭',
      },
      {
        href: '/tools/link-page',
        title: 'Link page and digital card',
        summary: 'One page with your contact card and all your links. Share it by link or QR code.',
        icon: '⛓',
      },
    ],
  },
  {
    id: 'clients',
    title: 'Win and keep clients',
    lead: 'Pages your clients open, saved to your profile.',
    tools: [
      {
        href: '/tools/review-page',
        title: 'Google review page',
        summary: 'Clients answer three short questions, tidy their words and post a review on Google.',
        icon: '★',
      },
    ],
  },
  {
    id: 'paid',
    title: 'Get paid',
    lead: 'Private to you. Nobody else, admins included, can see your clients or amounts.',
    tools: [
      {
        href: '/tools/past-due',
        title: 'Past-due recovery kit',
        summary: 'Reminders that get firmer, a payment plan, a final demand letter and an evidence pack.',
        icon: '$',
      },
    ],
  },
  {
    id: 'time',
    title: 'Save time',
    lead: 'Work on your own files and words.',
    tools: [
      {
        href: '/tools/pdf',
        title: 'PDF toolkit',
        summary: 'Merge, split, shrink, turn photos into a PDF, and sign your own forms. Files never leave your device.',
        icon: '⎘',
      },
      {
        href: '/tools/ai',
        title: 'AI writing helpers',
        summary: 'Replies, reminders, bios, proposals, translations and more. Drafts only: you send them.',
        icon: '✦',
      },
    ],
  },
];
