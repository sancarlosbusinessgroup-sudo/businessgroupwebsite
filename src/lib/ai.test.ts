import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { cleanAiText, generate } from './ai';

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('shared AI engine (owner, 2026-12-10): Gemini first, Z.ai backup, free tiers only', () => {
  const env = { ...process.env };
  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.ZAI_API_KEY;
  });
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });

  it('does nothing without keys', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await generate({ system: 's', prompt: 'p' })).toEqual({ ok: false, reason: 'not-configured' });
    expect(f).not.toHaveBeenCalled();
  });

  it('asks Gemini first, with the key in a header (never in the address)', async () => {
    process.env.GEMINI_API_KEY = 'g-key';
    process.env.ZAI_API_KEY = 'z-key';
    const f = vi.fn(async () => ok({ candidates: [{ content: { parts: [{ text: 'Hello there' }] } }] }));
    vi.stubGlobal('fetch', f);
    expect(await generate({ system: 'rules', prompt: 'say hi' })).toEqual({ ok: true, text: 'Hello there', provider: 'gemini' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(':generateContent');
    expect(url).not.toContain('g-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('g-key');
    const body = JSON.parse(String(init.body));
    expect(body.systemInstruction.parts[0].text).toBe('rules');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('falls back to Z.ai when Gemini is out of quota, and reports unavailable when both fail', async () => {
    process.env.GEMINI_API_KEY = 'g-key';
    process.env.ZAI_API_KEY = 'z-key';
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response('quota', { status: 429 }))
      .mockResolvedValueOnce(ok({ choices: [{ message: { content: '<think>hmm</think>Hi from GLM' } }] }));
    vi.stubGlobal('fetch', f);
    expect(await generate({ system: 's', prompt: 'p' })).toEqual({ ok: true, text: 'Hi from GLM', provider: 'zai' });
    expect(String(f.mock.calls[1]![0])).toContain('/chat/completions');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('down', { status: 500 })),
    );
    expect(await generate({ system: 's', prompt: 'p' })).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('cleans what models wrap around their answer', () => {
    expect(cleanAiText('```\n"Quoted text"\n```')).toBe('Quoted text');
    expect(cleanAiText('<think>x</think>\n Plain ')).toBe('Plain');
  });
});
