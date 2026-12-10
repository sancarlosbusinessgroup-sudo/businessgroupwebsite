/**
 * AI writing helpers (owner, 2026-12-10, tools 21–32). Each is a short form plus a prompt for the shared AI engine.
 * Drafts only: the member reads, edits and sends from their own email or phone. Nothing is stored.
 * Every prompt carries the same ground rules (GROUND_RULES); some add their own.
 */

export type AiField = {
  name: string;
  label: string;
  kind: 'text' | 'textarea' | 'select';
  required?: boolean;
  placeholder?: string;
  help?: string;
  options?: readonly string[];
  max?: number;
};

export type AiTool = {
  id: string;
  title: string;
  summary: string;
  fields: readonly AiField[];
  /** Shown above the form, for tools that need a warning (not advice, fair housing…). */
  notice?: string;
  system: string;
  prompt: (v: Record<string, string>, me: { name: string; business: string; category: string }) => string;
  /** Uses the member's profile for context (bio, ask, prep). */
  barp?: boolean;
};

export const AI_DAILY_LIMIT = 10;
export const AI_INPUT_MAX = 3000;

export const GROUND_RULES = [
  'You help a small-business owner in the San Francisco Bay Area who belongs to Bay Area Referral Partners, a referral networking group.',
  'Write in plain, warm, professional American English unless asked for another language.',
  'Use only facts the user gave you. Never invent names, numbers, prices, dates, results, guarantees, credentials or testimonials.',
  'Where a fact is missing, leave a clear placeholder in square brackets, like [date].',
  'No threats, no pressure tactics, no shaming, no legal claims, no medical or financial promises.',
  'Return only the requested text: no preamble, no notes about what you did, no markdown headings.',
].join(' ');

const tone = { name: 'tone', label: 'Tone', kind: 'select', options: ['Friendly', 'Professional', 'Brief', 'Firm but polite'] } as const;

