// Turns the client's JSON into a clean Draft. Rejects unknown fields, bad numbers and
// dangling member references. New rows get server ids (client sends ids starting with tmp_).
import { randomBytes } from 'crypto';
import { ApiError } from '../common/api-error';
import { Issues, checkKeys, cleanInt, cleanText, isObj } from '../common/validate';
import { ChargeRule, Charges, Draft, Item, Member, OWNER_ID } from './draft.types';
import { checkReceipt } from './receipt';

export const LIMITS = {
  members: 50,
  items: 200,
  selected: 50,
  memberName: 40,
  itemName: 100,
  title: 100,
  note: 1000,
  money: 100_000_000, // satang: 1,000,000 baht
  quantity: 9999,
  bps: 10000,
};

const DRAFT_KEYS = ['title', 'shop', 'date', 'note', 'receipt', 'netSatang', 'items', 'members', 'mode', 'selectedIds', 'charges'];
const ITEM_KEYS = ['id', 'name', 'quantity', 'unitSatang', 'discount', 'memberIds'];
const CHARGE_KEYS = ['discount', 'service', 'vat', 'tip'];

type Adj = { enabled: boolean; unit: 'satang' | 'bps'; value: number | null; allocation?: 'proportional' | 'equal' };

const newId = (prefix: string) => prefix + randomBytes(6).toString('hex');
const isTmp = (id: string) => id.startsWith('tmp_');

function cleanAdjust(v: unknown, path: string, issues: Issues, withAllocation: boolean): Adj {
  const out: Adj = { enabled: false, unit: 'satang', value: null };
  if (!isObj(v)) {
    issues.add(path, 'type', 'ต้องเป็นอ็อบเจกต์');
    return out;
  }
  checkKeys(v, withAllocation ? ['enabled', 'unit', 'value', 'allocation'] : ['enabled', 'unit', 'value'], `${path}.`, issues);
  if (typeof v.enabled === 'boolean') out.enabled = v.enabled;
  else issues.add(`${path}.enabled`, 'type', 'ต้องเป็น true หรือ false');
  if (v.unit === 'satang' || v.unit === 'bps') out.unit = v.unit;
  else issues.add(`${path}.unit`, 'enum', 'ต้องเป็น satang หรือ bps');
  out.value =
    v.value === null ? null : cleanInt(v.value, `${path}.value`, 0, out.unit === 'bps' ? LIMITS.bps : LIMITS.money, issues);
  if (withAllocation) {
    if (v.allocation === 'equal' || v.allocation === 'proportional') out.allocation = v.allocation;
    else {
      issues.add(`${path}.allocation`, 'enum', 'ต้องเป็น proportional หรือ equal');
      out.allocation = 'proportional';
    }
  }
  return out;
}

function toRule(a: Adj): ChargeRule {
  return { enabled: a.enabled, unit: a.unit, value: a.value, allocation: a.allocation ?? 'proportional' };
}

function cleanDate(v: unknown, issues: Issues): string | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    issues.add('date', 'format', 'วันที่ต้องเป็นรูปแบบ YYYY-MM-DD');
    return null;
  }
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    issues.add('date', 'format', 'วันที่ไม่มีอยู่จริง');
    return null;
  }
  return v;
}

type RefOf = (raw: unknown, path: string) => string | null;

