import type { Metadata } from 'next';
import { requireMember } from '@/lib/auth';
import { ToolShell } from '@/components/tools/ToolShell';
import { PdfToolkit } from './PdfToolkit';

export const metadata: Metadata = { title: 'PDF toolkit', robots: { index: false, follow: false } };

/** Tools → PDF toolkit (owner, 2026-12-10, tool 16). Everything happens in the browser: files are never uploaded. */
export default async function PdfToolPage() {
  await requireMember('/tools/pdf');
  return (
    <ToolShell
      title="PDF toolkit"
      lead="Merge, split, shrink, turn photos into a PDF, and sign your own forms. Your files never leave your device: nothing is uploaded."
    >
      <PdfToolkit />
    </ToolShell>
  );
}
