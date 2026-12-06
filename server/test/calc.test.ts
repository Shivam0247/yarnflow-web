import { describe, expect, it } from 'vitest';
import { amountInWords, calcDocument, calcLine } from '../src/services/calc.js';
import { addDays, fyLabel, fyRange } from '../src/lib/dates.js';

describe('GST calculation', () => {
  it('splits 5% GST into CGST + SGST for intra-state', () => {
    const l = calcLine({ qty: 619.43, rate: 152.25, gstRate: 5 }, { interState: false, tax: true });
    expect(l.basicAmount).toBe(94308.22);
    expect(l.cgstAmount).toBe(2357.71);
    expect(l.sgstAmount).toBe(2357.71);
    expect(l.igstAmount).toBe(0);
    expect(l.amount).toBe(99023.64);
  });

  it('charges IGST for inter-state', () => {
    const l = calcLine({ qty: 100, rate: 200, gstRate: 5 }, { interState: true, tax: true });
    expect(l.igstAmount).toBe(1000);
    expect(l.cgstAmount + l.sgstAmount).toBe(0);
    expect(l.amount).toBe(21000);
  });

  it('takes the tax out of a rate that includes GST (old order book setting), as the old software', () => {
    // old sales order SAL0165545: 14,470.25 kg @ 13.65 incl. 5% → CGST = SGST = 4,702.83, net 1,97,519
    const l = calcLine({ qty: 14470.25, rate: 13.65, gstRate: 5 }, { interState: false, tax: true, rateIncludesTax: true });
    expect(l.cgstAmount).toBe(4702.83);
    expect(l.sgstAmount).toBe(4702.83);
    expect(l.taxableAmount).toBe(188113.25);
    expect(l.amount).toBe(197518.91);
    const d = calcDocument([{ qty: 1000, rate: 132.5, gstRate: 5 }], { interState: true, tax: true, rateIncludesTax: true });
    expect(d.totals.igstAmount).toBe(6309.52);
    expect(d.totals.taxableAmount).toBe(126190.48);
    expect(d.totals.netAmount).toBe(132500);
  });

  it('applies discount %, freight a unit and insurance before tax', () => {
    const l = calcLine({ qty: 100, rate: 100, discPct: 2, freightPct: 1, insuranceAmount: 50, gstRate: 5 }, { interState: false, tax: true });
    expect(l.discAmount).toBe(200);
    expect(l.freightAmount).toBe(100); // Rs 1 a kg × 100 kg (old FrieghtPer)
    expect(l.taxableAmount).toBe(9950);
    expect(l.cgstAmount).toBe(248.75);
  });

  it('works an old purchase bill line out as the old grid (freight entered, insurance Rs a kg)', () => {
    // YARN PURCHASE A/C NEW: 426.17 kg × 191, 1 % discount, freight 1,002 entered, insurance 0.05 a kg
    const l = calcLine({ qty: 426.17, rate: 191, discPct: 1, freightPct: 2.3511, freightAmount: 1002, insurancePct: 0.05, gstRate: 5 }, { interState: false, tax: true, insuranceOnUnit: true });
    expect(l.basicAmount).toBe(81398.47);
    expect(l.discAmount).toBe(813.98);
    expect(l.freightAmount).toBe(1002);
    expect(l.insuranceAmount).toBe(21.31);
    expect(l.taxableAmount).toBe(81607.8);
  });

  it('takes insurance as a % of the amount when the book does not work it a unit', () => {
    const l = calcLine({ qty: 10, rate: 100, insurancePct: 2, gstRate: 0 }, { interState: false, tax: true });
    expect(l.insuranceAmount).toBe(20);
  });

  it('does not tax documents without tax (dispatch schedule)', () => {
    const l = calcLine({ qty: 10, rate: 10, gstRate: 5 }, { interState: false, tax: false });
    expect(l.amount).toBe(100);
  });

  it('rounds the net amount and records round off', () => {
    const { totals } = calcDocument([{ qty: 619.43, rate: 152.25, gstRate: 5 }], { interState: false, tax: true });
    expect(totals.netAmount).toBe(99024);
    expect(totals.roundOff).toBe(0.36);
    expect(totals.taxableAmount).toBe(94308.22);
  });

  it('adds TCS on the invoice value and deducts nothing from net for TDS', () => {
    const { totals } = calcDocument([{ qty: 1000, rate: 100, gstRate: 5 }], { interState: false, tax: true, isTcs: true, tcsRate: 0.1, tdsRate: 0.1 });
    expect(totals.tcsAmount).toBe(105);
    expect(totals.netAmount).toBe(105105);
    expect(totals.tdsAmount).toBe(100);
  });

  it('order-level discounts reduce taxable value and tax proportionally', () => {
    const { totals } = calcDocument([{ qty: 100, rate: 100, gstRate: 5 }], { interState: false, tax: true, discounts: [{ label: 'Cash discount', amount: 1000 }] });
    expect(totals.taxableAmount).toBe(9000);
    expect(totals.cgstAmount).toBe(225);
    expect(totals.discountAmount).toBe(1000);
    expect(totals.netAmount).toBe(9450);
  });

  it('writes amounts in Indian words', () => {
    expect(amountInWords(99024)).toBe('Rupees Ninety Nine Thousand Twenty Four Only');
    expect(amountInWords(17_60_545)).toBe('Rupees Seventeen Lakh Sixty Thousand Five Hundred Forty Five Only');
    expect(amountInWords(1_23_45_678)).toBe('Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only');
  });
});

describe('dates', () => {
  it('derives the Indian financial year', () => {
    expect(fyLabel('2026-10-23')).toBe('26-27');
    expect(fyLabel('2027-03-31')).toBe('26-27');
    expect(fyLabel('2026-03-31')).toBe('25-26');
    expect(fyRange('26-27')).toEqual({ startDate: '2026-04-01', endDate: '2027-03-31' });
    expect(addDays('2026-10-23', 15)).toBe('2026-11-07');
  });
});
