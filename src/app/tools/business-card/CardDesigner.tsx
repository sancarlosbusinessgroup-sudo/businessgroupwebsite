'use client';

import { useEffect, useRef, useState } from 'react';
import { saveToolSettings, type ToolResult } from '@/app/actions/tools';
import { StatusLine, dataUrlToBytes, download, imageAsPng, qrDataUrl } from '@/components/tools/client';
import { drawPage, openPdf } from '@/components/tools/pdfjs';
import type { ToolProfile } from '@/lib/data/tools';
import {
  buildPrintPdf,
  buildSheetPdf,
  cardBacks,
  cardDesigns,
  cardLayouts,
  designBacks,
  type CardBack,
  type CardInput,
  type CardLayout,
} from '@/lib/tools/card';

type Props = { me: ToolProfile; referLine: string; qrTargets: { value: string; label: string }[]; saved: Record<string, unknown> | null };

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);

/** Draws the card PDF's pages into the preview canvases. */
async function renderPdfPages(bytes: Uint8Array, canvases: (HTMLCanvasElement | null)[]) {
  const doc = await openPdf(bytes);
  try {
    for (let i = 0; i < canvases.length && i < doc.numPages; i++) {
      const canvas = canvases[i];
      if (canvas) await drawPage(doc, i + 1, canvas, Math.min(canvas.parentElement?.clientWidth ? canvas.parentElement.clientWidth - 16 : 420, 520));
    }
  } finally {
    await doc.destroy();
  }
}

