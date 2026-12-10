import { loadLlmsData } from '@/lib/data/llms';
import { llmsTxt } from '@/lib/seo';

/** /llms.txt: a short map of the site for AI tools (llmstxt.org). Rebuilt at most once an hour. */
export const revalidate = 3600;

export async function GET() {
  return new Response(llmsTxt(await loadLlmsData()), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600' },
  });
}
