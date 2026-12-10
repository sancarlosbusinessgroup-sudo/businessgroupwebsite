import 'server-only';

/**
 * The shared AI engine for the member tools and the Google review page (owner, 2026-12-10). Free tiers only:
 * Google Gemini first, Z.ai (GLM Flash) when Gemini is out of quota or fails. Keys live only in Vercel environment
 * variables (GEMINI_API_KEY, ZAI_API_KEY), never in code. Without keys, every tool still works without the AI step.
 * Nothing is stored: no prompts and no answers.
 */

export type AiResult = { ok: true; text: string; provider: 'gemini' | 'zai' } | { ok: false; reason: 'not-configured' | 'unavailable' };

type Request = { system: string; prompt: string; maxTokens?: number; temperature?: number };

const TIMEOUT_MS = 20_000;

export const aiConfigured = () => !!(process.env.GEMINI_API_KEY || process.env.ZAI_API_KEY);

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`AI ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function gemini(key: string, r: Request): Promise<string> {
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const base = (process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  const data = (await post(
    `${base}/models/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': key },
    {
      systemInstruction: { parts: [{ text: r.system }] },
      contents: [{ role: 'user', parts: [{ text: r.prompt }] }],
      generationConfig: { temperature: r.temperature ?? 0.4, maxOutputTokens: r.maxTokens ?? 900 },
    },
  )) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text.trim()) throw new Error('AI empty');
  return text;
}

async function zai(key: string, r: Request): Promise<string> {
  const model = process.env.ZAI_MODEL || 'glm-4.7-flash';
  const base = (process.env.ZAI_API_URL || 'https://api.z.ai/api/paas/v4').replace(/\/$/, '');
  const data = (await post(
    `${base}/chat/completions`,
    { Authorization: `Bearer ${key}` },
    {
      model,
      messages: [
        { role: 'system', content: r.system },
        { role: 'user', content: r.prompt },
      ],
      temperature: r.temperature ?? 0.4,
      max_tokens: r.maxTokens ?? 900,
    },
  )) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new Error('AI empty');
  return text;
}

/** Removes reasoning blocks and wrapping quotes/code fences some models add. */
export function cleanAiText(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```[a-z]*\n?/i, '')
    .replace(/\n?```$/, '')
    .trim()
    .replace(/^"([\s\S]*)"$/, '$1')
    .trim();
}

export async function generate(r: Request): Promise<AiResult> {
  const gKey = process.env.GEMINI_API_KEY;
  const zKey = process.env.ZAI_API_KEY;
  if (!gKey && !zKey) return { ok: false, reason: 'not-configured' };
  if (gKey) {
    try {
      return { ok: true, text: cleanAiText(await gemini(gKey, r)), provider: 'gemini' };
    } catch {
      // fall through to Z.ai
    }
  }
  if (zKey) {
    try {
      return { ok: true, text: cleanAiText(await zai(zKey, r)), provider: 'zai' };
    } catch {
      // both failed
    }
  }
  return { ok: false, reason: 'unavailable' };
}