function cleanMembers(raw: unknown, prev: Draft, issues: Issues): { members: Member[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  const out: Member[] = [];
  if (!Array.isArray(raw)) {
    issues.add('members', 'type', 'ต้องเป็นรายการสมาชิก');
    return { members: out, idMap };
  }
  if (raw.length === 0 || raw.length > LIMITS.members) {
    issues.add('members', 'range', `มีสมาชิกได้ 1 ถึง ${LIMITS.members} คน`);
  }
  const prevIds = new Set(prev.members.map((m) => m.id));
  raw.forEach((m, i) => {
    const path = `members[${i}]`;
    if (!isObj(m)) {
      issues.add(path, 'type', 'ต้องเป็นอ็อบเจกต์');
      return;
    }
    checkKeys(m, ['id', 'name'], `${path}.`, issues);
    if (typeof m.id !== 'string' || m.id.length === 0 || m.id.length > 64) {
      issues.add(`${path}.id`, 'type', 'รหัสสมาชิกไม่ถูกต้อง');
      return;
    }
    let id: string;
    if (m.id === OWNER_ID) id = OWNER_ID;
    else if (isTmp(m.id)) id = newId('m_');
    else if (prevIds.has(m.id)) id = m.id;
    else {
      issues.add(`${path}.id`, 'unknown_id', 'ไม่รู้จักรหัสสมาชิกนี้');
      return;
    }
    if (idMap.has(m.id)) {
      issues.add(`${path}.id`, 'duplicate_id', 'รหัสสมาชิกซ้ำ');
      return;
    }
    idMap.set(m.id, id);
    out.push({ id, name: cleanText(m.name, `${path}.name`, LIMITS.memberName, issues, true) });
  });
  if (!out.some((m) => m.id === OWNER_ID)) issues.add('members', 'owner_missing', 'ต้องมีเจ้าของบิลในรายชื่อเสมอ');
  const seen = new Set<string>();
  out.forEach((m, i) => {
    const key = m.name.toLowerCase();
    if (seen.has(key)) issues.add(`members[${i}].name`, 'duplicate_name', 'ชื่อนี้ซ้ำกับสมาชิกคนอื่น');
    seen.add(key);
  });
  return { members: out, idMap };
}

function cleanRefList(raw: unknown, path: string, refOf: RefOf, issues: Issues): string[] {
  if (!Array.isArray(raw)) {
    issues.add(path, 'type', 'ต้องเป็นรายการ');
    return [];
  }
  if (raw.length > LIMITS.selected) issues.add(path, 'range', `เลือกได้ไม่เกิน ${LIMITS.selected} คน`);
  const out: string[] = [];
  raw.forEach((r, j) => {
    const id = refOf(r, `${path}[${j}]`);
    if (id === null) return;
    if (out.includes(id)) issues.add(`${path}[${j}]`, 'duplicate', 'ซ้ำกับรายการก่อนหน้า');
    else out.push(id);
  });
  return out;
}

function cleanItems(raw: unknown, prev: Draft, refOf: RefOf, issues: Issues, tmpIds: Map<string, string>): Item[] {
  const out: Item[] = [];
  if (!Array.isArray(raw)) {
    issues.add('items', 'type', 'ต้องเป็นรายการอาหาร');
    return out;
  }
  if (raw.length > LIMITS.items) issues.add('items', 'range', `มีรายการได้ไม่เกิน ${LIMITS.items} รายการ`);
  const prevIds = new Set(prev.items.map((i) => i.id));
  const seen = new Set<string>();
  raw.forEach((it, i) => {
    const path = `items[${i}]`;
    if (!isObj(it)) {
      issues.add(path, 'type', 'ต้องเป็นอ็อบเจกต์');
      return;
    }
    checkKeys(it, ITEM_KEYS, `${path}.`, issues);
    if (typeof it.id !== 'string' || it.id.length === 0 || it.id.length > 64) {
      issues.add(`${path}.id`, 'type', 'รหัสรายการไม่ถูกต้อง');
      return;
    }
    let id: string;
    if (isTmp(it.id)) {
      id = newId('i_');
      tmpIds.set(it.id, id);
    } else if (prevIds.has(it.id)) id = it.id;
    else {
      issues.add(`${path}.id`, 'unknown_id', 'ไม่รู้จักรหัสรายการนี้');
      return;
    }
    if (seen.has(id)) issues.add(`${path}.id`, 'duplicate_id', 'รหัสรายการซ้ำ');
    seen.add(id);
    out.push({
      id,
      name: cleanText(it.name, `${path}.name`, LIMITS.itemName, issues, false),
      quantity: it.quantity === null ? null : cleanInt(it.quantity, `${path}.quantity`, 1, LIMITS.quantity, issues),
      unitSatang: it.unitSatang === null ? null : cleanInt(it.unitSatang, `${path}.unitSatang`, 0, LIMITS.money, issues),
      discount: cleanAdjust(it.discount, `${path}.discount`, issues, false),
      memberIds: cleanRefList(it.memberIds, `${path}.memberIds`, refOf, issues),
    });
  });
  return out;
}

// Parse and check a full draft. `prev` is the stored draft (or the default for a new bill).
export function parseDraft(raw: unknown, prev: Draft): Draft {
  return parseDraftWithIds(raw, prev).draft;
}

// Same as parseDraft, and also returns the client tmp_ ids mapped to the ids the server
// assigned (members and items), so the web can match results to people before saving.
export function parseDraftWithIds(raw: unknown, prev: Draft): { draft: Draft; tmpIds: Record<string, string> } {
  if (!isObj(raw)) throw new ApiError(400, 'bad_body', 'ข้อมูลบิลต้องเป็นอ็อบเจกต์ JSON');
  const issues = new Issues();
  checkKeys(raw, DRAFT_KEYS, '', issues);

  const title = cleanText(raw.title, 'title', LIMITS.title, issues, false);
  const shop = cleanText(raw.shop, 'shop', LIMITS.title, issues, false);
  const note = cleanText(raw.note, 'note', LIMITS.note, issues, false);
  const date = cleanDate(raw.date, issues);

  const receipt = checkReceipt(raw.receipt);
  if (!receipt.ok) issues.add('receipt', 'invalid_receipt', receipt.message);

  const netSatang = raw.netSatang === null ? null : cleanInt(raw.netSatang, 'netSatang', 0, LIMITS.money, issues);

  const { members, idMap } = cleanMembers(raw.members, prev, issues);
  const refOf: RefOf = (r, path) => {
    if (typeof r === 'string' && idMap.has(r)) return idMap.get(r) as string;
    issues.add(path, 'member.unknownReference', 'สมาชิกนี้ถูกลบหรือไม่มีในบิลแล้ว');
    return null;
  };
  const tmpIds = new Map<string, string>();
  for (const [client, server] of idMap) if (isTmp(client)) tmpIds.set(client, server);
  const items = cleanItems(raw.items, prev, refOf, issues, tmpIds);
  const selectedIds = cleanRefList(raw.selectedIds, 'selectedIds', refOf, issues);

  if (raw.mode !== 'item' && raw.mode !== 'equal') issues.add('mode', 'enum', 'ต้องเป็น item หรือ equal');
  const mode = raw.mode === 'equal' ? 'equal' : 'item';

  const rc = isObj(raw.charges) ? raw.charges : undefined;
  if (!rc) issues.add('charges', 'type', 'ต้องเป็นอ็อบเจกต์');
  checkKeys(rc ?? {}, CHARGE_KEYS, 'charges.', issues);
  const charges: Charges = {
    discount: toRule(cleanAdjust(rc?.discount, 'charges.discount', issues, true)),
    service: toRule(cleanAdjust(rc?.service, 'charges.service', issues, true)),
    vat: toRule(cleanAdjust(rc?.vat, 'charges.vat', issues, true)),
    tip: toRule(cleanAdjust(rc?.tip, 'charges.tip', issues, true)),
  };

  issues.throwIfAny();
  const draft: Draft = {
    title,
    shop,
    date,
    note,
    receipt: raw.receipt as string | null,
    netSatang,
    items,
    members,
    mode,
    selectedIds,
    charges,
  };
  return { draft, tmpIds: Object.fromEntries(tmpIds) };
}
