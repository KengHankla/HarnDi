// Regression cases found in review (fake data only). Each blocked case checks the reason code.
import { calculate, CalcResult } from '../src/calculation/calculate';
import { Draft, Item, OWNER_ID, defaultDraft, ChargeRule, Adjust } from '../src/bills/draft.types';

const off: Adjust = { enabled: false, unit: 'satang', value: null };
const rule = (value: number | null, allocation: 'equal' | 'proportional', unit: 'satang' | 'bps' = 'satang', enabled = true): ChargeRule => ({
  enabled,
  unit,
  value,
  allocation,
});

function item(id: string, name: string, unitSatang: number, memberIds: string[]): Item {
  return { id, name, quantity: 1, unitSatang, discount: off, memberIds };
}

function build(p: {
  items: Item[];
  mode?: 'item' | 'equal';
  selected?: string[];
  discount?: ChargeRule;
  service?: ChargeRule;
  vat?: ChargeRule;
  tip?: ChargeRule;
  netSatang?: number | null;
}): Draft {
  const d = defaultDraft();
  d.members = [
    { id: OWNER_ID, name: 'เจ้าของ' },
    { id: 'ก', name: 'ก' },
    { id: 'ข', name: 'ข' },
  ];
  d.mode = p.mode ?? 'item';
  d.items = p.items;
  d.selectedIds = p.selected ?? [];
  if (p.discount) d.charges.discount = p.discount;
  if (p.service) d.charges.service = p.service;
  if (p.vat) d.charges.vat = p.vat;
  if (p.tip) d.charges.tip = p.tip;
  d.netSatang = p.netSatang ?? null;
  return d;
}

const codes = (r: CalcResult) => r.issues.filter((i) => i.blocking).map((i) => i.code);
const amountOf = (r: CalcResult, id: string) => r.shares.find((s) => s.memberId === id)?.amountSatang ?? 0;

describe('review fix 3: receipt must not hide a zero or negative total', () => {
  it('item 0 baht with receipt 0.50 is blocked (total.notPositive), not scaled to the receipt', () => {
    const r = calculate(build({ items: [item('i1', 'ฟรี', 0, ['ก'])], netSatang: 50 }));
    expect(r.canConfirmItems).toBe(false);
    expect(codes(r)).toContain('total.notPositive');
    expect(r.calculatedSatang).toBe(0);
  });

  it('food 1.00 with bill discount 1.10 and receipt 0.30 is blocked before the receipt is used', () => {
    const r = calculate(build({
      items: [item('i1', 'ข้าว', 100, ['ก'])],
      discount: rule(110, 'proportional'),
      netSatang: 30,
    }));
    expect(r.canConfirmItems).toBe(false);
    expect(codes(r)).toContain('total.notPositive');
    expect(codes(r)).toContain('member.negative');
    expect(r.calculatedSatang).toBe(-10);
  });

  it('owner surplus is 0 when a discount is bigger than the food (no rounding surplus)', () => {
    const r = calculate(build({
      items: [item('i1', 'ข้าว', 100, ['ก'])],
      discount: rule(110, 'equal'),
    }));
    expect(r.canConfirmItems).toBe(false);
    expect(r.ownerSurplusSatang).toBe(0);
  });

  it('owner surplus is the real rounding gap: 100 split among 3 friends gives 2 satang', () => {
    const d = build({ items: [item('i1', 'แชร์', 10000, ['ก', 'ข', 'ค'])] });
    d.members.push({ id: 'ค', name: 'ค' });
    const r = calculate(d);
    // Each friend's 33.33... rounds up to 33.34; the owner gets the 2 satang back (owner shows -0.02).
    expect(r.canConfirmItems).toBe(true);
    expect(r.ownerSurplusSatang).toBe(2);
    expect(amountOf(r, OWNER_ID)).toBe(-2);
    expect(amountOf(r, 'ก')).toBe(3334);
  });
});

describe('review fix 4: proportional charges use food after item discount', () => {
  it('ก 100 ข 300, item-free bill discount 40 equal, tip 40 proportional -> ก 90 ข 310', () => {
    const r = calculate(build({
      items: [item('i1', 'ก', 10000, ['ก']), item('i2', 'ข', 30000, ['ข'])],
      discount: rule(4000, 'equal'),
      tip: rule(4000, 'proportional'),
    }));
    expect(r.canConfirmItems).toBe(true);
    expect(amountOf(r, 'ก')).toBe(9000);
    expect(amountOf(r, 'ข')).toBe(31000);
    expect(amountOf(r, OWNER_ID)).toBe(0);
  });

  it('zero food with a proportional charge is blocked for that reason (split.zeroBase)', () => {
    const r = calculate(build({
      items: [item('i1', 'ฟรี', 0, ['ก']), item('i2', 'ฟรี2', 0, ['ข'])],
      tip: rule(500, 'proportional'),
    }));
    expect(r.canConfirmItems).toBe(false);
    expect(codes(r)).toContain('split.zeroBase');
  });

  it('receipt mismatch message says the difference must be under 1 baht', () => {
    const r = calculate(build({ items: [item('i1', 'ข้าว', 10000, ['ก'])], netSatang: 15000 }));
    const issue = r.issues.find((i) => i.code === 'receipt.diffTooLarge');
    expect(issue?.message).toContain('ต้องต่างน้อยกว่า 1 บาท');
  });

  it('a disabled service with value 0 does not raise charge.notTicked', () => {
    const r = calculate(build({
      items: [item('i1', 'ข้าว', 10000, ['ก'])],
      service: rule(0, 'proportional', 'bps', false),
      netSatang: 15000,
    }));
    expect(codes(r)).toContain('receipt.diffTooLarge');
    expect(codes(r)).not.toContain('charge.notTicked');
  });

  it('a disabled service with a real positive value raises charge.notTicked (reason, not just count)', () => {
    const r = calculate(build({
      items: [item('i1', 'ข้าว', 10000, ['ก'])],
      service: rule(1000, 'proportional', 'bps', false),
      netSatang: 15000,
    }));
    expect(codes(r)).toContain('receipt.diffTooLarge');
    expect(codes(r)).toContain('charge.notTicked');
  });
});
