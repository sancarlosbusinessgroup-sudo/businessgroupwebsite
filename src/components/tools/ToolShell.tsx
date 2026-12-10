import Link from 'next/link';
import type { ReactNode } from 'react';

/** Common header for a tool page: breadcrumb back to Tools, title and one-line summary. */
export function ToolShell({ title, lead, children, wide = false }: { title: string; lead: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="bg-canvas">
      <div className={`container-site flex flex-col gap-6 pt-8 pb-16 ${wide ? '' : ''}`}>
        <div className="flex flex-col gap-2">
          <nav aria-label="Breadcrumb" className="text-ink-muted text-sm">
            <Link href="/tools">Tools</Link> / <span aria-current="page">{title}</span>
          </nav>
          <h1 className="h1 m-0">{title}</h1>
          <p className="text-ink-soft m-0 max-w-[760px] text-[17px]">{lead}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
