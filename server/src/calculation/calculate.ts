import { Frac } from './fraction';
import { Allocation, Draft, OWNER_ID, Unit } from '../bills/draft.types';

// Pure calculation. No I/O, no clock. Same input gives same output.
//
// Order: item lines (after item discount) -> per-person food -> bill charges in the
// order discount, service, VAT, tip. A percent amount uses the bill total so far.
// A proportional charge is shared by each person's food after item discount (US-07),
// not by the running total, so earlier equal charges do not change the weights.
// Then: check the calculated total and each person BEFORE the receipt is used ->
// receipt check (under 100 satang: use the receipt total) -> scale -> round up once
// per friend -> owner takes the remainder.

export const RECEIPT_TOLERANCE = 100n; // satang: differences below this use the receipt total

export interface Issue {
  code: string;
  field: string;
  message: string;
  blocking: boolean;
}

export interface Line {
  label: string;
  amountSatang: number;
}

export interface Share {
  memberId: string;
  amountSatang: number;
  lines: Line[];
}

export interface CalcResult {
  calculatedSatang: number;
  receiptSatang: number | null;
  differenceSatang: number | null; // calculated minus receipt
  targetSatang: number | null; // total used for the split
  ownerSurplusSatang: number; // > 0 only when friends' round-up gave the owner extra (real rounding)
  canConfirmItems: boolean;
  issues: Issue[];
  shares: Share[];
}

const CHARGE_ORDER = ['discount', 'service', 'vat', 'tip'] as const;
const CHARGE_LABEL: Record<(typeof CHARGE_ORDER)[number], string> = {
  discount: 'ส่วนลดท้ายบิล',
  service: 'ค่าบริการ',
  vat: 'VAT',
  tip: 'ทิป',
};

function amountFrom(unit: Unit, value: number, base: Frac): Frac {
  if (unit === 'satang') return Frac.of(value);
  return Frac.of(base.mul(Frac.of(value, 10000)).roundHalfUp());
}

