'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { generate } from '@/lib/ai';
import type { Json } from '@/lib/database.types';
import { AI_DAILY_LIMIT, REVIEW_POLISH_SYSTEM, REVIEW_TEXT_MAX, aiToolById, checkAiFields } from '@/lib/tools/ai-tools';
import { linkPagePath, linkPageSchema, reviewPagePath, reviewPageSchema } from '@/lib/tools/member-pages';
import { parseMoney, planInstalments, owedCents } from '@/lib/tools/debts';

const GENERIC = 'Something went wrong. Please try again.';

export type ToolResult = { ok: true; message?: string } | { ok: false; message: string; errors?: Record<string, string> };

/** The signed-in, approved member, with their profile basics. */
async function member() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: p } = await supabase
    .from('profiles')
    .select('id, slug, first_name, last_name, business_name, status, is_past_member, category_id, categories(name)')
    .eq('id', user.id)
    .maybeSingle();
  if (!p || p.status !== 'approved') return null;
  return { supabase, profile: p as typeof p & { categories: { name: string } | null } };
}

function zodErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

// --- Saved choices: email signature and business card ----------------------------------------------------

const settingsSchema = z.record(z.string().max(40), z.union([z.string().max(600), z.boolean(), z.number(), z.null()]));

export async function saveToolSettings(tool: 'signature' | 'card', settings: Record<string, unknown>): Promise<ToolResult> {
  if (tool !== 'signature' && tool !== 'card') return { ok: false, message: GENERIC };
  const parsed = settingsSchema.safeParse(settings);
  if (!parsed.success || Object.keys(parsed.data).length > 40) return { ok: false, message: 'Those settings couldn’t be saved.' };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { error } = await m.supabase
    .from('member_tool_settings')
    .upsert({ profile_id: m.profile.id, tool, settings: parsed.data as Json, updated_at: new Date().toISOString() });
  if (error) return { ok: false, message: GENERIC };
  return { ok: true, message: 'Saved' };
}

// --- Public pages: link page / digital card and Google review page -----------------------------------------

export type LinkPageInput = z.input<typeof linkPageSchema>;
export type ReviewPageInput = z.input<typeof reviewPageSchema>;

function revalidatePages(slug: string) {
  revalidatePath(linkPagePath(slug));
  revalidatePath(reviewPagePath(slug));
  revalidatePath(`/members/${slug}`);
  revalidatePath('/profile');
  revalidatePath('/tools/link-page');
  revalidatePath('/tools/review-page');
}

export async function saveLinkPage(input: LinkPageInput): Promise<ToolResult> {
  const parsed = linkPageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Check the highlighted fields.', errors: zodErrors(parsed.error) };
  const ids = new Set(parsed.data.buttons.map((b) => b.id));
  if (ids.size !== parsed.data.buttons.length) return { ok: false, message: GENERIC };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const row = {
    business_name: parsed.data.businessName,
    headline: parsed.data.headline,
    theme: parsed.data.theme,
    show_on_profile: parsed.data.showOnProfile,
    buttons: parsed.data.buttons as unknown as Json,
  };
  const { data: existing } = await m.supabase.from('member_pages').select('id').eq('profile_id', m.profile.id).eq('kind', 'links').maybeSingle();
  const { error } = existing
    ? await m.supabase.from('member_pages').update(row).eq('id', existing.id)
    : await m.supabase.from('member_pages').insert({ ...row, profile_id: m.profile.id, kind: 'links', slug: m.profile.slug });
  if (error) return { ok: false, message: GENERIC };
  revalidatePages(m.profile.slug);
  return { ok: true, message: existing ? 'Saved. Your page is updated.' : 'Your link page is ready.' };
}

export async function saveReviewPage(input: ReviewPageInput): Promise<ToolResult> {
  const parsed = reviewPageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Check the highlighted fields.', errors: zodErrors(parsed.error) };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const row = { business_name: parsed.data.businessName, google_review_url: parsed.data.googleReviewUrl, show_on_profile: parsed.data.showOnProfile };
  const { data: existing } = await m.supabase.from('member_pages').select('id').eq('profile_id', m.profile.id).eq('kind', 'review').maybeSingle();
  const { error } = existing
    ? await m.supabase.from('member_pages').update(row).eq('id', existing.id)
    : await m.supabase.from('member_pages').insert({ ...row, profile_id: m.profile.id, kind: 'review', slug: m.profile.slug });
  if (error) return { ok: false, message: GENERIC };
  revalidatePages(m.profile.slug);
  return { ok: true, message: existing ? 'Saved. Your review page is updated.' : 'Your review page is ready.' };
}

const kindSchema = z.enum(['links', 'review']);

