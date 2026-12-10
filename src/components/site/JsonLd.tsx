/** Structured data for search engines and AI tools (audit 2026-10-27; search plan 2026-12-10). A script tag; nothing visible. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  // The JSON is built from our own data by lib/seo.ts, and "<" is escaped so it can't close the tag.
  // eslint-disable-next-line react/no-danger
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
