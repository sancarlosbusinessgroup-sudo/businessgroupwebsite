import { describe, expect, it } from 'vitest';
import { adminGuideVideos, memberGuideVideos } from './content';
import { FULL_TOUR_SLUG, chapterPath, chapterSlug, linkedChapter } from './video-guides';

describe('video guide chapter links', () => {
  it('drops the chapter number from the file name', () => {
    expect(chapterSlug('10-guests')).toBe('guests');
    expect(chapterSlug('01-logging-in')).toBe('logging-in');
    expect(chapterSlug('members-guide-full')).toBe('members-guide-full');
  });

  it('gives every chapter of each guide its own link, none clashing with the full tour', () => {
    for (const guide of [memberGuideVideos, adminGuideVideos]) {
      const slugs = guide.chapters.map((c) => chapterSlug(c.file));
      expect(new Set(slugs).size).toBe(slugs.length);
      expect(slugs).not.toContain(FULL_TOUR_SLUG);
      for (const s of slugs) expect(s).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('only accepts chapters that exist', () => {
    const slugs = ['guests', 'members'];
    expect(linkedChapter('guests', slugs)).toBe('guests');
    expect(linkedChapter(['members', 'guests'], slugs)).toBe('members');
    expect(linkedChapter('nope', slugs)).toBeNull();
    expect(linkedChapter('', slugs)).toBeNull();
    expect(linkedChapter(undefined, slugs)).toBeNull();
    expect(linkedChapter('//evil.example', slugs)).toBeNull();
  });

  it('builds the chapter address on the same page', () => {
    expect(chapterPath('/admin/video-guides', 'guests')).toBe('/admin/video-guides?chapter=guests');
    expect(chapterPath('/video-guides', 'full-tour')).toBe('/video-guides?chapter=full-tour');
  });
});

describe('YouTube switch-over (owner, 2026-12-10)', () => {
  it('plays from YouTube only for videos with a valid id', async () => {
    const { youTubeIdFor, youTubeEmbedUrl, parseYouTubeId } = await import('./video-guides');
    const ids = { 'members-guide/01-logging-in': 'dQw4w9WgXcQ', 'members-guide/02-onboarding': 'bad id' };
    expect(youTubeIdFor('members-guide', '01-logging-in', ids)).toBe('dQw4w9WgXcQ');
    expect(youTubeIdFor('members-guide', '02-onboarding', ids)).toBeNull();
    expect(youTubeIdFor('admins-guide', '01-logging-in', ids)).toBeNull();
    expect(youTubeEmbedUrl('dQw4w9WgXcQ')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    for (const link of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
      'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'dQw4w9WgXcQ',
    ])
      expect(parseYouTubeId(link)).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://vimeo.com/123')).toBeNull();
  });
});
