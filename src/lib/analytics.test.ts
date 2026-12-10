import { describe, expect, it } from 'vitest';
import { cleanAnalyticsUrl } from './analytics';

describe('cleanAnalyticsUrl', () => {
  it('leaves a plain page address alone', () => {
    expect(cleanAnalyticsUrl('https://example.org/')).toBe('https://example.org/');
    expect(cleanAnalyticsUrl('https://example.org/members/sample-member')).toBe('https://example.org/members/sample-member');
  });

  it('drops sign-in codes, invite codes and "come back to" addresses', () => {
    expect(cleanAnalyticsUrl('https://example.org/reset-password?code=abc123')).toBe('https://example.org/reset-password');
    expect(cleanAnalyticsUrl('https://example.org/auth/confirm?token_hash=abc&type=recovery')).toBe('https://example.org/auth/confirm');
    expect(cleanAnalyticsUrl('https://example.org/join?ref=XYZ789')).toBe('https://example.org/join');
    expect(cleanAnalyticsUrl('https://example.org/login?next=%2Fadmin%2Fmembers%2F42&notice=pending')).toBe('https://example.org/login');
  });

  it('keeps campaign tags and nothing else', () => {
    expect(cleanAnalyticsUrl('https://example.org/join?utm_source=meetup&ref=XYZ789&utm_medium=listing')).toBe(
      'https://example.org/join?utm_source=meetup&utm_medium=listing',
    );
    expect(cleanAnalyticsUrl('https://example.org/?utm_token=x&email=someone%40example.org&utm_campaign=spring')).toBe(
      'https://example.org/?utm_campaign=spring',
    );
  });

  it('hides the personal code in a guest survey link', () => {
    expect(cleanAnalyticsUrl('https://example.org/guest-survey/9f8e7d6c5b4a')).toBe('https://example.org/guest-survey/[token]');
    expect(cleanAnalyticsUrl('https://example.org/guest-survey/9f8e7d6c5b4a/thanks?x=1')).toBe('https://example.org/guest-survey/[token]/thanks');
    expect(cleanAnalyticsUrl('https://example.org/guest-survey')).toBe('https://example.org/guest-survey');
  });

  it('drops the part after "#"', () => {
    expect(cleanAnalyticsUrl('https://example.org/admin/guests#guests')).toBe('https://example.org/admin/guests');
  });

  it('never returns a query string for something that is not a full address', () => {
    expect(cleanAnalyticsUrl('/login?next=/admin')).toBe('/login');
    expect(cleanAnalyticsUrl('')).toBe('');
  });
});
