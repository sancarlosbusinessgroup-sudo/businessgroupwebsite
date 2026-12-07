'use client';

import { useMemo, useState } from 'react';
import { Pill } from '@/components/ui';
import { changeKindLabels, formatChangelogDay, formatChangelogMonth, groupChangelog, type ChangeKind, type ChangelogEntry } from '@/lib/changelog';

const kindTones: Record<ChangeKind, 'green' | 'teal' | 'amber' | 'red' | 'gray'> = {
  new: 'green',
  changed: 'teal',
  fixed: 'amber',
  removed: 'red',
  data: 'gray',
};

/** The changelog with a word search and a label filter (owner, 2026-12-08). */
export function ChangelogList({ entries }: { entries: readonly ChangelogEntry[] }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<ChangeKind | ''>('');

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return entries.filter(
      (e) => (!kind || e.kind === kind) && (!term || `${e.title} ${e.details ?? ''} ${e.date} ${formatChangelogDay(e.date)}`.toLowerCase().includes(term)),
    );
  }, [entries, q, kind]);
  const months = useMemo(() => groupChangelog(shown), [shown]);
  const filtered = shown.length !== entries.length;

  return (
    <div className="flex flex-col gap-6">
      <form role="search" aria-label="Filter the changelog" className="card flex flex-wrap items-end gap-4 p-[22px]" onSubmit={(e) => e.preventDefault()}>
        <div className="min-w-0 flex-[2_1_240px]">
          <label className="label" htmlFor="changelog-q">
            Search changes
          </label>
          <input
            id="changelog-q"
            type="search"
            className="field"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="A word, page or date"
            maxLength={100}
          />
        </div>
        <div className="min-w-0 flex-[1_1_180px]">
          <label className="label" htmlFor="changelog-kind">
            Show
          </label>
          <select id="changelog-kind" className="field" value={kind} onChange={(e) => setKind(e.target.value as ChangeKind | '')}>
            <option value="">All changes</option>
            {(Object.keys(changeKindLabels) as ChangeKind[]).map((k) => (
              <option key={k} value={k}>
                {changeKindLabels[k]}
              </option>
            ))}
          </select>
        </div>
      </form>

      <p className="text-ink-muted m-0" role="status">
        {filtered ? `${shown.length} of ${entries.length} changes` : `${entries.length} changes`} · dates in Pacific time
      </p>

      {months.length === 0 ? (
        <div className="card p-[22px]">
          <p className="m-0">No changes match. Try another word or pick “All changes”.</p>
        </div>
      ) : (
        months.map((m) => (
          <section key={m.key} aria-labelledby={`month-${m.key}`} className="card flex flex-col gap-5 p-[22px]">
            <h2 id={`month-${m.key}`} className="font-display m-0 text-[22px] font-extrabold">
              {formatChangelogMonth(m.key)}
            </h2>
            {m.days.map((d) => (
              <div key={d.date} className="flex flex-col gap-2.5">
                <h3 className="font-display text-heading m-0 text-base font-bold">
                  <time dateTime={d.date}>{formatChangelogDay(d.date)}</time>
                </h3>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  {d.entries.map((e, i) => (
                    <li key={`${e.title}-${i}`} className="border-line-soft flex flex-col gap-1 border-l-4 pl-3.5 sm:flex-row sm:items-start sm:gap-3">
                      <span className="shrink-0 sm:w-[92px]">
                        <Pill tone={kindTones[e.kind]}>{changeKindLabels[e.kind]}</Pill>
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="font-semibold">{e.title}</span>
                        {e.details ? <span className="text-ink-soft text-[15px]">{e.details}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
