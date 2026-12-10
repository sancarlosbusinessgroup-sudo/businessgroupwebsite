'use client';

import { useState } from 'react';
import { runAiTool } from '@/app/actions/tools';
import { CopyButton } from '@/components/tools/client';
import { AI_INPUT_MAX, type AiField } from '@/lib/tools/ai-tools';

/** The form for one AI helper, and the draft it returns (editable, copy, email). */
export function AiToolForm({ toolId, fields, on }: { toolId: string; fields: AiField[]; on: boolean }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.kind === 'select' ? (f.options?.[0] ?? '') : ''])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const errs: Record<string, string> = {};
    for (const f of fields) if (f.required && !values[f.name]?.trim()) errs[f.name] = `Fill in “${f.label}”`;
    setErrors(errs);
    if (Object.keys(errs).length) {
      setMsg({ ok: false, text: 'Check the highlighted fields.' });
      return;
    }
    setBusy(true);
    setMsg(null);
    const r = await runAiTool(toolId, values);
    setBusy(false);
    if (r.ok) {
      setDraft(r.text);
      setMsg({ ok: true, text: `Draft ready. ${r.left} AI draft${r.left === 1 ? '' : 's'} left today. Read it over before you send it.` });
    } else {
      setErrors(r.errors ?? {});
      setMsg({ ok: false, text: r.message });
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        noValidate
        className="card flex flex-col gap-4 p-6"
        aria-label="Your details"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {fields.map((f) => {
          const id = `ai-${f.name}`;
          const err = errors[f.name];
          const common = {
            id,
            name: f.name,
            className: f.kind === 'textarea' ? 'field min-h-[140px]' : 'field',
            value: values[f.name] ?? '',
            'aria-invalid': err ? true : undefined,
            'aria-describedby': err ? `${id}-err` : f.help ? `${id}-help` : undefined,
            'aria-required': f.required || undefined,
          };
          return (
            <div key={f.name}>
              <label className="label" htmlFor={id}>
                {f.label}
                {f.required ? (
                  <span className="text-red" aria-hidden="true">
                    {' '}
                    *
                  </span>
                ) : null}
              </label>
              {f.kind === 'textarea' ? (
                <textarea
                  {...common}
                  maxLength={f.max ?? AI_INPUT_MAX}
                  placeholder={f.placeholder}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              ) : f.kind === 'select' ? (
                <select {...common} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}>
                  {f.options?.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  {...common}
                  maxLength={f.max ?? 200}
                  placeholder={f.placeholder}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              )}
              {err ? (
                <p className="error-text m-0" id={`${id}-err`}>
                  {err}
                </p>
              ) : f.help ? (
                <p className="help m-0" id={`${id}-help`}>
                  {f.help}
                </p>
              ) : null}
            </div>
          );
        })}
        <button type="submit" className="btn btn-primary self-start" disabled={busy}>
          {busy ? 'Writing…' : draft ? 'Write another version' : 'Write a draft'}
        </button>
        {!on ? <p className="text-ink-muted m-0 text-sm">The AI helpers switch on once the website team adds them.</p> : null}
        <p role="status" aria-live="polite" className={`m-0 min-h-6 text-[15px] font-semibold ${msg?.ok ? 'text-green-ink' : 'text-red'}`}>
          {msg?.text ?? ''}
        </p>
      </form>
      <section className="card flex flex-col gap-3 p-6" aria-labelledby="ai-draft-h">
        <h2 id="ai-draft-h" className="h3 m-0">
          Your draft
        </h2>
        <label className="sr-only" htmlFor="ai-draft">
          Draft text, edit before sending
        </label>
        <textarea
          id="ai-draft"
          className="field min-h-[320px]"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Your draft appears here. Change anything you like."
        />
        <div className="flex flex-wrap gap-2">
          <CopyButton text={draft} label="Copy" />
          <a
            className={`btn btn-outline btn-sm ${draft ? '' : 'pointer-events-none opacity-50'}`}
            aria-disabled={!draft}
            href={draft ? `mailto:?body=${encodeURIComponent(draft)}` : undefined}
          >
            Open in my email
          </a>
        </div>
      </section>
    </div>
  );
}
