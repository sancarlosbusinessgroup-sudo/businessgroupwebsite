/**
 * Past-due recovery kit (owner, 2026-12-10). Pure helpers: the reminder ladder, the deadline to sue, money, and the
 * wording of each message and letter. The wording is calm and factual on purpose: no threats, no shaming, nothing
 * about credit reports, police or immigration, and no pretending to be a lawyer, court or agency (California's
 * Rosenthal Act covers businesses collecting their own debts). NOT LEGAL ADVICE: the letters need a lawyer's check
 * before members rely on them (owner asked for a BARP attorney to review).
 */

export type DebtStepKind = 'friendly' | 'firm' | 'plan_offer' | 'plan_accepted' | 'final_demand' | 'payment' | 'client_reply' | 'dispute' | 'note';

export const stepLabels: Record<DebtStepKind, string> = {
  friendly: 'Friendly reminder sent',
  firm: 'Firm reminder sent',
  plan_offer: 'Payment plan offered',
  plan_accepted: 'Payment plan accepted',
  final_demand: 'Final written demand sent',
  payment: 'Payment received',
  client_reply: 'Client replied',
  dispute: 'Client disputes the debt',
  note: 'Note',
};

export const channelLabels = { email: 'Email', text: 'Text', post: 'Post', phone: 'Phone call', in_person: 'In person', other: 'Other' } as const;
export type Channel = keyof typeof channelLabels;

/** The ladder: days after the due date for each rung. */
export const ladder: readonly { step: DebtStepKind; day: number; title: string; summary: string }[] = [
  { step: 'friendly', day: 0, title: 'Friendly reminder', summary: 'On the due date: a short nudge with how to pay.' },
  { step: 'friendly', day: 3, title: 'Second friendly reminder', summary: 'Three days later, in case the first was missed.' },
  { step: 'firm', day: 7, title: 'Firm reminder', summary: 'A week late: the amount, the due date and how to pay.' },
  { step: 'firm', day: 14, title: 'Second firm reminder', summary: 'Two weeks late: ask the client to reply with a date.' },
  { step: 'plan_offer', day: 21, title: 'Offer a payment plan', summary: 'Three weeks late: split what is left into 2 to 6 payments.' },
  { step: 'final_demand', day: 30, title: 'Final written demand', summary: 'A month late: a formal letter with a deadline, sent by email and post.' },
];

export type DebtLike = {
  due_date: string;
  amount_cents: number;
  paid_cents: number;
  status: string;
  agreement: string;
};
export type StepLike = { step: string; done_on: string };

const DAY = 86_400_000;
const parseDay = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => isoDay(parseDay(d) + n * DAY);
export const daysBetween = (from: string, to: string) => Math.round((parseDay(to) - parseDay(from)) / DAY);

export const owedCents = (d: Pick<DebtLike, 'amount_cents' | 'paid_cents'>) => Math.max(d.amount_cents - d.paid_cents, 0);

