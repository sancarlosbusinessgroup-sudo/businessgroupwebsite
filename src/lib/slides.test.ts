import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SLIDES,
  canvaEmbedUrl,
  isCanvaShortLink,
  isCanvaUrl,
  isPresenterSlide,
  materialHref,
  materialKindLabel,
  PPTX_TYPE,
  PPT_TYPE,
  SLIDE_KEYS,
  UPLOAD_ACCEPT,
  chunk,
  formatBytes,
  officeViewerUrl,
  parseWebsite,
  parseYouTube,
  powerPointExt,
  resolveNotes,
  resolveSlides,
  resolveTimers,
  slideLabel,
  slideTime,
} from './slides';

describe('slide settings', () => {
  it('defaults: the owner’s standard deck, in agenda order (Procedures, effective October 19, 2026)', () => {
    expect(DEFAULT_SLIDES).toEqual([
      'welcome',
      'networking',
      'call_to_order',
      'visitor_path',
      'leadership',
      'infomercials',
      'guests',
      'statistics',
      'leaderboards',
      'champion',
      'five_minute',
      'ten_minute',
      'announcements',
      'adjourn',
    ]);
    // Still available to add per meeting, but not in the standard deck (owner, 2026-10-21).
    for (const k of ['agenda', 'asks', 'five_qa', 'ten_qa', 'visitors_thanks'] as const) {
      expect(SLIDE_KEYS).toContain(k);
      expect(DEFAULT_SLIDES).not.toContain(k);
    }
    expect([
      slideTime('networking'),
      slideTime('call_to_order'),
      slideTime('infomercials'),
      slideTime('five_qa'),
      slideTime('ten_minute'),
      slideTime('adjourn'),
    ]).toEqual(['8:15', '8:30', '8:33', '9:10', '9:11', '9:45']);
    expect(slideLabel('infomercials')).toBe('30-second infomercial and 30-second reporting');
    // Back in the standard deck after the infomercials (owner, 2026-10-24).
    expect(slideLabel('guests')).toBe('Introduction of Visitors');
    for (const k of SLIDE_KEYS) expect(slideLabel(k)).toMatch(/\w/);
  });

  it('settings saved with the old slide names still work', () => {
    expect(resolveSlides(['welcome', 'phones', 'roundtable', 'summary', 'events', 'closing'])).toEqual([
      'welcome',
      'call_to_order',
      'infomercials',
      'statistics',
      'announcements',
      'adjourn',
    ]);
    expect(resolveNotes({ roundtable: 'Shout-out', events: 'Mixer Friday' })).toEqual({ infomercials: 'Shout-out', announcements: 'Mixer Friday' });
  });

  it('extra slide text keeps only known slides with text', () => {
    expect(resolveNotes({ welcome: '  Happy holidays!  ', bogus: 'x', announcements: '', adjourn: 3 })).toEqual({ welcome: 'Happy holidays!' });
    expect(resolveNotes(null)).toEqual({});
    expect(resolveNotes(['welcome'])).toEqual({});
  });

  it('uses saved settings, dropping unknown and duplicate keys', () => {
    expect(resolveSlides(['welcome', 'bogus', 'ten_minute', 'welcome', 'five_minute'])).toEqual(['welcome', 'ten_minute', 'five_minute']);
  });

  it('falls back to the defaults when nothing valid is saved', () => {
    expect(resolveSlides(null)).toEqual(DEFAULT_SLIDES);
    expect(resolveSlides([])).toEqual(DEFAULT_SLIDES);
    expect(resolveSlides(['nope'])).toEqual(DEFAULT_SLIDES);
  });
});

