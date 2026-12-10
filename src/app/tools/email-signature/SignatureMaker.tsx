'use client';

import { useMemo, useState } from 'react';
import { saveToolSettings, type ToolResult } from '@/app/actions/tools';
import { CopyButton, StatusLine } from '@/components/tools/client';
import type { ToolProfile } from '@/lib/data/tools';
import { buildSignatureHtml, buildSignatureText, signatureLayouts, type SignatureLayout } from '@/lib/tools/signature';

type Props = { me: ToolProfile; hasLinkPage: boolean; hasReviewPage: boolean; saved: Record<string, unknown> | null };

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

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
  const [layout, setLayout] = useState<SignatureLayout>((str(s.layout, me.photoUrl ? 'photo' : me.logoUrl ? 'logo' : 'text') as SignatureLayout) || 'photo');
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
      photoUrl: me.photoUrl,
      logoUrl: me.logoUrl,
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <form noValidate className="card flex flex-col gap-4 p-6" onSubmit={(e) => e.preventDefault()} aria-labelledby="sig-form-h">
        <h2 id="sig-form-h" className="h3 m-0">
          Your details
        </h2>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="label">Look</legend>
          <div className="flex flex-wrap gap-2">
            {signatureLayouts.map((l) => (
              <label key={l.value} className={`chip cursor-pointer ${layout === l.value ? 'bg-teal-tint text-teal-text' : ''}`}>
                <input type="radio" name="layout" value={l.value} checked={layout === l.value} onChange={() => setLayout(l.value)} className="sr-only" />
                {l.label}
              </label>
            ))}
          </div>
          {layout === 'photo' && !me.photoUrl ? <p className="help m-0">Add a headshot on My profile to show it here.</p> : null}
          {layout === 'logo' && !me.logoUrl ? <p className="help m-0">Add your logo on My profile to show it here.</p> : null}
        </fieldset>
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

      <section className="flex flex-col gap-4" aria-labelledby="sig-preview-h">
        <div className="card flex flex-col gap-4 p-6">
          <h2 id="sig-preview-h" className="h3 m-0">
            Preview
          </h2>
          {/* A sandboxed frame: the preview can't run scripts or open links. */}
          <iframe
            title="Signature preview"
            data-testid="signature-preview"
            sandbox=""
            srcDoc={`<!doctype html><html><body style="margin:16px;background:#fff">${html}</body></html>`}
            className="h-[240px] w-full rounded-lg border border-[#e5e5e5] bg-white"
          />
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
            Your photo and logo come from your profile. If you change them, copy the signature again so new emails show the new picture.
          </p>
        </div>
      </section>
    </div>
  );
}