export function money(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

/** "$1,234.50" or "1234.5" → cents. Null when it isn't a positive amount. */
export function parseMoney(v: string): number | null {
  const clean = v.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  return cents > 0 && cents <= 100_000_000 ? cents : null;
}

export type NextStep = { index: number; step: DebtStepKind; title: string; summary: string; due: string; overdue: boolean } | null;

/**
 * The next rung of the ladder that hasn't been done, given the steps the member recorded. Paused (null) when the debt
 * is paid, closed or disputed: a dispute in writing means stop and get advice.
 */
export function nextStep(debt: DebtLike, steps: readonly StepLike[], today: string): NextStep {
  if (debt.status === 'paid' || debt.status === 'closed' || debt.status === 'disputed') return null;
  if (owedCents(debt) === 0) return null;
  const counts: Partial<Record<string, number>> = {};
  for (const s of steps) counts[s.step] = (counts[s.step] ?? 0) + 1;
  if (debt.status === 'plan' || counts.plan_accepted) return null;
  const used: Partial<Record<string, number>> = {};
  for (let i = 0; i < ladder.length; i++) {
    const rung = ladder[i]!;
    used[rung.step] = (used[rung.step] ?? 0) + 1;
    if ((counts[rung.step] ?? 0) < used[rung.step]!) {
      const due = addDays(debt.due_date, rung.day);
      return { index: i, step: rung.step, title: rung.title, summary: rung.summary, due, overdue: due < today };
    }
  }
  return null;
}

/** No more than one reminder a week per debt (the kit's own rule). Returns the first day the next one may be sent. */
export function nextAllowedContact(steps: readonly StepLike[]): string | null {
  const sent = steps.filter((s) => s.step === 'friendly' || s.step === 'firm' || s.step === 'plan_offer' || s.step === 'final_demand');
  if (!sent.length) return null;
  const last = sent
    .map((s) => s.done_on)
    .sort()
    .at(-1)!;
  return addDays(last, 7);
}

/**
 * California's deadline to sue (Code of Civil Procedure 337 and 339): 4 years from the breach of a written contract,
 * 2 years for an oral one. The breach is taken as the day after the due date. Shown as a guide, not advice.
 */
export function deadlineToSue(debt: Pick<DebtLike, 'due_date' | 'agreement'>): string {
  const years = debt.agreement === 'oral' ? 2 : 4;
  const breach = addDays(debt.due_date, 1);
  return `${Number(breach.slice(0, 4)) + years}${breach.slice(4)}`;
}

/** California small claims limits (California Courts self-help, checked 2026-12-10). */
export const SMALL_CLAIMS = { individualCents: 1_250_000, businessCents: 625_000 } as const;

/** Splits what is owed into equal payments (the last takes the remainder), a month apart. */
export function planInstalments(owed: number, count: number, firstDue: string): { due: string; cents: number; paid: boolean }[] {
  const n = Math.min(Math.max(Math.round(count), 2), 6);
  const base = Math.floor(owed / n);
  const out: { due: string; cents: number; paid: boolean }[] = [];
  const [y, m, d] = [Number(firstDue.slice(0, 4)), Number(firstDue.slice(5, 7)) - 1, Number(firstDue.slice(8, 10))];
  for (let i = 0; i < n; i++) {
    const last = new Date(Date.UTC(y, m + i + 1, 0)).getUTCDate();
    const due = isoDay(Date.UTC(y, m + i, Math.min(d, last)));
    out.push({ due, cents: i === n - 1 ? owed - base * (n - 1) : base, paid: false });
  }
  return out;
}

export function formatDay(d: string): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export type LetterInput = {
  memberName: string;
  business: string;
  memberContact: string;
  clientName: string;
  description: string;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  dueDate: string;
  amountCents: number;
  paidCents: number;
  payInstructions?: string | null;
  today: string;
  deadline?: string;
  instalments?: { due: string; cents: number }[];
};

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const forWhat = (i: LetterInput) => `${i.description}${i.invoiceNumber ? ` (invoice ${i.invoiceNumber})` : ''}`;
const howToPay = (i: LetterInput) => (i.payInstructions?.trim() ? `\n\nHow to pay: ${i.payInstructions.trim()}` : '');

export function friendlyMessage(i: LetterInput): { subject: string; body: string } {
  const owed = money(i.amountCents - i.paidCents);
  return {
    subject: `Friendly reminder: ${owed} for ${i.description}`,
    body:
      `Hi ${firstName(i.clientName)},\n\nA friendly reminder that ${owed} for ${forWhat(i)} was due on ${formatDay(i.dueDate)}. ` +
      `If you've already sent it, thank you, and please ignore this note.${howToPay(i)}\n\n` +
      `Any questions, just reply.\n\nThanks,\n${i.memberName}\n${i.business}`,
  };
}

export function firmMessage(i: LetterInput): { subject: string; body: string } {
  const owed = money(i.amountCents - i.paidCents);
  const late = daysBetween(i.dueDate, i.today);
  return {
    subject: `Payment overdue: ${owed} for ${i.description}`,
    body:
      `Hi ${firstName(i.clientName)},\n\nI haven't yet received payment of ${owed} for ${forWhat(i)}, which was due on ${formatDay(i.dueDate)} ` +
      `(${late} days ago).${i.paidCents > 0 ? ` Thank you for the ${money(i.paidCents)} already paid.` : ''}${howToPay(i)}\n\n` +
      `Please reply by ${formatDay(addDays(i.today, 7))} with the date you'll pay. If something about the work or the amount isn't right, tell me and we'll sort it out.\n\n` +
      `Thank you,\n${i.memberName}\n${i.business}`,
  };
}

export function planOfferMessage(i: LetterInput): { subject: string; body: string } {
  const owed = money(i.amountCents - i.paidCents);
  const lines = (i.instalments ?? []).map((p, n) => `  ${n + 1}. ${money(p.cents)} by ${formatDay(p.due)}`).join('\n');
  return {
    subject: `A payment plan for the ${owed} balance`,
    body:
      `Hi ${firstName(i.clientName)},\n\nThe balance of ${owed} for ${forWhat(i)} is still open. If paying it all at once is hard right now, ` +
      `I'm happy to split it:\n\n${lines}\n\nPlease reply "I agree to this plan" to accept it, or suggest dates that work better.${howToPay(i)}\n\n` +
      `Thank you,\n${i.memberName}\n${i.business}`,
  };
}

/** The final written demand: facts only, a deadline, how to pay, and the small claims step the member may take. */
export function finalDemandLetter(i: LetterInput): { title: string; paragraphs: string[] } {
  const owed = money(i.amountCents - i.paidCents);
  const deadline = i.deadline ?? addDays(i.today, 10);
  const paras = [
    formatDay(i.today),
    `${i.clientName}`,
    `Re: Payment of ${owed} for ${forWhat(i)}`,
    `Dear ${i.clientName},`,
    `This letter is a formal request for payment of ${owed}, the unpaid balance for ${forWhat(i)}` +
      `${i.invoiceDate ? `, invoiced on ${formatDay(i.invoiceDate)}` : ''}. Payment was due on ${formatDay(i.dueDate)}.` +
      `${i.paidCents > 0 ? ` I have received ${money(i.paidCents)} toward the total of ${money(i.amountCents)}.` : ''}`,
    `I have sent reminders and have not received the balance. Please pay ${owed} by ${formatDay(deadline)}.` +
      `${i.payInstructions?.trim() ? ` You can pay as follows: ${i.payInstructions.trim()}.` : ''}`,
    `If you believe the amount is wrong or there is a problem with the work, please tell me in writing before that date so we can resolve it.`,
    `If the balance is not paid or resolved by ${formatDay(deadline)}, I may file a claim in small claims court to recover it.`,
    `Sincerely,`,
    `${i.memberName}\n${i.business}\n${i.memberContact}`,
  ];
  return { title: 'Final demand for payment', paragraphs: paras };
}