export function CardDesigner({ me, referLine, qrTargets, saved }: Props) {
  const s = saved ?? {};
  const [layout, setLayout] = useState<CardLayout>((str(s.layout, me.logoUrl ? 'logo-left' : me.photoUrl ? 'photo-left' : 'band') as CardLayout) || 'band');
  const [back, setBack] = useState<CardBack>((str(s.back, 'qr') as CardBack) || 'qr');
  const [color, setColor] = useState(str(s.color, '#006d6d'));
  const [name, setName] = useState(str(s.name, me.name));
  const [title, setTitle] = useState(str(s.title, me.category));
  const [business, setBusiness] = useState(str(s.business, me.business));
  const [phone, setPhone] = useState(str(s.phone, me.phone));
  const [email, setEmail] = useState(str(s.email, me.email));
  const [website, setWebsite] = useState(str(s.website, me.website));
  const [licence, setLicence] = useState(str(s.licence));
  const [tagline, setTagline] = useState(str(s.tagline, 'Scan to save my contact and see my links'));
  const [backText, setBackText] = useState(str(s.backText, referLine.slice(0, 200)));
  const [qrTarget, setQrTarget] = useState(str(s.qrTarget, qrTargets[0]?.value ?? me.profileUrl));
  const [badge, setBadge] = useState(typeof s.badge === 'boolean' ? s.badge : true);
  const [images, setImages] = useState<{ photo: Uint8Array | null; logo: Uint8Array | null; loaded: boolean }>({ photo: null, logo: null, loaded: false });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ToolResult | null>(null);
  const front = useRef<HTMLCanvasElement | null>(null);
  const backCanvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([imageAsPng(me.photoUrl, 600, true), imageAsPng(me.logoUrl, 800)]).then(([photo, logo]) => {
      if (live) setImages({ photo, logo, loaded: true });
    });
    return () => {
      live = false;
    };
  }, [me.photoUrl, me.logoUrl]);

  const input = async (): Promise<CardInput> => ({
    layout,
    back,
    color,
    name,
    title,
    business,
    phone,
    email,
    website,
    licence,
    tagline,
    backText,
    badge,
    photo: images.photo,
    logo: images.logo,
    qr: back === 'qr' || back === 'refer' ? dataUrlToBytes(await qrDataUrl(qrTarget, 600)) : null,
  });

  // Live preview: rebuild the print PDF and draw it whenever something changes (debounced).
  useEffect(() => {
    if (!images.loaded) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const bytes = await buildPrintPdf(await input());
        if (live) await renderPdfPages(bytes, [front.current, backCanvas.current]);
      } catch {
        // preview is best effort
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, back, color, name, title, business, phone, email, website, licence, tagline, backText, badge, qrTarget, images]);

  async function get(kind: 'print' | 'sheet') {
    setBusy(true);
    try {
      const c = await input();
      const bytes = kind === 'print' ? await buildPrintPdf(c) : await buildSheetPdf(c);
      const base =
        (business || name)
          .replace(/[^A-Za-z0-9 ._-]/g, '')
          .trim()
          .replace(/\s+/g, '-') || 'business-card';
      download(bytes, kind === 'print' ? `${base}-card-print-ready.pdf` : `${base}-cards-sheet-of-10.pdf`);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setResult(
      await saveToolSettings('card', { layout, back, color, name, title, business, phone, email, website, licence, tagline, backText, qrTarget, badge }),
    );
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, props: Record<string, unknown> = {}) => (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="field" value={value} onChange={(e) => set(e.target.value)} {...props} />
    </div>
  );

  const lowRes = layout === 'logo-left' && images.loaded && !images.logo && !!me.logoUrl;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form noValidate className="card flex flex-col gap-4 p-6" onSubmit={(e) => e.preventDefault()} aria-labelledby="card-form-h">
        <h2 id="card-form-h" className="h3 m-0">
          Design
        </h2>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="label">Front design</legend>
          <div className="flex flex-wrap gap-2">
            {cardDesigns.map((l) => (
              <label key={l.value} className={`chip cursor-pointer ${layout === l.value ? 'bg-teal-tint text-teal-text' : ''}`}>
                <input type="radio" name="card-layout" value={l.value} checked={layout === l.value} onChange={() => setLayout(l.value)} className="sr-only" />
                {l.label}
              </label>
            ))}
          </div>
          <p className="label m-0 mt-2">Simple</p>
          <div className="flex flex-wrap gap-2">
            {cardLayouts.map((l) => (
              <label key={l.value} className={`chip cursor-pointer ${layout === l.value ? 'bg-teal-tint text-teal-text' : ''}`}>
                <input type="radio" name="card-layout" value={l.value} checked={layout === l.value} onChange={() => setLayout(l.value)} className="sr-only" />
                {l.label}
              </label>
            ))}
          </div>
          {(layout === 'photo-half' || layout === 'round-photo') && !me.photoUrl ? (
            <p className="help m-0">Add a headshot on My profile to show it here; until then your logo or initials are used.</p>
          ) : null}
        </fieldset>
        <div>
          <label className="label" htmlFor="card-back">
            Back
          </label>
          <select id="card-back" className="field" value={back} onChange={(e) => setBack(e.target.value as CardBack)}>
            {[...cardBacks, ...designBacks].map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3">
          <label className="label m-0" htmlFor="card-color">
            Colour
          </label>
          <input
            id="card-color"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-10 w-16 cursor-pointer rounded border-0 bg-transparent"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('card-name', 'Name', name, setName, { maxLength: 60 })}
          {field('card-title', 'Title', title, setTitle, { maxLength: 60 })}
          {field('card-business', 'Business', business, setBusiness, { maxLength: 80 })}
          {field('card-phone', 'Phone', phone, setPhone, { type: 'tel', maxLength: 30 })}
          {field('card-email', 'Email', email, setEmail, { type: 'email', maxLength: 80 })}
          {field('card-web', 'Website', website, setWebsite, { maxLength: 80 })}
        </div>
        {field('card-licence', 'Licence line (optional)', licence, setLicence, { maxLength: 60, placeholder: 'DRE #01234567' })}
        {back === 'qr' || back === 'refer' ? (
          <>
            <div>
              <label className="label" htmlFor="card-qr">
                QR code opens
              </label>
              <select id="card-qr" className="field" value={qrTarget} onChange={(e) => setQrTarget(e.target.value)}>
                {qrTargets.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            {back === 'qr' ? (
              field('card-tagline', 'Line beside the QR code', tagline, setTagline, { maxLength: 90 })
            ) : (
              <div>
                <label className="label" htmlFor="card-refer">
                  How to refer me
                </label>
                <textarea id="card-refer" className="field" maxLength={200} value={backText} onChange={(e) => setBackText(e.target.value)} />
              </div>
            )}
          </>
        ) : null}
        {back !== 'blank' && back !== 'logo' ? (
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={badge} onChange={(e) => setBadge(e.target.checked)} className="mt-1" />
            <span>“Member, Bay Area Referral Partners” on the back</span>
          </label>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-outline" onClick={save}>
            Save my design
          </button>
          <StatusLine result={result} />
        </div>
      </form>

      <section className="flex flex-col gap-4" aria-labelledby="card-preview-h">
        <div className="card flex flex-col gap-4 p-6">
          <h2 id="card-preview-h" className="h3 m-0">
            Preview
          </h2>
          <p className="text-ink-muted m-0 text-sm">
            The thin black lines are crop marks: the printer cuts there. The colour runs past them on purpose (bleed).
          </p>
          <div className="flex flex-col gap-3" data-testid="card-preview">
            <div className="bg-line-soft rounded-lg p-2">
              <canvas ref={front} aria-label="Front of the card" role="img" className="block max-w-full" />
            </div>
            <div className="bg-line-soft rounded-lg p-2">
              <canvas ref={backCanvas} aria-label="Back of the card" role="img" className="block max-w-full" />
            </div>
          </div>
          {lowRes ? <p className="text-red m-0 text-sm">Your logo couldn’t be loaded. Check it on My profile.</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={busy || !images.loaded} onClick={() => get('print')}>
              Download print-ready PDF
            </button>
            <button type="button" className="btn btn-outline" disabled={busy || !images.loaded} onClick={() => get('sheet')}>
              Download sheet of 10
            </button>
          </div>
        </div>
        <div className="card flex flex-col gap-2 p-6">
          <h2 className="h3 m-0">Printing</h2>
          <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5">
            <li>
              <strong>Print shop or online printer:</strong> upload the print-ready PDF and choose US standard 3.5 × 2 inch cards, double-sided. Colours can
              shift a little between screens and paper; ask for a proof if colour matters.
            </li>
            <li>
              <strong>At home:</strong> the sheet of 10 fits US Letter perforated card stock (2 across, 5 down). Print page 1, turn the sheet over on its long
              edge, print page 2. Print at 100% (“actual size”), not “fit to page”.
            </li>
            <li>A BARP member who prints? Use the Directory to send them the job.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
