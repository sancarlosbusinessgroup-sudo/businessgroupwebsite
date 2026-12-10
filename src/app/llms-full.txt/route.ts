import { loadLlmsData } from '@/lib/data/llms';
import { llmsFullTxt } from '@/lib/seo';

/** /llms-full.txt: the group's facts, results, upcoming meetings and member list for AI tools. Rebuilt hourly. */
export const revalidate = 3600;

export async function GET() {
  return new Response(llmsFullTxt(await loadLlmsData()), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600' },
  });
}
