import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/auth';
import { ToolShell } from '@/components/tools/ToolShell';
import { aiToolById } from '@/lib/tools/ai-tools';
import { AiToolForm } from './AiToolForm';

type Props = { params: Promise<{ tool: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = aiToolById((await params).tool);
  return { title: t?.title ?? 'AI writing helper', robots: { index: false, follow: false } };
}

/** One AI writing helper (owner, 2026-12-10). The form and prompt come from src/lib/tools/ai-tools.ts. */
export default async function AiToolPage({ params }: Props) {
  const { tool } = await params;
  const t = aiToolById(tool);
  if (!t) notFound();
  await requireMember(`/tools/ai/${t.id}`);
  const fields = t.fields.map((f) => ({ ...f, options: f.options ? [...f.options] : undefined }));
  return (
    <ToolShell title={t.title} lead={t.summary}>
      <p className="m-0 text-sm">
        <Link href="/tools/ai">← All AI writing helpers</Link>
      </p>
      {t.notice ? (
        <p className="bg-amber-tint m-0 max-w-[760px] rounded-xl p-4 font-semibold" role="note">
          {t.notice}
        </p>
      ) : null}
      <AiToolForm toolId={t.id} fields={fields} on={!!(process.env.GEMINI_API_KEY || process.env.ZAI_API_KEY)} />
    </ToolShell>
  );
}