export async function setMyPageOn(kind: 'links' | 'review', on: boolean): Promise<ToolResult> {
  if (!kindSchema.safeParse(kind).success) return { ok: false, message: GENERIC };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { error } = await m.supabase.from('member_pages').update({ active: !!on }).eq('profile_id', m.profile.id).eq('kind', kind);
  if (error) return { ok: false, message: GENERIC };
  revalidatePages(m.profile.slug);
  return { ok: true, message: on ? 'Your page is on.' : 'Your page is off. Its link shows “not found” until you switch it back on.' };
}

export async function deleteMyPage(kind: 'links' | 'review'): Promise<ToolResult> {
  if (!kindSchema.safeParse(kind).success) return { ok: false, message: GENERIC };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { error } = await m.supabase.from('member_pages').delete().eq('profile_id', m.profile.id).eq('kind', kind);
  if (error) return { ok: false, message: GENERIC };
  revalidatePages(m.profile.slug);
  return { ok: true, message: 'Page deleted.' };
}

/** Counts a visit or a tap. Numbers only: nothing about the visitor is kept. Never fails loudly. */
export async function recordPageHit(kind: 'links' | 'review', slug: string, tap?: string): Promise<void> {
  if (!kindSchema.safeParse(kind).success || !/^[a-z0-9-]{1,80}$/.test(slug)) return;
  if (tap !== undefined && !/^[a-z0-9-]{1,40}$/.test(tap)) return;
  try {
    const supabase = await createClient();
    await supabase.rpc('record_member_page_hit', { p_kind: kind, p_slug: slug, p_tap: tap ?? null });
  } catch {
    // counting is best effort
  }
}

/** Admin switch for any member page (Admin → Member Pages). Content is never edited by admins. */
export async function adminSetPageOff(pageId: string, off: boolean): Promise<ToolResult> {
  if (!z.uuid().safeParse(pageId).success) return { ok: false, message: GENERIC };
  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_set_member_page_off', { p_page: pageId, p_off: !!off });
  if (error) return { ok: false, message: error.code === '42501' ? 'Only admins can do that.' : GENERIC };
  const { data } = await supabase.from('member_pages').select('slug').eq('id', pageId).maybeSingle();
  if (data) revalidatePages(data.slug);
  revalidatePath('/admin/member-pages');
  return { ok: true, message: off ? 'Page switched off.' : 'Page switched back on.' };
}

// --- AI -----------------------------------------------------------------------------------------------------

export type AiToolResult = { ok: true; text: string; left: number } | { ok: false; message: string; errors?: Record<string, string>; noAi?: boolean };

export async function runAiTool(toolId: string, values: Record<string, string>): Promise<AiToolResult> {
  const tool = aiToolById(toolId);
  if (!tool) return { ok: false, message: GENERIC };
  const clean: Record<string, string> = {};
  for (const f of tool.fields) clean[f.name] = typeof values[f.name] === 'string' ? values[f.name]!.trim() : '';
  const errors = checkAiFields(tool, clean);
  if (Object.keys(errors).length) return { ok: false, message: 'Check the highlighted fields.', errors };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  if (!process.env.GEMINI_API_KEY && !process.env.ZAI_API_KEY)
    return { ok: false, noAi: true, message: 'The AI helpers aren’t switched on yet. The website team is setting them up.' };
  const { data: left, error } = await m.supabase.rpc('use_member_ai', { p_limit: AI_DAILY_LIMIT });
  if (error) return { ok: false, message: GENERIC };
  if (left === null || left < 0) return { ok: false, message: `You’ve used today’s ${AI_DAILY_LIMIT} AI drafts. They reset at midnight Pacific time.` };
  const me = { name: `${m.profile.first_name} ${m.profile.last_name}`.trim(), business: m.profile.business_name, category: m.profile.categories?.name ?? '' };
  const res = await generate({ system: tool.system, prompt: tool.prompt(clean, me), maxTokens: 1000 });
  if (!res.ok) return { ok: false, noAi: true, message: 'The AI service is busy right now. Please try again in a few minutes.' };
  return { ok: true, text: res.text, left };
}

/** A salted hash of the visitor's network address and the day, so a review page can cap AI use per visitor. */
async function visitorHash(): Promise<string | null> {
  const h = await headers();
  const ip = (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? '').split(',')[0]?.trim() ?? '';
  const ua = h.get('user-agent') ?? '';
  if (!ip && !ua) return null;
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY?.slice(-16) ?? 'barp';
  const day = new Date().toISOString().slice(0, 10);
  return createHash('sha256').update(`${salt}:${day}:${ip}:${ua}`).digest('hex').slice(0, 40);
}

export type PolishResult = { ok: true; text: string } | { ok: false; message: string };

