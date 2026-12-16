// The 36 worked examples from plan.md, turned into inputs. Expected values
// are the plan's "ผลที่ต้องได้" column. Friends use their names as ids; the
// owner (อ) uses OWNER_ID.
import { Draft, Adjust, ChargeRule, OWNER_ID, defaultDraft, Item, Unit, Allocation, SplitMode } from '../src/bills/draft.types';

export const baht = (x: number): number => Math.round(x * 100);

const off: Adjust = { enabled: false, unit: 'satang', value: null };
const adj = (unit: Unit, value: number): Adjust => ({ enabled: true, unit, value });
const rule = (unit: Unit, value: number | null, allocation: Allocation, enabled = true): ChargeRule => ({
  enabled,
  unit,
  value,
  allocation,
});

const ID = (name: string) => (name === 'อ' ? OWNER_ID : name);

function item(name: string, qty: number, unitBaht: number, who: string[], discount: Adjust = off): Item {
  return {
    id: `it_${name}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    quantity: qty,
    unitSatang: baht(unitBaht),
    discount,
    memberIds: who.map(ID),
  };
}

function draft(p: {
  mode?: SplitMode;
  items: Item[];
  selected?: string[];
  discount?: ChargeRule;
  service?: ChargeRule;
  vat?: ChargeRule;
  tip?: ChargeRule;
  receiptBaht?: number | null;
}): Draft {
  const d = defaultDraft();
  d.members = [{ id: OWNER_ID, name: 'อ' }, { id: 'ก', name: 'ก' }, { id: 'ข', name: 'ข' }, { id: 'ค', name: 'ค' }, { id: 'ง', name: 'ง' }];
  d.mode = p.mode ?? 'item';
  d.items = p.items;
  d.selectedIds = (p.selected ?? []).map(ID);
  if (p.discount) d.charges.discount = p.discount;
  if (p.service) d.charges.service = p.service;
  if (p.vat) d.charges.vat = p.vat;
  if (p.tip) d.charges.tip = p.tip;
  d.netSatang = p.receiptBaht === undefined || p.receiptBaht === null ? null : baht(p.receiptBaht);
  return d;
}

// Equal split of the whole bill: one item, mode equal, members listed in selected.
const eq = (total: number, who: string[]) =>
  draft({ mode: 'equal', items: [item('bill', 1, total, who)], selected: who });

export interface Case {
  no: string;
  title: string;
  build: () => Draft;
  pass: boolean; // plan: ผ่าน (true) or ห้ามผ่าน (false)
  expect: Record<string, number>; // baht per person; owner key is 'อ'
  diffBaht?: number; // expected differenceSatang in baht, when a receipt is given
  reason?: string; // for blocked cases: the blocking code that must appear (not just a count)
  surplus?: number; // expected ownerSurplusSatang in baht (only real rounding, 0 when blocked)
}

export const CASES: Case[] = [
  { no: '01', title: '100 เท่ากัน อ ก', build: () => eq(100, ['อ', 'ก']), pass: true, expect: { อ: 50, ก: 50 } },
  { no: '02', title: '100 เท่ากัน อ ก ข', build: () => eq(100, ['อ', 'ก', 'ข']), pass: true, expect: { อ: 33.32, ก: 33.34, ข: 33.34 }, surplus: 0 },
  { no: '03', title: '100 เท่ากัน ก ข ค', build: () => eq(100, ['ก', 'ข', 'ค']), pass: true, expect: { อ: -0.02, ก: 33.34, ข: 33.34, ค: 33.34 }, surplus: 0.02 },
  { no: '04', title: '100 เอา ค ออกจากข้อ 03', build: () => eq(100, ['ก', 'ข']), pass: true, expect: { อ: 0, ก: 50, ข: 50 } },
  { no: '05', title: '0.01 เท่ากัน อ ก', build: () => eq(0.01, ['อ', 'ก']), pass: true, expect: { อ: 0, ก: 0.01 } },
  { no: '06', title: '0.01 เท่ากัน ก ข ค', build: () => eq(0.01, ['ก', 'ข', 'ค']), pass: true, expect: { อ: -0.02, ก: 0.01, ข: 0.01, ค: 0.01 }, surplus: 0.02 },
  { no: '07', title: '10.01 เท่ากัน ก ข', build: () => eq(10.01, ['ก', 'ข']), pass: true, expect: { อ: -0.01, ก: 5.01, ข: 5.01 }, surplus: 0.01 },
  { no: '08', title: '99.99 เท่ากัน ก ข ค', build: () => eq(99.99, ['ก', 'ข', 'ค']), pass: true, expect: { อ: 0, ก: 33.33, ข: 33.33, ค: 33.33 } },
  { no: '09', title: '200 เท่ากัน อ ก ข ค ง', build: () => eq(200, ['อ', 'ก', 'ข', 'ค', 'ง']), pass: true, expect: { อ: 40, ก: 40, ข: 40, ค: 40, ง: 40 } },
  { no: '10', title: '120 × 2 ก รับคนเดียว', build: () => draft({ items: [item('ต้มยำ', 2, 120, ['ก'])] }), pass: true, expect: { ก: 240, อ: 0 } },
  {
    no: '11',
    title: '90 แชร์ ก ข ค และ ก เพิ่ม 30',
    build: () => draft({ items: [item('แชร์', 1, 90, ['ก', 'ข', 'ค']), item('เพิ่ม', 1, 30, ['ก'])] }),
    pass: true,
    expect: { ก: 60, ข: 30, ค: 30, อ: 0 },
  },
  {
    no: '12',
    title: '100 แชร์ อ ก ข และ ข เพิ่ม 20',
    build: () => draft({ items: [item('แชร์', 1, 100, ['อ', 'ก', 'ข']), item('เพิ่ม', 1, 20, ['ข'])] }),
    pass: true,
    expect: { อ: 33.32, ก: 33.34, ข: 53.34 },
  },
  {
    no: '13',
    title: '0.01 สองจาน แต่ละจานแชร์ ก ข',
    build: () => draft({ items: [item('จาน1', 1, 0.01, ['ก', 'ข']), item('จาน2', 1, 0.01, ['ก', 'ข'])] }),
    pass: true,
    expect: { ก: 0.01, ข: 0.01, อ: 0 },
  },
  {
    no: '14',
    title: 'ก 100 ลดจาน 20 ข 100',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก'], adj('satang', 2000)), item('ข', 1, 100, ['ข'])],
      }),
    pass: true,
    expect: { ก: 80, ข: 100 },
  },
  {
    no: '15',
    title: '200 ลดจาน 10% แชร์ ก ข และ ค 50',
    build: () =>
      draft({
        items: [item('แชร์', 1, 200, ['ก', 'ข'], adj('bps', 1000)), item('ค', 1, 50, ['ค'])],
      }),
    pass: true,
    expect: { ก: 90, ข: 90, ค: 50 },
  },
  {
    no: '16',
    title: 'ก 50 ข 450 ลดท้าย 120 ตามสัดส่วน',
    build: () =>
      draft({
        items: [item('ก', 1, 50, ['ก']), item('ข', 1, 450, ['ข'])],
        discount: rule('satang', 12000, 'proportional'),
      }),
    pass: true,
    expect: { ก: 38, ข: 342 },
  },
  {
    no: '17',
    title: 'ก 50 ข 450 ลดท้าย 120 เท่ากัน',
    build: () =>
      draft({
        items: [item('ก', 1, 50, ['ก']), item('ข', 1, 450, ['ข'])],
        discount: rule('satang', 12000, 'equal'),
      }),
    pass: false,
    reason: 'member.negative',
    expect: { ก: -10, ข: 390 },
  },
  {
    no: '18',
    title: 'ก 100 ข 300 ลดท้าย 10% ตามสัดส่วน',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก']), item('ข', 1, 300, ['ข'])],
        discount: rule('bps', 1000, 'proportional'),
      }),
    pass: true,
    expect: { ก: 90, ข: 270 },
  },
  {
    no: '19',
    title: 'ก 100 ข 300 ลดท้าย 40 เท่ากัน',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก']), item('ข', 1, 300, ['ข'])],
        discount: rule('satang', 4000, 'equal'),
      }),
    pass: true,
    expect: { ก: 80, ข: 280 },
  },
  {
    no: '20',
    title: 'ก 100 ข 300 ทิป 40 ตามสัดส่วน',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก']), item('ข', 1, 300, ['ข'])],
        tip: rule('satang', 4000, 'proportional'),
      }),
    pass: true,
    expect: { ก: 110, ข: 330 },
  },
  {
    no: '21',
    title: 'ก 100 ข 300 ทิป 40 เท่ากัน',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก']), item('ข', 1, 300, ['ข'])],
        tip: rule('satang', 4000, 'equal'),
      }),
    pass: true,
    expect: { ก: 120, ข: 320 },
  },
  {
    no: '22',
    title: 'ก 100 ข 300 ทิป 5% ตามสัดส่วน',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก']), item('ข', 1, 300, ['ข'])],
        tip: rule('bps', 500, 'proportional'),
      }),
    pass: true,
    expect: { ก: 105, ข: 315 },
  },
  {
    no: '23',
    title: 'ก 100 ปิดทั้งคู่ มีค่า 10% และ 7%',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก'])],
        service: rule('bps', 1000, 'proportional', false),
        vat: rule('bps', 700, 'proportional', false),
      }),
    pass: true,
    expect: { ก: 100 },
  },
  {
    no: '24',
    title: 'ก 100 เปิดเฉพาะบริการ 10%',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก'])],
        service: rule('bps', 1000, 'proportional'),
        vat: rule('bps', 700, 'proportional', false),
      }),
    pass: true,
    expect: { ก: 110 },
  },
  {
    no: '25',
    title: 'ก 100 เปิดเฉพาะ VAT 7%',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก'])],
        service: rule('bps', 1000, 'proportional', false),
        vat: rule('bps', 700, 'proportional'),
      }),
    pass: true,
    expect: { ก: 107 },
  },
  {
    no: '26',
    title: 'ก 100 เปิดบริการ 10% และ VAT 7%',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก'])],
        service: rule('bps', 1000, 'proportional'),
        vat: rule('bps', 700, 'proportional'),
      }),
    pass: true,
    expect: { ก: 117.7 },
  },
  {
    no: '27',
    title: 'ก 107 รวม VAT อยู่แล้ว ปิด VAT',
    build: () =>
      draft({
        items: [item('ก', 1, 107, ['ก'])],
        vat: rule('bps', 700, 'proportional', false),
      }),
    pass: true,
    expect: { ก: 107 },
  },
  {
    no: '28',
    title: 'ก 100 ข 300 บริการ 20 VAT 10 แบบบาท ตามสัดส่วน',
    build: () =>
      draft({
        items: [item('ก', 1, 100, ['ก']), item('ข', 1, 300, ['ข'])],
        service: rule('satang', 2000, 'proportional'),
        vat: rule('satang', 1000, 'proportional'),
      }),
    pass: true,
    expect: { ก: 107.5, ข: 322.5 },
  },
  {
    no: '29',
    title: '375 บริการ 10% VAT 7% ใบ 441 หารเท่า ก ข ค',
    build: () =>
      draft({
        mode: 'equal',
        items: [item('อาหาร', 1, 375, ['ก', 'ข', 'ค'])],
        selected: ['ก', 'ข', 'ค'],
        service: rule('bps', 1000, 'proportional'),
        vat: rule('bps', 700, 'proportional'),
        receiptBaht: 441,
      }),
    pass: true,
    expect: { ก: 147, ข: 147, ค: 147, อ: 0 },
    diffBaht: 0.38,
  },
  {
    no: '30',
    title: 'ข้อ 29 ปิดทั้งคู่ ใบ 441',
    build: () =>
      draft({
        mode: 'equal',
        items: [item('อาหาร', 1, 375, ['ก', 'ข', 'ค'])],
        selected: ['ก', 'ข', 'ค'],
        service: rule('bps', 1000, 'proportional', false),
        vat: rule('bps', 700, 'proportional', false),
        receiptBaht: 441,
      }),
    pass: false,
    reason: 'receipt.diffTooLarge',
    expect: {},
    diffBaht: -66,
  },
  {
    no: '31',
    title: '100 ใบ 99.01 ก คนเดียว',
    build: () => draft({ items: [item('ก', 1, 100, ['ก'])], receiptBaht: 99.01 }),
    pass: true,
    expect: { ก: 99.01, อ: 0 },
    diffBaht: 0.99,
  },
  {
    no: '32',
    title: '100 ใบ 100.99 ก คนเดียว',
    build: () => draft({ items: [item('ก', 1, 100, ['ก'])], receiptBaht: 100.99 }),
    pass: true,
    expect: { ก: 100.99, อ: 0 },
    diffBaht: -0.99,
  },
  {
    no: '33',
    title: '100 ใบ 99',
    build: () => draft({ items: [item('ก', 1, 100, ['ก'])], receiptBaht: 99 }),
    pass: false,
    reason: 'receipt.diffTooLarge',
    expect: {},
    diffBaht: 1,
  },
  {
    no: '34',
    title: '100 ใบ 101',
    build: () => draft({ items: [item('ก', 1, 100, ['ก'])], receiptBaht: 101 }),
    pass: false,
    reason: 'receipt.diffTooLarge',
    expect: {},
    diffBaht: -1,
  },
  {
    no: '35',
    title: 'ก 50 ลดท้าย 50',
    build: () =>
      draft({
        items: [item('ก', 1, 50, ['ก'])],
        discount: rule('satang', 5000, 'proportional'),
      }),
    pass: false,
    reason: 'total.notPositive',
    expect: { ก: 0 },
  },
  {
    no: '36',
    title: 'อ 50 ก 450 ลดท้าย 120 เท่ากัน',
    build: () =>
      draft({
        items: [item('อ', 1, 50, ['อ']), item('ก', 1, 450, ['ก'])],
        discount: rule('satang', 12000, 'equal'),
      }),
    pass: false,
    reason: 'member.negative',
    surplus: 0,
    expect: { อ: -10, ก: 390 },
  },
];
