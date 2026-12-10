import { describe, expect, it } from 'vitest';
import { GROUND_RULES, REVIEW_POLISH_SYSTEM, aiToolById, aiTools, checkAiFields } from './ai-tools';
import { toolGroups } from './catalog';

const me = { name: 'Elena Vasquez', business: 'Bay Homes', category: 'Realtor' };

describe('AI writing helpers (owner, 2026-12-10, tools 21–32)', () => {
  it('has all twelve helpers, each with a unique id and the shared ground rules', () => {
    expect(aiTools).toHaveLength(12);
    expect(new Set(aiTools.map((t) => t.id)).size).toBe(12);
    for (const t of aiTools) {
      expect(t.system.startsWith(GROUND_RULES)).toBe(true);
      expect(t.fields.some((f) => f.required)).toBe(true);
    }
  });

  it('builds each prompt from the form and the member', () => {
    for (const t of aiTools) {
      const values = Object.fromEntries(t.fields.map((f) => [f.name, f.kind === 'select' ? (f.options?.[0] ?? '') : `value for ${f.name}`]));
      expect(checkAiFields(t, values)).toEqual({});
      const prompt = t.prompt(values, me);
      const firstRequired = t.fields.find((f) => f.required && f.kind !== 'select')!;
      expect(prompt).toContain(`value for ${firstRequired.name}`);
    }
    expect(aiToolById('email-reply')!.prompt({ incoming: 'Hi', points: '', tone: 'Brief' }, me)).toContain('Elena Vasquez (Bay Homes)');
  });

  it('checks required fields, lengths and choices', () => {
    const t = aiToolById('translate')!;
    expect(checkAiFields(t, { text: '', to: 'Spanish' })).toHaveProperty('text');
    expect(checkAiFields(t, { text: 'hola', to: 'Klingon' })).toHaveProperty('to');
    expect(checkAiFields(t, { text: 'x'.repeat(3001), to: 'Spanish' })).toHaveProperty('text');
    expect(aiToolById('nope')).toBeNull();
  });

  it('keeps the money and document helpers inside their limits', () => {
    expect(aiToolById('payment-reminder')!.system).toMatch(/Never threaten/);
    expect(aiToolById('plain-english')!.notice).toMatch(/Not legal, tax or financial advice/);
    expect(aiToolById('service-faq')!.system).toMatch(/protected traits/);
    expect(REVIEW_POLISH_SYSTEM).toMatch(/Do not add praise/);
    expect(REVIEW_POLISH_SYSTEM).toMatch(/Do not remove criticism/);
  });

  it('lists every tool page on the Tools tab', () => {
    const hrefs = toolGroups.flatMap((g) => g.tools.map((t) => t.href));
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/tools/email-signature',
        '/tools/business-card',
        '/tools/link-page',
        '/tools/review-page',
        '/tools/past-due',
        '/tools/pdf',
        '/tools/ai',
      ]),
    );
  });
});
