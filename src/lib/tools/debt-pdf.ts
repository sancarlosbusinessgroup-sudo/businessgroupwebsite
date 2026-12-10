import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { pdfSafe, wrap } from './card';
import { channelLabels, formatDay, money, stepLabels, type DebtStepKind, type Channel } from './debts';

/**
 * Past-due recovery kit PDFs (owner, 2026-12-10): the final written demand letter, and the evidence pack (a dated summary
 * of the debt and every step the member recorded) for small claims court, a lawyer or a collection agency.
 * US Letter, Helvetica, made in the browser.
 */

const W = 612;
const H = 792;
const M = 72;

class Writer {
  page: PDFPage;
  y = H - M;
  constructor(
    private doc: PDFDocument,
    private regular: PDFFont,
    private bold: PDFFont,
  ) {
    this.page = doc.addPage([W, H]);
  }
  private need(h: number) {
    if (this.y - h < M) {
      this.page = this.doc.addPage([W, H]);
      this.y = H - M;
    }
  }
  para(text: string, { size = 11, bold = false, gap = 10, color = rgb(0.1, 0.1, 0.1) } = {}) {
    const font = bold ? this.bold : this.regular;
    for (const raw of text.split('\n')) {
      const lines = wrap(font, pdfSafe(raw), size, W - 2 * M, 200);
      for (const l of lines.length ? lines : ['']) {
        this.need(size * 1.4);
        this.page.drawText(l, { x: M, y: this.y - size, size, font, color });
        this.y -= size * 1.4;
      }
    }
    this.y -= gap;
  }
  row(label: string, value: string) {
    const size = 10.5;
    const lines = wrap(this.regular, pdfSafe(value), size, W - 2 * M - 150, 20);
    this.need(size * 1.4 * Math.max(1, lines.length));
    this.page.drawText(pdfSafe(label), { x: M, y: this.y - size, size, font: this.bold, color: rgb(0.25, 0.25, 0.25) });
    for (const l of lines.length ? lines : ['-']) {
      this.page.drawText(l, { x: M + 150, y: this.y - size, size, font: this.regular, color: rgb(0.1, 0.1, 0.1) });
      this.y -= size * 1.45;
    }
  }
  rule() {
    this.need(14);
    this.page.drawLine({ start: { x: M, y: this.y - 4 }, end: { x: W - M, y: this.y - 4 }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
    this.y -= 16;
  }
}

async function start() {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  return { doc, w: new Writer(doc, regular, bold) };
}

/** The final demand letter: paragraphs from finalDemandLetter(), with the client's address under their name. */
export async function demandLetterPdf(paragraphs: string[], clientAddress: string | null): Promise<Uint8Array> {
  const { doc, w } = await start();
  doc.setTitle('Final demand for payment');
  paragraphs.forEach((p, i) => {
    if (i === 1 && clientAddress) w.para(`${p}\n${clientAddress}`, { gap: 14 });
    else if (i === 2) w.para(p, { bold: true, gap: 14 });
    else w.para(p, { gap: i === paragraphs.length - 2 ? 4 : 12 });
  });
  return doc.save();
}

export type EvidenceInput = {
  memberName: string;
  business: string;
  today: string;
  debt: {
    client_name: string;
    client_email: string | null;
    client_phone: string | null;
    client_address: string | null;
    description: string;
    invoice_number: string | null;
    invoice_date: string | null;
    due_date: string;
    agreement: string;
    amount_cents: number;
    paid_cents: number;
    status: string;
  };
  steps: { step: string; done_on: string; channel: string | null; cents: number | null; note: string | null }[];
  deadlineToSue: string;
};

export async function evidencePackPdf(e: EvidenceInput): Promise<Uint8Array> {
  const { doc, w } = await start();
  doc.setTitle(`Payment record: ${pdfSafe(e.debt.client_name)}`);
  w.para('Record of an unpaid invoice', { size: 18, bold: true, gap: 4 });
  w.para(`Prepared by ${e.memberName}, ${e.business}, on ${formatDay(e.today)}.`, { size: 10, gap: 14, color: rgb(0.35, 0.35, 0.35) });
  w.para('The debt', { size: 13, bold: true, gap: 6 });
  w.row('Client', e.debt.client_name);
  if (e.debt.client_address) w.row('Address', e.debt.client_address);
  if (e.debt.client_email) w.row('Email', e.debt.client_email);
  if (e.debt.client_phone) w.row('Phone', e.debt.client_phone);
  w.row('Work', e.debt.description);
  if (e.debt.invoice_number) w.row('Invoice number', e.debt.invoice_number);
  if (e.debt.invoice_date) w.row('Invoice date', formatDay(e.debt.invoice_date));
  w.row('Due date', formatDay(e.debt.due_date));
  w.row('Agreed', e.debt.agreement === 'oral' ? 'Spoken only' : 'In writing');
  w.row('Invoice total', money(e.debt.amount_cents));
  w.row('Paid so far', money(e.debt.paid_cents));
  w.row('Still owed', money(Math.max(e.debt.amount_cents - e.debt.paid_cents, 0)));
  w.rule();
  w.para('What happened, by date', { size: 13, bold: true, gap: 6 });
  if (!e.steps.length) w.para('No steps recorded.', { size: 10.5 });
  for (const s of [...e.steps].sort((a, b) => a.done_on.localeCompare(b.done_on))) {
    const label = stepLabels[s.step as DebtStepKind] ?? s.step;
    const how = s.channel ? ` (${channelLabels[s.channel as Channel] ?? s.channel})` : '';
    const amount = s.cents ? `: ${money(s.cents)}` : '';
    w.row(formatDay(s.done_on), `${label}${how}${amount}${s.note ? `. ${s.note}` : ''}`);
  }
  w.rule();
  w.para('Attach copies of: the quote, contract or messages agreeing the work; the invoice; each reminder and the final demand as sent; any replies.', {
    size: 10,
    gap: 6,
  });
  w.para(
    `For reference (California, as a guide, not legal advice): the deadline to file is about ${formatDay(e.deadlineToSue)} (4 years from a broken written agreement, 2 years from a spoken one). Small claims limits: $12,500 for an individual or sole proprietor, $6,250 for a business.`,
    { size: 9.5, color: rgb(0.35, 0.35, 0.35) },
  );
  return doc.save();
}
