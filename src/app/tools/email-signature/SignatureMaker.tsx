'use client';

import { useEffect, useMemo, useState } from 'react';
import { saveToolSettings, type ToolResult } from '@/app/actions/tools';
import { CopyButton, StatusLine } from '@/components/tools/client';
import type { ToolProfile } from '@/lib/data/tools';
import {
  buildSignatureHtml,
  buildSignatureText,
  isDesign,
  nameImageUrl,
  nameStyles,
  signatureDesigns,
  signatureFonts,
  signatureLayouts,
  type NameStyle,
  type SignatureFont,
  type SignatureLayout,
} from '@/lib/tools/signature';
import { signatureIconStyles, type SignatureIconStyle } from '@/lib/tools/signature-icons';

type Props = { me: ToolProfile; hasLinkPage: boolean; hasReviewPage: boolean; saved: Record<string, unknown> | null };

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const allLooks: readonly string[] = [...signatureDesigns.map((d) => d.value), ...signatureLayouts.map((l) => l.value)];

/** A short, stable tag for a picture's address, so a new photo gets a new signature picture address. */
function tag(s: string | null): string {
  let h = 0;
  for (const ch of s ?? '') h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
}

/** Waits until typing stops before asking the site for a new handwritten-name picture. */
function useSettled<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const pasteSteps = [
  {
    app: 'Gmail (computer)',
    steps: 'Settings (gear) → See all settings → General → Signature → Create new. Paste, then Save Changes at the bottom.',
  },
  { app: 'Outlook (computer or web)', steps: 'Settings → Mail → Compose and reply (or File → Options → Mail → Signatures). Paste and save.' },
  { app: 'Apple Mail (Mac)', steps: 'Mail → Settings → Signatures → +. Untick “Always match my default message font”, paste, close the window.' },
  { app: 'iPhone Mail', steps: 'Settings → Apps → Mail → Signature. Paste. iPhone keeps the text and links; pictures may not show.' },
];