/** Google review page: tidies the client's own words (owner: "light polish"). The page never depends on it. */
export async function polishReview(slug: string, text: string): Promise<PolishResult> {
  const t = typeof text === 'string' ? text.trim() : '';
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || t.length < 3) return { ok: false, message: 'Write a few words first.' };
  if (t.length > REVIEW_TEXT_MAX) return { ok: false, message: `Keep it to ${REVIEW_TEXT_MAX} characters.` };
  if (!process.env.GEMINI_API_KEY && !process.env.ZAI_API_KEY)
    return { ok: false, message: 'Tidying isn’t available right now. Your own words are perfect as they are.' };
  const visitor = await visitorHash();
  if (!visitor) return { ok: false, message: 'Tidying isn’t available right now. Your own words are perfect as they are.' };
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc('use_review_ai', { p_slug: slug, p_visitor: visitor });
  if (!allowed) return { ok: false, message: 'Tidying isn’t available right now. Your own words are perfect as they are.' };
  const res = await generate({ system: REVIEW_POLISH_SYSTEM, prompt: t, maxTokens: 700, temperature: 0.2 });
  if (!res.ok) return { ok: false, message: 'Tidying isn’t available right now. Your own words are perfect as they are.' };
  return { ok: true, text: res.text.slice(0, REVIEW_TEXT_MAX + 200) };
}

