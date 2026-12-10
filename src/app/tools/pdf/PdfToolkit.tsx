'use client';

import { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { dataUrlToBytes, download } from '@/components/tools/client';
import { drawPage, openPdf, pageToJpeg } from '@/components/tools/pdfjs';
import {
  PDF_MAX_BYTES,
  extractPages,
  imagesToPdf,
  mergePdfs,
  pageCount,
  parseRanges,
  pdfName,
  rotatePages,
  splitEveryPage,
  stampSignature,
} from '@/lib/tools/pdf-tools';

type Job = 'merge' | 'split' | 'shrink' | 'images' | 'rotate' | 'sign';
const jobs: { value: Job; label: string; help: string }[] = [
  { value: 'merge', label: 'Merge', help: 'Join several PDFs into one, in the order you choose.' },
  { value: 'split', label: 'Split or pick pages', help: 'Keep only some pages, or save every page as its own file.' },
  { value: 'shrink', label: 'Make smaller', help: 'Shrink a large PDF for email. Pages become pictures, so text can’t be selected afterwards.' },
  { value: 'images', label: 'Photos to PDF', help: 'Turn photos or scans (JPG or PNG) into one PDF, one per page.' },
  { value: 'rotate', label: 'Rotate', help: 'Turn pages that came out sideways or upside down.' },
  { value: 'sign', label: 'Sign', help: 'Draw or type your signature and place it on your own document.' },
];

const readBytes = async (f: File) => new Uint8Array(await f.arrayBuffer());
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function useMsg() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return { msg, ok: (text: string) => setMsg({ ok: true, text }), err: (text: string) => setMsg({ ok: false, text }), clear: () => setMsg(null) };
}

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  return (
    <p role="status" aria-live="polite" className={`m-0 min-h-6 text-[15px] font-semibold ${msg?.ok ? 'text-green-ink' : 'text-red'}`}>
      {msg?.text ?? ''}
    </p>
  );
}

function tooBig(files: File[]): string | null {
  const big = files.find((f) => f.size > PDF_MAX_BYTES);
  return big ? `${big.name} is over 50 MB. Try a smaller file.` : null;
}

export function PdfToolkit() {
  const [job, setJob] = useState<Job>('merge');
  const current = jobs.find((j) => j.value === job)!;
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="PDF tools" className="bg-line-soft flex flex-wrap gap-1.5 self-start rounded-[22px] p-1">
        {jobs.map((j) => (
          <button
            key={j.value}
            type="button"
            role="tab"
            aria-selected={job === j.value}
            aria-controls="pdf-panel"
            id={`pdf-tab-${j.value}`}
            onClick={() => setJob(j.value)}
            className={`font-display flex min-h-11 cursor-pointer items-center rounded-full border-0 px-4 text-sm font-bold ${job === j.value ? 'bg-surface text-heading' : 'text-ink-muted bg-transparent'}`}
          >
            {j.label}
          </button>
        ))}
      </div>
      <section id="pdf-panel" role="tabpanel" aria-labelledby={`pdf-tab-${job}`} className="card flex flex-col gap-4 p-6">
        <p className="text-ink-soft m-0">{current.help}</p>
        {job === 'merge' ? <Merge /> : null}
        {job === 'split' ? <Split /> : null}
        {job === 'shrink' ? <Shrink /> : null}
        {job === 'images' ? <Images /> : null}
        {job === 'rotate' ? <Rotate /> : null}
        {job === 'sign' ? <Sign /> : null}
      </section>
      <p className="text-ink-muted m-0 text-sm">Works with ordinary PDFs. Password-protected PDFs need their password removed first.</p>
    </div>
  );
}

function FilePick({
  id,
  label,
  multiple = false,
  accept = 'application/pdf,.pdf',
  onFiles,
}: {
  id: string;
  label: string;
  multiple?: boolean;
  accept?: string;
  onFiles: (f: File[]) => void;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} type="file" accept={accept} multiple={multiple} className="field py-2.5" onChange={(e) => onFiles(Array.from(e.target.files ?? []))} />
    </div>
  );
}