describe('chunk', () => {
  it('splits a list into pages of n', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});

describe('parseYouTube', () => {
  it('reads the video id and start time from the usual link shapes', () => {
    expect(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ id: 'dQw4w9WgXcQ', start: 0 });
    expect(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=90')).toEqual({ id: 'dQw4w9WgXcQ', start: 90 });
    expect(parseYouTube('youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s')).toEqual({ id: 'dQw4w9WgXcQ', start: 90 });
    expect(parseYouTube('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toEqual({ id: 'dQw4w9WgXcQ', start: 0 });
    expect(parseYouTube('https://www.youtube.com/embed/dQw4w9WgXcQ?start=12')).toEqual({ id: 'dQw4w9WgXcQ', start: 12 });
    expect(parseYouTube('https://m.youtube.com/live/dQw4w9WgXcQ')).toEqual({ id: 'dQw4w9WgXcQ', start: 0 });
  });

  it('rejects anything that is not a YouTube video link', () => {
    expect(parseYouTube('https://vimeo.com/123')).toBeNull();
    expect(parseYouTube('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(parseYouTube('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseYouTube('not a link at all')).toBeNull();
  });
});

describe('parseWebsite', () => {
  it('accepts https website links (adding https:// when left out) and keeps long tracking links whole', () => {
    const long =
      'https://bbemaildelivery.com/bbext/?p=video_land&id=a09a5bf9-a634-4eea-ad4c-2c1d7bf630e0&beid=gm%3A2046e282-0926-44f0-a8a7-1b66fdbd851f&beaddr=viv%40example.com';
    expect(parseWebsite(long)).toBe(long);
    expect(parseWebsite('example.com/page')).toBe('https://example.com/page');
  });

  it('refuses insecure, odd or malformed links', () => {
    expect(parseWebsite('http://example.com')).toBeNull();
    expect(parseWebsite('javascript:alert(1)')).toBeNull();
    expect(parseWebsite('https://user:pass@example.com')).toBeNull();
    expect(parseWebsite('https://localhost/x')).toBeNull();
    expect(parseWebsite('not a link')).toBeNull();
    expect(parseWebsite(`https://example.com/${'a'.repeat(2001)}`)).toBeNull();
  });
});

describe('resolveTimers', () => {
  it('every timer is off unless saved as on (owner, 2026-10-22)', () => {
    expect(Object.values(resolveTimers(null)).every((v) => v === false)).toBe(true);
    const t = resolveTimers({ five_qa: true, ten_minute: true, ten_materials: true, bogus: true, ten_qa: 'yes', infomercials: false });
    expect(t.five_qa).toBe(true);
    expect(t.ten_minute).toBe(true);
    // The materials timers were removed (owner, 2026-12-07): an old saved switch is dropped.
    expect('ten_materials' in t).toBe(false);
    expect(t.ten_qa).toBe(false);
    expect(t.infomercials).toBe(false);
  });
});

describe('PowerPoint files (owner, 2026-10-27)', () => {
  it('recognises .ppt and .pptx by type, or by name when the computer gives no type', () => {
    expect(powerPointExt({ name: 'deck.pptx', type: PPTX_TYPE })).toBe('pptx');
    expect(powerPointExt({ name: 'deck.ppt', type: PPT_TYPE })).toBe('ppt');
    expect(powerPointExt({ name: 'Old Deck.PPT', type: '' })).toBe('ppt');
    expect(powerPointExt({ name: 'deck.pptx', type: 'application/octet-stream' })).toBe('pptx');
    expect(powerPointExt({ name: 'deck.pdf', type: 'application/pdf' })).toBeNull();
    expect(powerPointExt({ name: 'photo.png', type: 'image/png' })).toBeNull();
    expect(powerPointExt({ name: 'fake.pptx', type: 'image/png' })).toBeNull();
  });

  it('builds Microsoft viewer links with the file link fully encoded', () => {
    const file = 'https://x.supabase.co/storage/v1/object/sign/slide-media/m/d.pptx?token=a.b&x=1';
    expect(officeViewerUrl(file)).toBe(`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(file)}`);
    expect(officeViewerUrl(file, 'view')).toMatch(/^https:\/\/view\.officeapps\.live\.com\/op\/view\.aspx\?src=https%3A%2F%2F/);
    expect(UPLOAD_ACCEPT).toContain('.ppt');
    expect(UPLOAD_ACCEPT).toContain(PPTX_TYPE);
  });
});

describe('formatBytes (Admin → Presentation materials)', () => {
  it('shows sizes the way people read them', () => {
    expect(formatBytes(900)).toBe('900 B');
    expect(formatBytes(508_594)).toBe('497 KB');
    expect(formatBytes(3.4 * 1024 * 1024)).toBe('3.4 MB');
    expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB');
  });
});

describe('Canva links (owner, 2026-12-04)', () => {
  it('turns any Canva design link into the embed link', () => {
    expect(canvaEmbedUrl('https://www.canva.com/design/DAGabc123XY/Tok3n_abc-9/edit?utm_content=x&utm_source=sharebutton')).toBe(
      'https://www.canva.com/design/DAGabc123XY/Tok3n_abc-9/view?embed',
    );
    expect(canvaEmbedUrl('https://www.canva.com/design/DAGabc123XY/Tok3n_abc-9/view?utm_campaign=designshare')).toBe(
      'https://www.canva.com/design/DAGabc123XY/Tok3n_abc-9/view?embed',
    );
    expect(canvaEmbedUrl('canva.com/design/DAGabc123XY/watch')).toBe('https://www.canva.com/design/DAGabc123XY/view?embed');
    expect(canvaEmbedUrl('https://www.canva.com/design/DAGabc123XY/view?embed')).toBe('https://www.canva.com/design/DAGabc123XY/view?embed');
  });
  it('leaves other links alone', () => {
    expect(canvaEmbedUrl('https://www.canva.com/templates/')).toBeNull();
    expect(canvaEmbedUrl('https://example.org/design/DAGabc123XY/view')).toBeNull();
    expect(canvaEmbedUrl('https://mysite.my.canva.site/')).toBeNull();
    expect(canvaEmbedUrl('not a link')).toBeNull();
  });
  it('recognises stored Canva links and short links', () => {
    expect(isCanvaUrl('https://www.canva.com/design/DAGabc123XY/view?embed')).toBe(true);
    expect(isCanvaUrl('https://www.canva.com/design/DAGabc123XY/view')).toBe(false);
    expect(isCanvaUrl('https://example.org')).toBe(false);
    expect(isCanvaUrl(null)).toBe(false);
    expect(isCanvaShortLink('https://canva.link/abc123')).toBe(true);
    expect(isCanvaShortLink('canva.link/abc123')).toBe(true);
    expect(isCanvaShortLink('https://www.canva.com/design/x')).toBe(false);
  });
});

describe('presenter materials open in a new tab (owner, 2026-12-07)', () => {
  it('only the 5- and 10-minute presentation slides', () => {
    expect(isPresenterSlide('five_minute')).toBe(true);
    expect(isPresenterSlide('ten_minute')).toBe(true);
    expect(isPresenterSlide('five_qa')).toBe(false);
    expect(isPresenterSlide('statistics')).toBe(false);
  });

  it('a Canva link opens Canva itself, a website opens as given, files and videos go through the members-only page', () => {
    const canva = canvaEmbedUrl('https://www.canva.com/design/DAGabc123/xyzTOKEN9/edit')!;
    expect(materialHref('dec-7', { id: 'a', kind: 'link', url: canva })).toBe('https://www.canva.com/design/DAGabc123/xyzTOKEN9/view');
    expect(materialHref('dec-7', { id: 'a', kind: 'link', url: 'https://example.com/quote?embed=1' })).toBe('https://example.com/quote?embed=1');
    expect(materialHref('dec-7', { id: 'a', kind: 'link', url: null })).toBeNull();
    const id = '0b6f6a3e-1111-4222-8333-944455556666';
    for (const kind of ['pdf', 'powerpoint', 'image', 'youtube'])
      expect(materialHref('dec-7', { id, kind, url: 'https://storage.example/signed' })).toBe(`/present/dec-7/material/${id}`);
  });

  it('names the type under the title', () => {
    expect(materialKindLabel({ kind: 'link', url: canvaEmbedUrl('https://www.canva.com/design/DAGabc123/view') })).toBe('Canva presentation');
    expect(materialKindLabel({ kind: 'link', url: 'https://example.com' })).toBe('Website');
    expect(materialKindLabel({ kind: 'pdf', url: null, pageCount: 12 })).toBe('PDF · 12 pages');
    expect(materialKindLabel({ kind: 'pdf', url: null, pageCount: 1 })).toBe('PDF');
    expect(materialKindLabel({ kind: 'powerpoint', url: null })).toBe('PowerPoint');
    expect(materialKindLabel({ kind: 'youtube', url: null })).toBe('YouTube video');
    expect(materialKindLabel({ kind: 'image', url: null })).toBe('Image');
  });
});
