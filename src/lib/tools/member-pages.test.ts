import { describe, expect, it } from 'vitest';
import { buttonHref, isGoogleReviewUrl, joinAnswers, linkPageSchema, newButtonId, readButtons, reviewPageSchema, starterButtons } from './member-pages';

describe('member pages (owner, 2026-12-10)', () => {
  it('turns each button kind into the right link, and refuses values that do not fit', () => {
    expect(buttonHref({ kind: 'call', value: '(650) 555-0123' })).toBe('tel:6505550123');
    expect(buttonHref({ kind: 'text', value: '+1 650 555 0123' })).toBe('sms:+16505550123');
    expect(buttonHref({ kind: 'email', value: 'me@biz.example' })).toBe('mailto:me@biz.example');
    expect(buttonHref({ kind: 'website', value: 'https://biz.example/x' })).toBe('https://biz.example/x');
    expect(buttonHref({ kind: 'website', value: 'http://biz.example' })).toBeNull();
    expect(buttonHref({ kind: 'website', value: 'javascript:alert(1)' })).toBeNull();
    expect(buttonHref({ kind: 'call', value: 'call me' })).toBeNull();
    expect(buttonHref({ kind: 'email', value: 'not an email' })).toBeNull();
  });

  it('accepts only Google review links for the review page (same rule as the database)', () => {
    for (const ok of [
      'https://g.page/r/CbAbc123xyz/review',
      'https://search.google.com/local/writereview?placeid=ChIJabc_123-xyz',
      'https://maps.app.goo.gl/AbC123',
      'https://www.google.com/maps/place/Bay+Homes/@37.5,-122.2',
    ])
      expect(isGoogleReviewUrl(ok)).toBe(true);
    for (const bad of ['https://evil.example/g.page/r/x', 'http://g.page/r/abc/review', 'https://g.page.evil.example/r/abc', 'javascript:alert(1)', ''])
      expect(isGoogleReviewUrl(bad)).toBe(false);
    expect(reviewPageSchema.safeParse({ businessName: 'Bay Homes', googleReviewUrl: 'https://example.com', showOnProfile: true }).success).toBe(false);
    expect(reviewPageSchema.safeParse({ businessName: 'Bay Homes', googleReviewUrl: 'https://g.page/r/CbAbc/review', showOnProfile: true }).success).toBe(true);
  });

  it('checks the link page: business name, up to 20 buttons, each valid', () => {
    const page = {
      businessName: 'Bay Homes',
      headline: '',
      theme: 'teal' as const,
      showOnProfile: true,
      buttons: [{ id: 'b1', kind: 'website' as const, label: 'Website', value: 'https://biz.example' }],
    };
    const ok = linkPageSchema.safeParse(page);
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.headline).toBeNull();
    expect(linkPageSchema.safeParse({ ...page, businessName: ' ' }).success).toBe(false);
    expect(linkPageSchema.safeParse({ ...page, theme: 'pink' }).success).toBe(false);
    expect(linkPageSchema.safeParse({ ...page, buttons: [{ ...page.buttons[0], value: 'http://biz.example' }] }).success).toBe(false);
    expect(linkPageSchema.safeParse({ ...page, buttons: Array.from({ length: 21 }, (_, i) => ({ ...page.buttons[0], id: `b${i}` })) }).success).toBe(false);
  });

  it('starts a new page from the profile and reads stored buttons safely', () => {
    expect(starterButtons({ website: 'bayhomes.example', phone: '(650) 555-0123', email: 'me@biz.example' }).map((b) => b.kind)).toEqual([
      'call',
      'email',
      'website',
    ]);
    expect(starterButtons({ website: 'http://bayhomes.example' })[0]?.value).toBe('https://bayhomes.example');
    expect(
      readButtons([
        { id: 'b1', kind: 'website', label: 'Site', value: 'https://a.example' },
        { id: 'x', kind: 'website', label: 'Bad', value: 'javascript:1' },
        'junk',
      ]),
    ).toHaveLength(1);
    expect(readButtons(null)).toEqual([]);
    expect(newButtonId([{ id: 'b1' }, { id: 'b2' }])).toBe('b3');
  });

  it('joins the client’s answers into one review, in their own words', () => {
    expect(joinAnswers({ q1: 'Fixed our roof', q2: 'Fast and tidy!', q3: '' })).toBe('Fixed our roof. Fast and tidy!');
    expect(joinAnswers({})).toBe('');
  });
});
