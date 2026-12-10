import { describe, expect, it } from 'vitest';
import {
  addDays,
  deadlineToSue,
  finalDemandLetter,
  firmMessage,
  friendlyMessage,
  money,
  nextAllowedContact,
  nextStep,
  parseMoney,
  planInstalments,
  planOfferMessage,
  type LetterInput,
} from './debts';

const debt = { due_date: '2026-12-01', amount_cents: 45000, paid_cents: 0, status: 'open', agreement: 'written' };

describe('past-due recovery kit (owner, 2026-12-10)', () => {
  it('walks the ladder: friendly ×2, firm ×2, plan offer, final demand', () => {
    const today = '2026-12-10';
    expect(nextStep(debt, [], today)).toMatchObject({ index: 0, step: 'friendly', due: '2026-12-01', overdue: true });
    expect(nextStep(debt, [{ step: 'friendly', done_on: '2026-12-01' }], today)).toMatchObject({ index: 1, step: 'friendly', due: '2026-12-04' });
    const two = [
      { step: 'friendly', done_on: '2026-12-01' },
      { step: 'friendly', done_on: '2026-12-04' },
    ];
    expect(nextStep(debt, two, today)).toMatchObject({ index: 2, step: 'firm', due: '2026-12-08' });
    const five = [...two, { step: 'firm', done_on: '2026-12-08' }, { step: 'firm', done_on: '2026-12-15' }, { step: 'plan_offer', done_on: '2026-12-22' }];
    expect(nextStep(debt, five, today)).toMatchObject({ index: 5, step: 'final_demand', due: '2026-12-31', overdue: false });
    expect(nextStep(debt, [...five, { step: 'final_demand', done_on: '2026-12-31' }], today)).toBeNull();
  });

  it('pauses the ladder when paid, closed, disputed or on an accepted plan', () => {
    for (const status of ['paid', 'closed', 'disputed', 'plan']) expect(nextStep({ ...debt, status }, [], '2026-12-10')).toBeNull();
    expect(nextStep({ ...debt, paid_cents: 45000 }, [], '2026-12-10')).toBeNull();
    expect(nextStep(debt, [{ step: 'plan_accepted', done_on: '2026-12-09' }], '2026-12-10')).toBeNull();
  });

  it('keeps to one reminder a week', () => {
    expect(nextAllowedContact([])).toBeNull();
    expect(
      nextAllowedContact([
        { step: 'friendly', done_on: '2026-12-01' },
        { step: 'payment', done_on: '2026-12-09' },
      ]),
    ).toBe('2026-12-08');
  });

  it('works out the California deadline to sue: 4 years written, 2 years spoken', () => {
    expect(deadlineToSue({ due_date: '2026-12-01', agreement: 'written' })).toBe('2030-12-02');
    expect(deadlineToSue({ due_date: '2026-12-31', agreement: 'oral' })).toBe('2029-01-01');
  });

  it('parses and prints money', () => {
    expect(parseMoney('$1,250.50')).toBe(125050);
    expect(parseMoney('450')).toBe(45000);
    for (const bad of ['', '0', '-5', '12.345', 'abc']) expect(parseMoney(bad)).toBeNull();
    expect(money(125050)).toBe('$1,250.50');
  });

  it('splits a plan into monthly payments that add up exactly', () => {
    const p = planInstalments(10000, 3, '2026-01-31');
    expect(p.map((x) => x.due)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(p.map((x) => x.cents)).toEqual([3333, 3333, 3334]);
    expect(planInstalments(500, 9, '2026-05-01')).toHaveLength(6);
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
  });

  it('writes calm, factual messages: no threats, no agencies, no credit reports', () => {
    const i: LetterInput = {
      memberName: 'Elena Vasquez',
      business: 'Bay Homes',
      memberContact: '(650) 555-0123',
      clientName: 'Sam Lee',
      description: 'Kitchen repair',
      invoiceNumber: 'INV-7',
      dueDate: '2026-12-01',
      amountCents: 45000,
      paidCents: 10000,
      payInstructions: 'Zelle to my phone',
      today: '2026-12-10',
      instalments: planInstalments(35000, 2, '2026-12-20'),
    };
    const all = [friendlyMessage(i).body, firmMessage(i).body, planOfferMessage(i).body, finalDemandLetter(i).paragraphs.join('\n')].join('\n');
    expect(friendlyMessage(i).body).toContain('$350.00 for Kitchen repair (invoice INV-7)');
    expect(firmMessage(i).body).toContain('9 days ago');
    expect(firmMessage(i).body).toContain('Thank you for the $100.00 already paid');
    expect(planOfferMessage(i).body).toContain('1. $175.00 by December 20, 2026');
    const letter = finalDemandLetter(i).paragraphs.join('\n');
    expect(letter).toContain('by December 20, 2026');
    expect(letter).toContain('small claims court');
    for (const word of [/credit (report|bureau|score)/i, /collection agenc/i, /police/i, /immigration/i, /arrest/i, /\battorney\b/i, /\blawyer\b/i, /jail/i])
      expect(all).not.toMatch(word);
  });
});