export function calculate(draft: Draft): CalcResult {
  const issues: Issue[] = [];
  const block = (code: string, field: string, message: string) =>
    issues.push({ code, field, message, blocking: true });

  const contribs = new Map<string, { label: string; value: Frac }[]>();
  for (const m of draft.members) contribs.set(m.id, []);
  const add = (id: string, label: string, value: Frac) => {
    const list = contribs.get(id);
    if (list) list.push({ label, value });
  };
  const runOf = (id: string): Frac =>
    (contribs.get(id) ?? []).reduce((acc, c) => acc.add(c.value), Frac.ZERO);
  const sumAll = (): Frac =>
    draft.members.reduce((acc, m) => acc.add(runOf(m.id)), Frac.ZERO);

  if (draft.items.length === 0) block('items.empty', 'items', 'ยังไม่มีรายการในบิล');
  if (!draft.members.some((m) => m.id !== OWNER_ID)) {
    block('members.onlyOwner', 'members', 'ต้องมีสมาชิกอย่างน้อย 1 คนนอกจากเจ้าของ');
  }

  // 1) Item lines after item discount.
  type Row = { name: string; line: bigint; memberIds: string[] };
  const rows: Row[] = [];
  draft.items.forEach((it, i) => {
    const field = `items[${i}]`;
    if (it.quantity === null || it.unitSatang === null) {
      block('item.incomplete', field, `รายการ "${it.name || i + 1}" ยังกรอกจำนวนหรือราคาไม่ครบ`);
      return;
    }
    const gross = BigInt(it.quantity) * BigInt(it.unitSatang);
    let disc = 0n;
    if (it.discount.enabled) {
      if (it.discount.value === null) {
        block('item.discountMissing', `${field}.discount.value`, `ส่วนลดรายการ "${it.name}" ยังไม่ได้กรอกค่า`);
      } else {
        disc = amountFrom(it.discount.unit, it.discount.value, Frac.of(gross)).toBigInt();
      }
    }
    const line = gross - disc;
    if (line < 0n) {
      block('item.overDiscount', `${field}.discount`, `ส่วนลดรายการ "${it.name}" มากกว่าราคาของรายการ`);
    }
    rows.push({ name: it.name || `รายการ ${i + 1}`, line, memberIds: it.memberIds });
  });

  // 2) Food per person.
  const participantsFromItems = new Set<string>();
  if (draft.mode === 'item') {
    rows.forEach((r, i) => {
      if (r.memberIds.length === 0) {
        block('item.noMembers', `items[${i}].memberIds`, `รายการ "${r.name}" ยังไม่มีคนรับ`);
        return;
      }
      const share = Frac.of(r.line).div(Frac.of(r.memberIds.length));
      for (const id of r.memberIds) {
        add(id, r.name, share);
        participantsFromItems.add(id);
      }
    });
  } else {
    if (draft.selectedIds.length === 0) {
      block('split.noSelected', 'selectedIds', 'ยังไม่ได้เลือกคนที่จะหารเท่า');
    } else {
      const total = rows.reduce((acc, r) => acc + r.line, 0n);
      const share = Frac.of(total).div(Frac.of(draft.selectedIds.length));
      for (const id of draft.selectedIds) add(id, 'ค่าอาหาร (หารเท่า)', share);
    }
  }

  // Food after item discount, per person. Weights for proportional bill charges (US-07).
  const food = new Map<string, Frac>();
  for (const m of draft.members) food.set(m.id, runOf(m.id));
  const foodTotal = [...food.values()].reduce((acc, v) => acc.add(v), Frac.ZERO);

  const participantsEqualMode = new Set(draft.mode === 'equal' ? draft.selectedIds : [...participantsFromItems]);

  // 3) Bill charges in fixed order. Percent amount is taken from the bill total so far.
  for (const key of CHARGE_ORDER) {
    const rule = draft.charges[key];
    if (!rule.enabled) continue;
    if (rule.value === null) {
      block('charge.missing', `charges.${key}.value`, `${CHARGE_LABEL[key]} ยังไม่ได้กรอกค่า`);
      continue;
    }
    const amt = amountFrom(rule.unit, rule.value, sumAll());
    const signed = key === 'discount' ? amt.mul(Frac.of(-1)) : amt;
    const label = CHARGE_LABEL[key];
    const allocation: Allocation = rule.allocation;

    if (allocation === 'proportional') {
      if (foodTotal.sign() === 0) {
        block('split.zeroBase', `charges.${key}`, `${label} คิดตามสัดส่วนไม่ได้ เพราะยอดอาหารเป็นศูนย์`);
        continue;
      }
      for (const m of draft.members) {
        const part = signed.mul(food.get(m.id) ?? Frac.ZERO).div(foodTotal);
        if (part.sign() !== 0) add(m.id, label, part);
      }
    } else {
      const ids = [...participantsEqualMode];
      if (ids.length === 0) {
        block('split.noParticipants', `charges.${key}`, `${label} หารเท่าไม่ได้ เพราะยังไม่มีคนรับ`);
        continue;
      }
      const part = signed.div(Frac.of(ids.length));
      for (const id of ids) add(id, label, part);
    }
  }

  // 4) Check the calculated total and each person BEFORE any receipt adjustment.
  // A receipt total must never hide a zero or negative bill or a negative person.
  const calcFrac = sumAll();
  const calcSat = calcFrac.isInteger() ? calcFrac.toBigInt() : null;
  if (calcSat === null) block('internal.fraction', 'items', 'ผลคำนวณไม่เป็นสตางค์เต็ม');
  const calculated = calcSat ?? 0n;

  if (calculated <= 0n) {
    block('total.notPositive', 'items', 'ยอดคำนวณของบิลต้องมากกว่า 0 บาท');
  }
  for (const [i, m] of draft.members.entries()) {
    if (runOf(m.id).sign() < 0) {
      block('member.negative', `members[${i}]`, `${m.name} ยอดติดลบ (ต้องแก้ส่วนลดหรือรายการก่อน)`);
    }
  }

  // 5) Compare with the receipt. Under 100 satang: use the receipt total.
  const receipt = draft.netSatang === null ? null : BigInt(draft.netSatang);
  const diff = receipt === null ? null : calculated - receipt;
  if (diff !== null && (diff >= RECEIPT_TOLERANCE || diff <= -RECEIPT_TOLERANCE)) {
    block(
      'receipt.diffTooLarge',
      'netSatang',
      `ยอดคำนวณต่างจากใบเสร็จ ${fmt(diff)} บาท (ต้องต่างน้อยกว่า 1 บาท)`,
    );
    for (const key of ['service', 'vat'] as const) {
      const rule = draft.charges[key];
      if (!rule.enabled && rule.value !== null && rule.value > 0) {
        block(
          'charge.notTicked',
          `charges.${key}`,
          `ใบเสร็จมี${CHARGE_LABEL[key]} แต่ยังไม่ได้ติ๊ก`,
        );
      }
    }
  } else if (diff !== null && diff !== 0n) {
    issues.push({
      code: 'receipt.roundedToReceipt',
      field: 'netSatang',
      message: `ต่าง ${fmt(diff)} บาท หารจากยอดสุทธิบนใบเสร็จ`,
      blocking: false,
    });
  }
  const target = receipt !== null && diff !== null && diff > -RECEIPT_TOLERANCE && diff < RECEIPT_TOLERANCE
    ? receipt
    : calculated;

  if (target <= 0n && calculated > 0n) {
    block('total.notPositive', 'netSatang', 'ยอดสุทธิที่ใช้หารต้องมากกว่า 0 บาท');
  }

  // 6) Scale to the target total before rounding. Only when the calculated total is positive.
  if (calculated > 0n && target > 0n && target !== calculated && calcSat !== null) {
    const factor = Frac.of(target).div(Frac.of(calculated));
    for (const list of contribs.values()) {
      for (const c of list) c.value = c.value.mul(factor);
    }
  }

  // 7) Round up once per friend. Owner takes the remainder.
  const finals = new Map<string, bigint>();
  let friendsTotal = 0n;
  let friendCount = 0n;
  for (const m of draft.members) {
    if (m.id === OWNER_ID) continue;
    const v = runOf(m.id).ceil();
    finals.set(m.id, v);
    friendsTotal += v;
    friendCount += 1n;
  }
  const ownerFinal = target - friendsTotal;
  // A negative owner share before rounding is a discount problem: member.negative already
  // blocks it, so the rounding check must not repeat it. It only guards the rounding itself.
  const ownerExact = runOf(OWNER_ID);
  if (ownerExact.sign() >= 0 && ownerFinal < -friendCount) {
    block('internal.ownerRounding', 'members', 'เศษปัดของเจ้าของเกินขอบเขตที่ยอมรับ');
  }
  finals.set(OWNER_ID, ownerFinal);

  // 8) Explain each person's total in lines. Rounding gap goes in a last line.
  const shares: Share[] = draft.members.map((m) => {
    const final = finals.get(m.id) ?? 0n;
    const lines: Line[] = [];
    let sumRounded = 0n;
    for (const c of contribs.get(m.id) ?? []) {
      const r = c.value.roundHalfUp();
      sumRounded += r;
      lines.push({ label: c.label, amountSatang: Number(r) });
    }
    const adjust = final - sumRounded;
    if (adjust !== 0n) {
      lines.push({
        label: m.id === OWNER_ID ? 'เศษของเจ้าของ (ปัดขึ้นของเพื่อน)' : 'ปัดเศษเป็นสตางค์',
        amountSatang: Number(adjust),
      });
    }
    return { memberId: m.id, amountSatang: Number(final), lines };
  });

  const canConfirmItems = !issues.some((i) => i.blocking);

  // Owner surplus: only when the bill passes, the owner's own share was not negative
  // before rounding, and rounding left the owner below zero (the owner absorbs the friends'
  // round-up, per US-08). A discount excess is never a surplus; it is blocked instead.
  const ownerSurplus = canConfirmItems && ownerExact.sign() >= 0 && ownerFinal < 0n ? -ownerFinal : 0n;

  return {
    calculatedSatang: Number(calculated),
    receiptSatang: receipt === null ? null : Number(receipt),
    differenceSatang: diff === null ? null : Number(diff),
    targetSatang: Number(target),
    ownerSurplusSatang: Number(ownerSurplus),
    canConfirmItems,
    issues,
    shares,
  };
}

function fmt(satang: bigint): string {
  const neg = satang < 0n;
  const abs = neg ? -satang : satang;
  const baht = abs / 100n;
  const rest = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : '+'}${baht}.${rest}`;
}
