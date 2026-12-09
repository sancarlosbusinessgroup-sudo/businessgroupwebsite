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