function Merge() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const m = useMsg();
  const move = (i: number, by: number) =>
    setFiles((f) => {
      const j = i + by;
      if (j < 0 || j >= f.length) return f;
      const n = [...f];
      [n[i], n[j]] = [n[j]!, n[i]!];
      return n;
    });
  return (
    <>
      <FilePick id="merge-files" label="Choose two or more PDFs" multiple onFiles={(f) => (setFiles((x) => [...x, ...f]), m.clear())} />
      {files.length ? (
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-6">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 break-all">
                  {f.name} <span className="text-ink-muted text-sm">({size(f.size)})</span>
                </span>
                <button type="button" className="btn btn-outline btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${f.name} up`}>
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={i === files.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label={`Move ${f.name} down`}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}
                  aria-label={`Remove ${f.name}`}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={busy}
        onClick={async () => {
          if (files.length < 2) return m.err('Choose at least two PDFs.');
          const big = tooBig(files);
          if (big) return m.err(big);
          setBusy(true);
          try {
            const out = await mergePdfs(await Promise.all(files.map(readBytes)));
            download(out, pdfName(files[0]!.name, 'merged'));
            m.ok(`Merged ${files.length} files (${size(out.length)}).`);
          } catch {
            m.err('One of these files couldn’t be read. Is it a password-protected or damaged PDF?');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Merging…' : 'Merge and download'}
      </button>
      <Msg msg={m.msg} />
    </>
  );
}

function usePdf() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState(0);
  const m = useMsg();
  const pick = async (f: File[]) => {
    m.clear();
    const first = f[0] ?? null;
    setFile(first);
    setPages(0);
    if (!first) return;
    if (first.size > PDF_MAX_BYTES) return m.err('That file is over 50 MB.');
    try {
      setPages(await pageCount(await readBytes(first)));
    } catch {
      m.err('That file couldn’t be read. Is it a password-protected or damaged PDF?');
    }
  };
  return { file, pages, pick, m };
}

function Split() {
  const { file, pages, pick, m } = usePdf();
  const [ranges, setRanges] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <FilePick id="split-file" label="Choose a PDF" onFiles={pick} />
      {pages ? <p className="m-0">{pages} pages.</p> : null}
      <div>
        <label className="label" htmlFor="split-ranges">
          Pages to keep
        </label>
        <input
          id="split-ranges"
          className="field"
          value={ranges}
          onChange={(e) => setRanges(e.target.value)}
          placeholder="1-3, 5, 8-"
          aria-describedby="split-help"
        />
        <p className="help m-0" id="split-help">
          Numbers and ranges, separated by commas. “8-” means page 8 to the end.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !file}
          onClick={async () => {
            if (!file) return;
            const idx = parseRanges(ranges, pages);
            if (!idx) return m.err(`Enter pages between 1 and ${pages}, like 1-3, 5.`);
            setBusy(true);
            try {
              download(await extractPages(await readBytes(file), idx), pdfName(file.name, 'pages'));
              m.ok(`Saved ${idx.length} page${idx.length === 1 ? '' : 's'}.`);
            } catch {
              m.err('That file couldn’t be split.');
            } finally {
              setBusy(false);
            }
          }}
        >
          Keep these pages
        </button>
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy || !file}
          onClick={async () => {
            if (!file) return;
            setBusy(true);
            try {
              const parts = await splitEveryPage(await readBytes(file));
              parts.forEach((p, i) => setTimeout(() => download(p, pdfName(file.name, `page-${i + 1}`)), i * 300));
              m.ok(`Saving ${parts.length} files. Your browser may ask to allow several downloads.`);
            } catch {
              m.err('That file couldn’t be split.');
            } finally {
              setBusy(false);
            }
          }}
        >
          Every page as its own file
        </button>
      </div>
      <Msg msg={m.msg} />
    </>
  );
}

