import { describe, expect, it } from 'vitest';
import { suggestionKinds, websiteSuggestionSchema } from './validation';

// "Suggest a Website Change" pop-up (owner, 2026-12-08).
describe('website suggestion form', () => {
  it('needs a kind and the suggestion; the page is optional', () => {
    const ok = websiteSuggestionSchema.safeParse({ kind: 'problem', area: '', suggestion: '  The RSVP button does nothing  ', pagePath: '/meetings' });
    expect(ok.success && ok.data).toEqual({ kind: 'problem', area: undefined, suggestion: 'The RSVP button does nothing', pagePath: '/meetings' });
    expect(websiteSuggestionSchema.safeParse({ kind: 'change', suggestion: '   ' }).success).toBe(false);
    expect(websiteSuggestionSchema.safeParse({ kind: 'other', suggestion: 'x' }).success).toBe(false);
  });

  it('keeps only a site path as the page it came from', () => {
    const r = websiteSuggestionSchema.safeParse({ kind: 'new', suggestion: 'x', pagePath: 'https://evil.example/x' });
    expect(r.success && r.data.pagePath).toBeUndefined();
  });

  it('offers the three kinds in order', () => {
    expect(suggestionKinds.map((k) => k.value)).toEqual(['problem', 'change', 'new']);
  });
});
