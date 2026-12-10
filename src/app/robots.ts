import type { MetadataRoute } from 'next';
import { CANONICAL_ORIGIN, NAMED_CRAWLERS, PRIVATE_PATHS } from '@/lib/seo';

/**
 * Search engines and AI crawlers may read the public pages; member-only and account pages are kept out (audit,
 * 2026-10-27). The search and AI crawlers are also named one by one (search plan, 2026-12-10), so a later change to
 * the catch-all rule can't shut them out by accident.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS },
      { userAgent: NAMED_CRAWLERS, allow: '/', disallow: PRIVATE_PATHS },
    ],
    sitemap: `${CANONICAL_ORIGIN}/sitemap.xml`,
    host: CANONICAL_ORIGIN,
  };
}