function Shrink() {
  const { file, pages, pick, m } = usePdf();
  const [level, setLevel] = useState<'email' | 'print'>('email');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  return (
    <>
      <FilePick id="shrink-file" label="Choose a PDF" onFiles={pick} />
      <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
        <legend className="label">How small</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="shrink-level" checked={level === 'email'} onChange={() => setLevel('email')} /> Smallest, for email and screens
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="shrink-level" checked={level === 'print'} onChange={() => setLevel('print')} /> Clearer, still good for printing
        </label>
      </fieldset>
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={busy || !file || !pages}
        onClick={async () => {
          if (!file) return;
          setBusy(true);
          try {
            const src = await openPdf(await readBytes(file));
            const out = await PDFDocument.create();
            for (let n = 1; n <= src.numPages; n++) {
              setProgress(`Page ${n} of ${src.numPages}…`);
              const j = await pageToJpeg(src, n, level === 'email' ? 110 : 170, level === 'email' ? 0.6 : 0.78);
              const img = await out.embedJpg(j.bytes);
              out.addPage([j.width, j.height]).drawImage(img, { x: 0, y: 0, width: j.width, height: j.height });
            }
            await src.destroy();
            const bytes = await out.save();
            setProgress('');
            if (bytes.length >= file.size) m.err(`It didn’t get smaller (${size(file.size)}). This file is already compact.`);
            else {
              download(bytes, pdfName(file.name, 'smaller'));
              m.ok(`${size(file.size)} → ${size(bytes.length)}.`);
            }
          } catch {
            setProgress('');
            m.err('That file couldn’t be shrunk.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Working…' : 'Make smaller and download'}
      </button>
      <p className="text-ink-muted m-0 text-sm" aria-live="polite">
        {progress}
      </p>
      <Msg msg={m.msg} />
    </>
  );
}

function Images() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const m = useMsg();
  return (
    <>
      <FilePick id="img-files" label="Choose photos (JPG or PNG)" multiple accept="image/jpeg,image/png" onFiles={(f) => (setFiles(f), m.clear())} />
      {files.length ? (
        <p className="m-0">
          {files.length} photo{files.length === 1 ? '' : 's'}, in the order chosen.
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={busy}
        onClick={async () => {
          if (!files.length) return m.err('Choose at least one photo.');
          const bad = files.find((f) => !/^image\/(jpeg|png)$/.test(f.type));
          if (bad) return m.err(`${bad.name} isn’t a JPG or PNG.`);
          if (tooBig(files)) return m.err(tooBig(files)!);
          setBusy(true);
          try {
            const out = await imagesToPdf(
              await Promise.all(files.map(async (f) => ({ bytes: await readBytes(f), type: f.type === 'image/png' ? ('png' as const) : ('jpg' as const) }))),
            );
            download(out, pdfName(files[0]!.name, 'photos'));
            m.ok(`Made a ${files.length}-page PDF (${size(out.length)}).`);
          } catch {
            m.err('One of these photos couldn’t be read.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Working…' : 'Make the PDF'}
      </button>
      <Msg msg={m.msg} />
    </>
  );
}

function Rotate() {
  const { file, pages, pick, m } = usePdf();
  const [by, setBy] = useState<90 | 180 | 270>(90);
  const [which, setWhich] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <FilePick id="rotate-file" label="Choose a PDF" onFiles={pick} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="rotate-by">
            Turn
          </label>
          <select id="rotate-by" className="field" value={by} onChange={(e) => setBy(Number(e.target.value) as 90 | 180 | 270)}>
            <option value={90}>A quarter turn clockwise</option>
            <option value={180}>Upside down</option>
            <option value={270}>A quarter turn anticlockwise</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rotate-pages">
            Pages (empty for all)
          </label>
          <input id="rotate-pages" className="field" value={which} onChange={(e) => setWhich(e.target.value)} placeholder="2, 4-5" />
        </div>
      </div>
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={busy || !file}
        onClick={async () => {
          if (!file) return;
          const idx = which.trim() ? parseRanges(which, pages) : [];
          if (!idx) return m.err(`Enter pages between 1 and ${pages}, or leave it empty for all.`);
          setBusy(true);
          try {
            download(await rotatePages(await readBytes(file), by, idx), pdfName(file.name, 'rotated'));
            m.ok('Rotated.');
          } catch {
            m.err('That file couldn’t be rotated.');
          } finally {
            setBusy(false);
          }
        }}
      >
        Rotate and download
      </button>
      <Msg msg={m.msg} />
    </>
  );
}

/** Draw-or-type signature, then tap where it goes on a page preview. */
function Sign() {
  const { file, pages, pick, m } = usePdf();
  const [mode, setMode] = useState<'draw' | 'type'>('draw');
  const [typed, setTyped] = useState('');
  const [page, setPage] = useState(1);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const [width, setWidth] = useState(0.3);
  const [busy, setBusy] = useState(false);
  const pad = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const drawn = useRef(false);

  useEffect(() => {
    if (!file || !pages || !preview.current) return;
    let live = true;
    (async () => {
      const doc = await openPdf(await readBytes(file));
      if (live && preview.current)
        await drawPage(doc, Math.min(page, pages), preview.current, Math.min(560, (preview.current.parentElement?.clientWidth ?? 560) - 4));
      await doc.destroy();
    })().catch(() => m.err('That page couldn’t be shown.'));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, pages, page]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  };

  async function signaturePng(): Promise<Uint8Array | null> {
    if (mode === 'draw') {
      if (!drawn.current || !pad.current) return null;
      return dataUrlToBytes(pad.current.toDataURL('image/png'));
    }
    const t = typed.trim();
    if (!t) return null;
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 220;
    const ctx = c.getContext('2d')!;
    ctx.font = 'italic 110px "Brush Script MT", "Segoe Script", "Snell Roundhand", cursive';
    ctx.fillStyle = '#0b2a6b';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, 20, 115, 860);
    return dataUrlToBytes(c.toDataURL('image/png'));
  }

  return (
    <>
      <FilePick id="sign-file" label="Choose your PDF" onFiles={(f) => (setSpot(null), setPage(1), pick(f))} />
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="label">Your signature</legend>
        <div className="flex gap-4">
          <label className="flex items-center gap-2">
            <input type="radio" name="sig-mode" checked={mode === 'draw'} onChange={() => setMode('draw')} /> Draw it
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="sig-mode" checked={mode === 'type'} onChange={() => setMode('type')} /> Type it
          </label>
        </div>
        {mode === 'draw' ? (
          <div className="flex flex-col gap-2">
            <canvas
              ref={pad}
              width={900}
              height={240}
              aria-label="Signature pad: draw your signature with your finger or mouse"
              className="border-line w-full max-w-[520px] touch-none rounded-lg border bg-white"
              onPointerDown={(e) => {
                drawing.current = true;
                const ctx = e.currentTarget.getContext('2d')!;
                const p = pos(e);
                ctx.lineWidth = 5;
                ctx.lineCap = 'round';
                ctx.strokeStyle = '#0b2a6b';
                ctx.beginPath();
                ctx.moveTo(p.x, p.y);
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!drawing.current) return;
                const ctx = e.currentTarget.getContext('2d')!;
                const p = pos(e);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
                drawn.current = true;
              }}
              onPointerUp={() => {
                drawing.current = false;
              }}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm self-start"
              onClick={() => {
                const c = pad.current;
                c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                drawn.current = false;
              }}
            >
              Clear
            </button>
          </div>
        ) : (
          <div>
            <label className="sr-only" htmlFor="sig-typed">
              Type your name
            </label>
            <input
              id="sig-typed"
              className="field max-w-[520px]"
              maxLength={60}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Your full name"
            />
          </div>
        )}
      </fieldset>
      {pages ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="label" htmlFor="sign-page">
                Page
              </label>
              <input
                id="sign-page"
                type="number"
                min={1}
                max={pages}
                className="field w-28"
                value={page}
                onChange={(e) => (setPage(Math.min(Math.max(1, Number(e.target.value) || 1), pages)), setSpot(null))}
              />
            </div>
            <div>
              <label className="label" htmlFor="sign-size">
                Signature size
              </label>
              <input id="sign-size" type="range" min={0.12} max={0.6} step={0.02} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
            </div>
          </div>
          <p className="m-0 font-semibold">Tap the page where your signature goes.</p>
          <div className="relative self-start">
            <canvas
              ref={preview}
              aria-label={`Page ${page} of your PDF. Tap to choose where the signature goes.`}
              className="border-line block cursor-crosshair rounded border bg-white"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setSpot({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
              }}
            />
            {spot ? (
              <span
                aria-hidden="true"
                className="border-teal bg-teal-tint/60 pointer-events-none absolute rounded border-2 border-dashed"
                style={{ left: `${(spot.x - width / 2) * 100}%`, top: `calc(${spot.y * 100}% - 4%)`, width: `${width * 100}%`, height: '8%' }}
              />
            ) : null}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={busy || !file}
        onClick={async () => {
          if (!file) return;
          const png = await signaturePng();
          if (!png) return m.err(mode === 'draw' ? 'Draw your signature first.' : 'Type your name first.');
          if (!spot) return m.err('Tap the page where the signature goes.');
          setBusy(true);
          try {
            download(await stampSignature(await readBytes(file), png, page - 1, spot.x, spot.y, width), pdfName(file.name, 'signed'));
            m.ok('Signed copy saved. Check it before you send it.');
          } catch {
            m.err('That file couldn’t be signed.');
          } finally {
            setBusy(false);
          }
        }}
      >
        Sign and download
      </button>
      <p className="text-ink-muted m-0 text-sm">
        This places a picture of your signature on your own document. It isn’t a certified e-signature service with an audit trail.
      </p>
      <Msg msg={m.msg} />
    </>
  );
}
