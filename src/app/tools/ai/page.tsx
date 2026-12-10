import type { Metadata } from 'next';
import Link from 'next/link';
import { requireMember } from '@/lib/auth';
import { ToolShell } from '@/components/tools/ToolShell';
import { AI_DAILY_LIMIT, aiTools } from '@/lib/tools/ai-tools';

export const metadata: Metadata = { title: 'AI writing helpers', robots: { index: false, follow: false } };

/** Tools → AI writing helpers (owner, 2026-12-10, tools 21–32). */
export default async function AiToolsPage() {
  await requireMember('/tools/ai');
  const on = !!(process.env.GEMINI_API_KEY || process.env.ZAI_API_KEY);
  return (
    <ToolShell
      title="AI writing helpers"
      lead={`Drafts in seconds: you read them, change anything, and send them yourself. ${AI_DAILY_LIMIT} drafts a day each. Nothing you type is saved.`}
    >
      {!on ? (
        <p className="bg-amber-tint m-0 rounded-xl p-4 font-semibold" role="status">
          The AI helpers aren’t switched on yet: the website team is setting them up. You can look around; drafting starts once they’re on.
        </p>
      ) : null}
      <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {aiTools.map((t) => (
          <li key={t.id}>
            <Link href={`/tools/ai/${t.id}`} className="card hover:border-teal flex h-full flex-col gap-1.5 p-5 no-underline transition-colors">
              <span className="font-display text-heading text-lg font-extrabold">{t.title}</span>
              <span className="text-ink-soft text-[15px]">{t.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-ink-muted m-0 max-w-[760px] text-sm">
        How it works: your words go to an AI service (Google Gemini, or Z.ai if Gemini is busy) only to write the draft. The Gemini plan the site uses lets
        Google use what you send to improve its products, so leave out clients’ private details. Always check a draft before you send it: AI can get things
        wrong.
      </p>
    </ToolShell>
  );
}