export function SignatureMaker({ me, hasLinkPage, hasReviewPage, saved }: Props) {
  const s = saved ?? {};
  // New members start on a design whose name is plain text (the sturdiest); saved choices are kept.
  const firstLook = me.photoUrl ? 'classic' : 'brand';
  const savedLayout = str(s.layout, firstLook);
  const [layout, setLayout] = useState<SignatureLayout>((allLooks.includes(savedLayout) ? savedLayout : firstLook) as SignatureLayout);
  const preset = signatureDesigns.find((d) => d.value === layout);
  const [font, setFont] = useState<SignatureFont>(str(s.font, preset?.font ?? 'arial') as SignatureFont);
  const [nameStyle, setNameStyle] = useState<NameStyle>(str(s.nameStyle, preset?.name ?? 'font') as NameStyle);
  const [iconStyle, setIconStyle] = useState<SignatureIconStyle>(str(s.iconStyle, preset?.icons ?? 'circle') as SignatureIconStyle);
  const [address, setAddress] = useState(str(s.address));
  const [nameImage, setNameImage] = useState<{ src: string; width: number; height: number } | null>(null);
  const [frameHeight, setFrameHeight] = useState(260);
  const [color, setColor] = useState(str(s.color, '#008080'));
  const [name, setName] = useState(str(s.name, me.name));
  const [title, setTitle] = useState(str(s.title, me.category));
  const [business, setBusiness] = useState(str(s.business, me.business));
  const [phone, setPhone] = useState(str(s.phone, me.phone));
  const [email, setEmail] = useState(str(s.email, me.email));
  const [website, setWebsite] = useState(str(s.website, me.website));
  const [licence, setLicence] = useState(str(s.licence));
  const [disclaimer, setDisclaimer] = useState(str(s.disclaimer));
  const [bookUrl, setBookUrl] = useState(str(s.bookUrl));
  const [payUrl, setPayUrl] = useState(str(s.payUrl));
  const [withLinks, setWithLinks] = useState(bool(s.withLinks, hasLinkPage));
  const [withReview, setWithReview] = useState(bool(s.withReview, hasReviewPage));
  const [withBadge, setWithBadge] = useState(bool(s.withBadge, true));
  const [result, setResult] = useState<ToolResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  // Pictures come from this site: icons, the handwritten name, and the photo and logo as PNG (classic Outlook can't
  // show the WebP files profiles are stored in, and ignores rounded corners).
  const assetBase = useMemo(() => new URL(me.profileUrl).origin, [me.profileUrl]);
  const design = isDesign(layout);
  const hex = color.replace('#', '').toLowerCase();
  const ring = layout === 'classic' && /^[0-9a-f]{6}$/.test(hex) ? `&ring=${hex}` : '';
  const shape = layout === 'bigphoto' ? 'square' : 'circle';
  const photoUrl = me.photoUrl && me.publicListed ? `${assetBase}/sig/member/${me.slug}/photo.png?shape=${shape}${ring}&v=${tag(me.photoUrl)}` : me.photoUrl;
  const logoUrl = me.logoUrl && me.publicListed ? `${assetBase}/sig/member/${me.slug}/logo.png?v=${tag(me.logoUrl)}` : me.logoUrl;

  // The handwritten name is a picture; its size is read once it loads, and it's shown at half size (sharp on phones).
  const settledName = useSettled(name, 600);
  const nameSrc = design ? nameImageUrl(assetBase, settledName, nameStyle) : null;
  useEffect(() => {
    if (!nameSrc) return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      if (live) setNameImage({ src: nameSrc, width: Math.round(img.naturalWidth / 2), height: Math.round(img.naturalHeight / 2) });
    };
    img.src = nameSrc;
    return () => {
      live = false;
    };
  }, [nameSrc]);

  function chooseLook(value: SignatureLayout) {
    setLayout(value);
    const d = signatureDesigns.find((x) => x.value === value);
    if (d) {
      setFont(d.font);
      setNameStyle(d.name);
      setIconStyle(d.icons);
    }
  }

  const input = useMemo(
    () => ({
      layout,
      color,
      name,
      title,
      business,
      phone,
      email,
      website,
      licence,
      disclaimer,
      address,
      font,
      nameStyle,
      iconStyle,
      assetBase,
      nameImage: nameSrc && nameImage?.src === nameSrc ? nameImage : null,
      photoUrl,
      logoUrl,
      links: [
        ...(bookUrl ? [{ label: 'Book a time', url: bookUrl }] : []),
        ...(withReview && hasReviewPage ? [{ label: 'Leave a review', url: me.reviewPageUrl }] : []),
        ...(payUrl ? [{ label: 'Pay online', url: payUrl }] : []),
        ...(withLinks && hasLinkPage ? [{ label: 'My links', url: me.linkPageUrl }] : []),
      ],
      badge: withBadge ? { label: 'Member, Bay Area Referral Partners', url: me.profileUrl } : null,
    }),
    [
      layout,
      color,
      name,
      title,
      business,
      phone,
      email,
      website,
      licence,
      disclaimer,
      address,
      font,
      nameStyle,
      iconStyle,
      assetBase,
      nameSrc,
      nameImage,
      photoUrl,
      logoUrl,
      bookUrl,
      payUrl,
      withLinks,
      withReview,
      withBadge,
      me,
      hasLinkPage,
      hasReviewPage,
    ],
  );
  const html = useMemo(() => buildSignatureHtml(input), [input]);
  const text = useMemo(() => buildSignatureText(input), [input]);

  async function copyRich() {
    try {
      if ('ClipboardItem' in window) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) }),
        ]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      setCopied('Signature copied. Paste it into your email app’s signature box.');
    } catch {
      setCopied('Your browser blocked copying. Select the preview, copy it, then paste.');
    }
  }

  async function save() {
    setResult(
      await saveToolSettings('signature', {
        layout,
        color,
        name,
        title,
        business,
        phone,
        email,
        website,
        licence,
        disclaimer,
        address,
        font,
        nameStyle,
        iconStyle,
        bookUrl,
        payUrl,
        withLinks,
        withReview,
        withBadge,
      }),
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

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_680px]">
      <form noValidate className="card flex min-w-0 flex-col gap-4 p-6" onSubmit={(e) => e.preventDefault()} aria-labelledby="sig-form-h">
        <h2 id="sig-form-h" className="h3 m-0">
          Your details
        </h2>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="label">Design</legend>
          <div className="flex flex-wrap gap-2">
            {signatureDesigns.map((l) => (
              <label key={l.value} className={`chip cursor-pointer ${layout === l.value ? 'bg-teal-tint text-teal-text' : ''}`}>
                <input type="radio" name="layout" value={l.value} checked={layout === l.value} onChange={() => chooseLook(l.value)} className="sr-only" />
                {l.label}
              </label>
            ))}
          </div>
          <p className="label m-0 mt-2">Simple</p>
          <div className="flex flex-wrap gap-2">
            {signatureLayouts.map((l) => (
              <label key={l.value} className={`chip cursor-pointer ${layout === l.value ? 'bg-teal-tint text-teal-text' : ''}`}>
                <input type="radio" name="layout" value={l.value} checked={layout === l.value} onChange={() => chooseLook(l.value)} className="sr-only" />
                {l.label}
              </label>
            ))}
          </div>
          {(layout === 'photo' || preset?.uses.includes('photo')) && !me.photoUrl ? (
            <p className="help m-0">Add a headshot on My profile to show it here.</p>
          ) : null}
          {(layout === 'logo' || preset?.uses.includes('logo')) && !me.logoUrl ? (
            <p className="help m-0">Add your logo on My profile to show it here.</p>
          ) : null}
        </fieldset>
        {design ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="sig-font">
                Font
              </label>
              <select id="sig-font" className="field" value={font} onChange={(e) => setFont(e.target.value as SignatureFont)}>
                {signatureFonts.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sig-namestyle">
                Name style
              </label>
              <select id="sig-namestyle" className="field" value={nameStyle} onChange={(e) => setNameStyle(e.target.value as NameStyle)}>
                {nameStyles.map((n) => (
                  <option key={n.value} value={n.value}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sig-icons">
                Icons
              </label>
              <select id="sig-icons" className="field" value={iconStyle} onChange={(e) => setIconStyle(e.target.value as SignatureIconStyle)}>
                {signatureIconStyles.map((i) => (
                  <option key={i.value} value={i.value}>
                    {i.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="help m-0 sm:col-span-3">
              These fonts work in every email app. A handwritten name is sent as a small picture; if an email app hides pictures, it shows your name as text
              instead.
            </p>
          </div>
        ) : null}
        <div className="flex items-center gap-3">
          <label className="label m-0" htmlFor="sig-color">
            Colour
          </label>
          <input
            id="sig-color"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-10 w-16 cursor-pointer rounded border-0 bg-transparent"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('sig-name', 'Name', name, setName, { maxLength: 80 })}
          {field('sig-title', 'Title', title, setTitle, { maxLength: 80 })}
          {field('sig-business', 'Business', business, setBusiness, { maxLength: 120 })}
          {field('sig-phone', 'Phone', phone, setPhone, { type: 'tel', maxLength: 30 })}
          {field('sig-email', 'Email', email, setEmail, { type: 'email', maxLength: 200 })}
          {field('sig-web', 'Website', website, setWebsite, { type: 'url', maxLength: 300, placeholder: 'https://yourbusiness.com' })}
        </div>
        {field('sig-address', 'Address (optional)', address, setAddress, { maxLength: 120, placeholder: '123 Main St, San Carlos, CA' })}
        {field('sig-licence', 'Licence line (optional)', licence, setLicence, { maxLength: 120, placeholder: 'DRE #01234567' })}
        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
          <legend className="label">Buttons</legend>
          {field('sig-book', 'Booking link (optional)', bookUrl, setBookUrl, { type: 'url', maxLength: 300, placeholder: 'https://calendly.com/you' })}
          {field('sig-pay', 'Payment link (optional)', payUrl, setPayUrl, { type: 'url', maxLength: 300, placeholder: 'https://paypal.me/you' })}
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={withReview} disabled={!hasReviewPage} onChange={(e) => setWithReview(e.target.checked)} className="mt-1" />
            <span>
              “Leave a review” button
              {!hasReviewPage ? (
                <span className="text-ink-muted block text-sm">
                  Make your <a href="/tools/review-page">Google review page</a> first.
                </span>
              ) : null}
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={withLinks} disabled={!hasLinkPage} onChange={(e) => setWithLinks(e.target.checked)} className="mt-1" />
            <span>
              “My links” button
              {!hasLinkPage ? (
                <span className="text-ink-muted block text-sm">
                  Make your <a href="/tools/link-page">link page</a> first.
                </span>
              ) : null}
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={withBadge} onChange={(e) => setWithBadge(e.target.checked)} className="mt-1" />
            <span>“Member, Bay Area Referral Partners” line, linking to your profile</span>
          </label>
        </fieldset>
        <div>
          <label className="label" htmlFor="sig-disclaimer">
            Small print (optional)
          </label>
          <textarea
            id="sig-disclaimer"
            className="field"
            maxLength={500}
            value={disclaimer}
            onChange={(e) => setDisclaimer(e.target.value)}
            placeholder="This email may contain confidential information…"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-outline" onClick={save}>
            Save my choices
          </button>
          <StatusLine result={result} />
        </div>
      </form>

      <section className="flex min-w-0 flex-col gap-4" aria-labelledby="sig-preview-h">
        <div className="card flex flex-col gap-4 p-6">
          <h2 id="sig-preview-h" className="h3 m-0">
            Preview
          </h2>
          {/* A sandboxed frame: the preview can't run scripts or open links. */}
          {/* A sandboxed frame: no scripts, can't open links. Same-origin only so its height can be read. It keeps the
              signature at its real width and scrolls sideways on phones, so nothing is cut off. */}
          <div role="region" aria-label="Signature preview" tabIndex={0} className="overflow-x-auto rounded-lg border border-[#e5e5e5] bg-white">
            <iframe
              title="Signature preview"
              data-testid="signature-preview"
              sandbox="allow-same-origin"
              srcDoc={`<!doctype html><html><body style="margin:16px;background:#fff">${html}</body></html>`}
              onLoad={(e) => {
                const doc = e.currentTarget.contentDocument;
                if (doc) setFrameHeight(Math.min(900, Math.max(160, doc.documentElement.scrollHeight + 4)));
              }}
              style={{ height: frameHeight }}
              className="block w-full min-w-[620px] border-0 bg-white"
            />
          </div>
          <p className="help m-0 md:hidden">On a phone, swipe the preview sideways to see all of it.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary" onClick={copyRich}>
              Copy signature
            </button>
            <CopyButton text={html} label="Copy HTML" />
          </div>
          <p role="status" aria-live="polite" className="text-green-ink m-0 min-h-6 text-[15px] font-semibold">
            {copied ?? ''}
          </p>
        </div>
        <div className="card flex flex-col gap-3 p-6">
          <h2 className="h3 m-0">Paste it into your email app</h2>
          <ol className="m-0 flex list-decimal flex-col gap-2 pl-5">
            {pasteSteps.map((p) => (
              <li key={p.app}>
                <strong>{p.app}:</strong> {p.steps}
              </li>
            ))}
          </ol>
          <p className="text-ink-muted m-0 text-sm">
            Your photo and logo come from your profile. If you change them, copy the signature again so new emails show the new picture. Icons, pictures and the
            handwritten name load from the BARP website, like the pictures in any email.
          </p>
        </div>
      </section>
    </div>
  );
}