export const aiTools: readonly AiTool[] = [
  {
    id: 'email-reply',
    title: 'Email reply helper',
    summary: 'Paste a client’s email, pick a tone, get a draft reply.',
    fields: [
      { name: 'incoming', label: 'The email you received', kind: 'textarea', required: true, help: 'Leave out anything private you don’t need help with.' },
      { name: 'points', label: 'What you want to say', kind: 'textarea', placeholder: 'Yes to Tuesday, price stays the same, need photos first' },
      tone,
    ],
    system: GROUND_RULES,
    prompt: (v, me) =>
      `Write a reply email from ${me.name} (${me.business}) to the email below. Tone: ${v.tone || 'Friendly'}. ` +
      `Cover these points: ${v.points || 'answer the email helpfully'}. Start with a greeting and end with a sign-off from ${me.name}.\n\nEMAIL RECEIVED:\n${v.incoming}`,
  },
  {
    id: 'payment-reminder',
    title: 'Payment reminder writer',
    summary: 'A polite nudge, a firm reminder or a final notice, in your words.',
    fields: [
      { name: 'client', label: 'Client’s first name', kind: 'text', required: true, max: 60 },
      { name: 'amount', label: 'Amount owed', kind: 'text', required: true, placeholder: '$450', max: 30 },
      { name: 'what', label: 'What it was for', kind: 'text', required: true, placeholder: 'Kitchen repair on Nov 3', max: 200 },
      { name: 'due', label: 'Date it was due', kind: 'text', required: true, placeholder: 'December 1', max: 40 },
      { name: 'stage', label: 'Which reminder', kind: 'select', options: ['Polite nudge', 'Firm reminder', 'Final notice before next steps'] },
      { name: 'pay', label: 'How to pay', kind: 'text', placeholder: 'Zelle to my phone, or the link on my invoice', max: 200 },
    ],
    system:
      GROUND_RULES +
      ' This is a reminder about money owed. Stay calm and factual. Never threaten, never mention credit reports, collection agencies, police or immigration, never imply a lawyer or court is involved. A final notice may only say the business may file in small claims court if unpaid.',
    prompt: (v, me) =>
      `Write a short ${v.stage || 'Polite nudge'} message from ${me.name} (${me.business}) to ${v.client} about ${v.amount} for ${v.what}, due ${v.due}. ` +
      `${v.pay ? `How to pay: ${v.pay}. ` : ''}Invite them to reply if something isn't right. Suitable for email or text.`,
  },
  {
    id: 'proposal',
    title: 'Proposal and quote wording',
    summary: 'Bullet points in, client-ready scope and terms out.',
    fields: [
      { name: 'client', label: 'Client or project', kind: 'text', required: true, max: 120 },
      { name: 'scope', label: 'What you’ll do (bullet points are fine)', kind: 'textarea', required: true },
      { name: 'price', label: 'Price and payment terms', kind: 'text', placeholder: '$2,400; 50% deposit, rest on completion', max: 200 },
      { name: 'timing', label: 'Timing', kind: 'text', placeholder: 'Starts Jan 6, about 2 weeks', max: 120 },
    ],
    system: GROUND_RULES + ' Do not add warranties, guarantees or legal terms the user did not give.',
    prompt: (v, me) =>
      `Turn these notes into clear proposal wording from ${me.business} for ${v.client}: a one-paragraph summary, a "What's included" list, ` +
      `${v.price ? `price and terms: ${v.price}, ` : ''}${v.timing ? `timing: ${v.timing}, ` : ''}and a short next step. Notes:\n${v.scope}`,
  },
  {
    id: 'review-reply',
    title: 'Review reply helper',
    summary: 'A calm reply to a good or bad Google review.',
    fields: [
      { name: 'review', label: 'The review', kind: 'textarea', required: true },
      { name: 'context', label: 'Anything you want to mention', kind: 'textarea', placeholder: 'We fixed it the next day; call me directly' },
    ],
    notice: 'Replies are public. Never confirm private details about a client in a reply.',
    system: GROUND_RULES + ' Replies to reviews are public: never reveal or confirm private details about the reviewer, never argue, keep it under 90 words.',
    prompt: (v, me) =>
      `Write a public reply from ${me.name} at ${me.business} to this Google review. Thank them, address any problem calmly, and invite them to get in touch if needed.` +
      `${v.context ? ` Mention: ${v.context}.` : ''}\n\nREVIEW:\n${v.review}`,
  },
  {
    id: 'bio',
    title: 'Profile and bio writer',
    summary: 'Your BARP “About” and “How to refer me”, plus a LinkedIn headline.',
    barp: true,
    fields: [
      { name: 'what', label: 'What you do and for whom', kind: 'textarea', required: true },
      { name: 'different', label: 'What makes you different', kind: 'textarea' },
      { name: 'ideal', label: 'Your ideal client or referral', kind: 'textarea' },
    ],
    system: GROUND_RULES,
    prompt: (v, me) =>
      `Write three things for ${me.name}, ${me.category || 'a professional'} at ${me.business}:\n` +
      `1. "About" (80–120 words, first person).\n2. "How to refer me" (2–3 sentences: who to send and what to listen for).\n3. A LinkedIn headline (under 120 characters).\n` +
      `Label each part with its number. Facts:\nWhat I do: ${v.what}\nWhat makes me different: ${v.different || '-'}\nIdeal client: ${v.ideal || '-'}`,
  },
  {
    id: 'service-faq',
    title: 'Service description and FAQ writer',
    summary: 'Wording for your website or Google profile that search and AI answers can quote.',
    fields: [
      { name: 'service', label: 'The service', kind: 'text', required: true, max: 120 },
      { name: 'details', label: 'Details: who it’s for, area, how it works', kind: 'textarea', required: true },
      { name: 'questions', label: 'Questions clients ask', kind: 'textarea', placeholder: 'How long does it take? Do you serve Redwood City?' },
    ],
    notice:
      'Real estate and housing: wording must follow fair housing rules. Describe the property and services, never the kind of people who should live there.',
    system:
      GROUND_RULES +
      ' Write so each answer starts with a direct one-sentence answer, then detail. For housing or real estate, never describe or prefer people by race, religion, sex, family status, disability, national origin or other protected traits.',
    prompt: (v, me) =>
      `Write for ${me.business}: a 100–150 word description of "${v.service}", then 4–6 FAQs (question, then a direct answer). ` +
      `Details: ${v.details}${v.questions ? `\nQuestions to cover: ${v.questions}` : ''}`,
  },
  {
    id: 'weekly-ask',
    title: 'Weekly ask sharpener',
    summary: 'Turns “I’m looking for clients” into a specific ask members can act on.',
    barp: true,
    fields: [
      { name: 'ask', label: 'Your ask as it is now', kind: 'textarea', required: true, placeholder: 'I’m looking for new clients' },
      { name: 'detail', label: 'Who exactly, and why now', kind: 'textarea', placeholder: 'Homeowners in San Carlos with older roofs before the rains' },
    ],
    system: GROUND_RULES + ' A good weekly ask names a specific kind of person or business, a trigger to listen for, and what the member should say.',
    prompt: (v, me) =>
      `Rewrite this weekly ask for ${me.name} (${me.category || me.business}) as one or two sentences under 220 characters, then give two shorter alternatives on new lines. ` +
      `Current ask: ${v.ask}${v.detail ? `\nMore detail: ${v.detail}` : ''}`,
  },
  {
    id: 'one-to-one-questions',
    title: 'One-to-one question ideas',
    summary: 'Good questions for your next one-to-one, from what you know about the other member.',
    barp: true,
    fields: [
      { name: 'them', label: 'The other member: what they do, their ask', kind: 'textarea', required: true },
      { name: 'goal', label: 'What you’d like from the meeting', kind: 'text', placeholder: 'Find out who their best referral partners are', max: 200 },
    ],
    system: GROUND_RULES,
    prompt: (v, me) =>
      `Suggest 8 questions ${me.name} (${me.category || me.business}) can ask in a 30-minute one-to-one with this member, grouped under: getting to know them, their ideal referrals, how we can help each other. ` +
      `About them: ${v.them}${v.goal ? `\nGoal: ${v.goal}` : ''}`,
  },
  {
    id: 'plain-english',
    title: 'Plain-English explainer',
    summary: 'Paste a letter, notice or contract clause; get a plain summary and questions to ask a professional.',
    notice: 'Not legal, tax or financial advice. Use it to understand a document and prepare questions, then check with a professional.',
    fields: [{ name: 'text', label: 'The text', kind: 'textarea', required: true, help: 'Remove account numbers and other private details first.' }],
    system:
      GROUND_RULES +
      ' You explain documents; you never give legal, tax or financial advice and never say what the user should do. End with: "This is not legal, tax or financial advice."',
    prompt: (v) =>
      `Explain this in plain English: a 3–5 sentence summary, then "Dates and amounts mentioned" (only those in the text), then "Questions to ask a professional" (3–5). TEXT:\n${v.text}`,
  },
  {
    id: 'translate',
    title: 'Message translator',
    summary: 'Client messages to and from Spanish, Chinese, Tagalog and more, in a business tone.',
    fields: [
      { name: 'text', label: 'The message', kind: 'textarea', required: true },
      {
        name: 'to',
        label: 'Translate into',
        kind: 'select',
        options: ['English', 'Spanish', 'Chinese (Simplified)', 'Chinese (Traditional)', 'Tagalog', 'Vietnamese', 'Korean', 'Hindi', 'Russian', 'Japanese'],
      },
    ],
    system: GROUND_RULES + ' Translate faithfully. Keep names, numbers and dates exactly as given. Keep a polite business tone.',
    prompt: (v) => `Translate this message into ${v.to || 'English'}. Return only the translation.\n\n${v.text}`,
  },
  {
    id: 'task-brief',
    title: 'Task brief writer',
    summary: 'Turns a rough instruction into a clear brief for an assistant or contractor.',
    fields: [
      { name: 'task', label: 'What needs doing', kind: 'textarea', required: true },
      { name: 'deadline', label: 'Deadline', kind: 'text', max: 60 },
      { name: 'done', label: 'What “done” looks like', kind: 'textarea' },
    ],
    system: GROUND_RULES,
    prompt: (v, me) =>
      `Write a clear task brief from ${me.name} at ${me.business}: Goal, Steps, What to send back, Deadline${v.deadline ? ` (${v.deadline})` : ''}, and Questions to check before starting. ` +
      `Task: ${v.task}${v.done ? `\nDone means: ${v.done}` : ''}`,
  },
  {
    id: 'follow-up-notes',
    title: 'Notes to follow-up email',
    summary: 'Paste rough meeting notes, get a tidy follow-up email to send.',
    fields: [
      { name: 'notes', label: 'Your notes', kind: 'textarea', required: true },
      { name: 'who', label: 'Who it’s to', kind: 'text', required: true, max: 120 },
      tone,
    ],
    system: GROUND_RULES,
    prompt: (v, me) =>
      `Write a follow-up email from ${me.name} (${me.business}) to ${v.who} after a meeting. Tone: ${v.tone || 'Friendly'}. ` +
      `Thank them, recap what was agreed as a short list, and state next steps with owners and dates only if they are in the notes.\n\nNOTES:\n${v.notes}`,
  },
];

export const aiToolById = (id: string) => aiTools.find((t) => t.id === id) ?? null;

/** Checks the form values for one tool. Returns errors keyed by field name. */
export function checkAiFields(tool: AiTool, values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of tool.fields) {
    const v = (values[f.name] ?? '').trim();
    if (f.required && !v) errors[f.name] = `Fill in “${f.label}”`;
    else if (v.length > (f.max ?? AI_INPUT_MAX)) errors[f.name] = `Keep this to ${f.max ?? AI_INPUT_MAX} characters`;
    else if (f.kind === 'select' && v && f.options && !f.options.includes(v)) errors[f.name] = 'Choose one of the options';
  }
  return errors;
}

/** Google review page: the AI only tidies the client's own words (owner: "light polish"). */
export const REVIEW_POLISH_SYSTEM =
  'You lightly edit a customer review written by the customer. Fix spelling, grammar and flow only. ' +
  'Keep the customer’s meaning, opinions, tone and every fact exactly. Do not add praise, details, keywords, emojis or anything they did not write. ' +
  'Do not remove criticism. Keep it about the same length. Write in first person as the customer. Return only the review text.';

export const REVIEW_TEXT_MAX = 1500;