// --- Past-due recovery kit ------------------------------------------------------------------------------------

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date');
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this to ${max} characters`)
    .optional()
    .transform((v) => v || null);

const debtSchema = z.object({
  clientName: z.string().trim().min(1, 'Enter the client’s name').max(120),
  clientEmail: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'That email doesn’t look right'),
  clientPhone: optional(30),
  clientAddress: optional(300),
  description: z.string().trim().min(1, 'Say what the work was').max(500),
  amount: z.string().refine((v) => parseMoney(v) !== null, 'Enter the amount, like 450 or 1,250.00'),
  paid: z
    .string()
    .optional()
    .refine((v) => !v || parseMoney(v) !== null || /^0+(\.0+)?$/.test(v.replace(/[$,\s]/g, '')), 'Enter an amount or leave it empty'),
  invoiceNumber: optional(60),
  invoiceDate: z
    .string()
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Choose a date'),
  dueDate: day,
  agreement: z.enum(['written', 'oral']),
  payInstructions: optional(600),
  notes: optional(4000),
});

export type DebtInput = z.input<typeof debtSchema>;

export async function saveDebt(id: string | null, input: DebtInput): Promise<ToolResult & { id?: string }> {
  const parsed = debtSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Check the highlighted fields.', errors: zodErrors(parsed.error) };
  const d = parsed.data;
  const amount = parseMoney(d.amount)!;
  const paid = d.paid ? (parseMoney(d.paid) ?? 0) : 0;
  if (paid > amount) return { ok: false, message: 'Check the highlighted fields.', errors: { paid: 'Paid can’t be more than the amount' } };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const row = {
    client_name: d.clientName,
    client_email: d.clientEmail,
    client_phone: d.clientPhone,
    client_address: d.clientAddress,
    description: d.description,
    amount_cents: amount,
    paid_cents: paid,
    invoice_number: d.invoiceNumber,
    invoice_date: d.invoiceDate,
    due_date: d.dueDate,
    agreement: d.agreement,
    pay_instructions: d.payInstructions,
    notes: d.notes,
  };
  if (id) {
    if (!z.uuid().safeParse(id).success) return { ok: false, message: GENERIC };
    const { error } = await m.supabase
      .from('member_debts')
      .update({ ...row, status: paid >= amount ? 'paid' : undefined, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) return { ok: false, message: GENERIC };
    revalidatePath(`/tools/past-due/${id}`);
    revalidatePath('/tools/past-due');
    return { ok: true, message: 'Saved', id };
  }
  const { data, error } = await m.supabase
    .from('member_debts')
    .insert({ ...row, profile_id: m.profile.id, status: paid >= amount ? 'paid' : 'open' })
    .select('id')
    .single();
  if (error || !data) return { ok: false, message: GENERIC };
  revalidatePath('/tools/past-due');
  return { ok: true, message: 'Added', id: data.id };
}

const stepSchema = z.object({
  step: z.enum(['friendly', 'firm', 'plan_offer', 'plan_accepted', 'final_demand', 'payment', 'client_reply', 'dispute', 'note']),
  doneOn: day,
  channel: z
    .enum(['email', 'text', 'post', 'phone', 'in_person', 'other'])
    .optional()
    .or(z.literal(''))
    .transform((v) => v || null),
  amount: z.string().optional(),
  note: optional(2000),
});

export type DebtStepInput = z.input<typeof stepSchema>;

/** Records a step. A payment updates the amount paid; a dispute pauses the ladder (get advice before going on). */
export async function recordDebtStep(debtId: string, input: DebtStepInput): Promise<ToolResult> {
  if (!z.uuid().safeParse(debtId).success) return { ok: false, message: GENERIC };
  const parsed = stepSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Check the highlighted fields.', errors: zodErrors(parsed.error) };
  const s = parsed.data;
  const cents = s.step === 'payment' ? parseMoney(s.amount ?? '') : null;
  if (s.step === 'payment' && cents === null) return { ok: false, message: 'Check the highlighted fields.', errors: { amount: 'Enter the amount paid' } };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { data: debt } = await m.supabase.from('member_debts').select('amount_cents, paid_cents, status').eq('id', debtId).maybeSingle();
  if (!debt) return { ok: false, message: GENERIC };
  const { error } = await m.supabase
    .from('member_debt_steps')
    .insert({ debt_id: debtId, step: s.step, done_on: s.doneOn, channel: s.channel, cents, note: s.note });
  if (error) return { ok: false, message: GENERIC };
  const update: { paid_cents?: number; status?: string; updated_at: string } = { updated_at: new Date().toISOString() };
  if (s.step === 'payment' && cents) {
    update.paid_cents = Math.min(debt.paid_cents + cents, debt.amount_cents);
    if (update.paid_cents >= debt.amount_cents) update.status = 'paid';
  }
  if (s.step === 'dispute') update.status = 'disputed';
  if (s.step === 'plan_accepted') update.status = 'plan';
  await m.supabase.from('member_debts').update(update).eq('id', debtId);
  revalidatePath(`/tools/past-due/${debtId}`);
  revalidatePath('/tools/past-due');
  return { ok: true, message: s.step === 'dispute' ? 'Recorded. Reminders are paused: get advice before going further.' : 'Recorded' };
}

export async function deleteDebtStep(debtId: string, stepId: string): Promise<ToolResult> {
  if (!z.uuid().safeParse(debtId).success || !z.uuid().safeParse(stepId).success) return { ok: false, message: GENERIC };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { error } = await m.supabase.from('member_debt_steps').delete().eq('id', stepId).eq('debt_id', debtId);
  if (error) return { ok: false, message: GENERIC };
  revalidatePath(`/tools/past-due/${debtId}`);
  return { ok: true, message: 'Removed. If it was a payment, correct the amount paid on the debt.' };
}

/** Saves a payment plan offer (2–6 equal monthly payments of what is still owed). */
export async function saveDebtPlan(debtId: string, count: number, firstDue: string): Promise<ToolResult> {
  if (!z.uuid().safeParse(debtId).success || !day.safeParse(firstDue).success || !Number.isInteger(count) || count < 2 || count > 6)
    return { ok: false, message: 'Choose 2 to 6 payments and the first date.' };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { data: debt } = await m.supabase.from('member_debts').select('amount_cents, paid_cents').eq('id', debtId).maybeSingle();
  if (!debt) return { ok: false, message: GENERIC };
  const instalments = planInstalments(owedCents(debt), count, firstDue);
  const { error } = await m.supabase
    .from('member_debts')
    .update({ plan: { instalments, accepted_on: null } as unknown as Json, updated_at: new Date().toISOString() })
    .eq('id', debtId);
  if (error) return { ok: false, message: GENERIC };
  revalidatePath(`/tools/past-due/${debtId}`);
  return { ok: true, message: 'Plan saved. Copy the offer message below to send it.' };
}

export async function setDebtStatus(debtId: string, status: 'open' | 'paid' | 'closed'): Promise<ToolResult> {
  if (!z.uuid().safeParse(debtId).success || !['open', 'paid', 'closed'].includes(status)) return { ok: false, message: GENERIC };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { error } = await m.supabase.from('member_debts').update({ status, updated_at: new Date().toISOString() }).eq('id', debtId);
  if (error) return { ok: false, message: GENERIC };
  revalidatePath(`/tools/past-due/${debtId}`);
  revalidatePath('/tools/past-due');
  return { ok: true, message: status === 'open' ? 'Reopened' : status === 'paid' ? 'Marked as paid' : 'Closed' };
}

export async function deleteDebt(debtId: string): Promise<ToolResult> {
  if (!z.uuid().safeParse(debtId).success) return { ok: false, message: GENERIC };
  const m = await member();
  if (!m) return { ok: false, message: 'Please log in again.' };
  const { error } = await m.supabase.from('member_debts').delete().eq('id', debtId);
  if (error) return { ok: false, message: GENERIC };
  revalidatePath('/tools/past-due');
  return { ok: true, message: 'Deleted' };
}
