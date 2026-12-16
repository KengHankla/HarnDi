// ชนิดข้อมูลตามข้อตกลงหลังบ้านในแผน (plan.md ข้อ 3–5) และกติกาการแก้สมาชิก/รายการฝั่งหน้าจอ
// ค่าที่คำนวณจริงมาจากหลังบ้านเท่านั้น

export const OWNER_ID = "owner";
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export type Unit = "satang" | "bps";
export type Allocation = "proportional" | "equal";
export type SplitMode = "equal" | "item";

// value = null หมายถึงยังไม่ได้กรอก (ต่างจาก 0 ที่หมายถึงกรอกเป็นศูนย์)
export interface Adjust {
  enabled: boolean;
  unit: Unit;
  value: number | null;
}

export interface Charge extends Adjust {
  allocation: Allocation;
}

export interface Member {
  id: string;
  name: string;
}

export interface Item {
  id: string;
  name: string;
  quantity: number;
  unitSatang: number | null; // null = ยังไม่ได้กรอกราคา
  discount: Adjust;
  memberIds: string[];
}

export interface Charges {
  discount: Charge;
  service: Charge;
  vat: Charge;
  tip: Charge;
}

export interface Draft {
  title: string;
  shop: string;
  date: string | null; // null = ยังไม่ได้กรอกวันที่
  note: string;
  receipt: string | null;
  netSatang: number | null;
  items: Item[];
  members: Member[];
  mode: SplitMode;
  selectedIds: string[];
  charges: Charges;
  itemsConfirmed: boolean;
}

export interface Issue {
  field: string;
  message: string;
  // true = ห้ามผ่าน (ต้องแก้ก่อน) false = คำเตือนที่ยังผ่านได้ ไม่มีค่า = ถือว่าห้ามผ่าน
  blocking?: boolean;
}

export interface ShareLine {
  label: string;
  amountSatang: number;
}

export interface Share {
  memberId: string;
  amountSatang: number;
  lines: ShareLine[];
}

export interface Preview {
  calculatedSatang: number;
  // ยอดที่ใช้หารจริงหลังปัดตามใบเสร็จ และเศษที่เจ้าของได้จากการปัด (มีเมื่อหลังบ้านส่งมา)
  targetSatang?: number | null;
  ownerSurplusSatang?: number;
  // null เมื่อยังไม่ได้กรอกยอดสุทธิบนใบเสร็จ (ตรงกับหลังบ้าน)
  differenceSatang: number | null;
  canConfirmItems: boolean;
  canSplit: boolean;
  issues: Issue[];
  shares: Share[];
}

// รหัสของสมาชิกหรือรายการที่เพิ่มใหม่ในเครื่อง ต้องขึ้นต้น tmp_ เสมอ
// หลังบันทึกหลังบ้านจะให้รหัสถาวรแทน (ดู adoptSavedIds) รหัสอื่นที่ไม่รู้จักถูกปฏิเสธด้วย unknown_id
export const TMP_PREFIX = "tmp_";

export function newTmpId(): string {
  return `${TMP_PREFIX}${crypto.randomUUID()}`;
}

export function isTmpId(id: string): boolean {
  return id.startsWith(TMP_PREFIX);
}

// React key ของแถวสมาชิกและรายการ ต้องคงเดิมแม้รหัสเปลี่ยนจาก tmp_ เป็นรหัสถาวร
// ไม่อย่างนั้นแถวจะถูกสร้างใหม่และช่องที่กำลังพิมพ์จะหลุดโฟกัส
const rowKeyAlias = new Map<string, string>();

export function rowKey(id: string): string {
  return rowKeyAlias.get(id) ?? id;
}

// หลังบันทึกสำเร็จ หลังบ้านคืนรหัสถาวรตามลำดับเดิม (ไม่เรียงใหม่) จึงจับคู่ด้วยตำแหน่ง
// และตรวจชื่อด้วย ถ้าไม่ตรงจะไม่เปลี่ยนรหัสเลย เพื่อไม่ให้สมาชิกซ้ำเมื่อบันทึกรอบถัดไป
// จับคู่รหัส tmp_ ที่ส่งไปกับรหัสถาวรที่ได้กลับมา และจำ React key เดิมของแถวนั้นไว้
function pairSavedIds(sent: Draft, saved: Draft): { memberMap: Map<string, string>; itemMap: Map<string, string> } {
  const memberMap = new Map<string, string>();
  const itemMap = new Map<string, string>();
  if (sent.members.length === saved.members.length) {
    sent.members.forEach((m, i) => {
      const got = saved.members[i];
      if (isTmpId(m.id) && got.name.trim() === m.name.trim()) memberMap.set(m.id, got.id);
    });
  }
  if (sent.items.length === saved.items.length) {
    sent.items.forEach((it, i) => {
      if (isTmpId(it.id) && saved.items[i].name.trim() === it.name.trim()) {
        itemMap.set(it.id, saved.items[i].id);
      }
    });
  }
  for (const [tmp, permanent] of [...memberMap, ...itemMap]) {
    rowKeyAlias.set(permanent, rowKeyAlias.get(tmp) ?? tmp);
  }
  return { memberMap, itemMap };
}

// ใช้ตอนบันทึกสำเร็จโดยไม่มีการแก้ค้าง: รับฉบับจากหลังบ้านได้ทันที แต่ต้องจำ React key ไว้ด้วย
export function rememberSavedIds(sent: Draft, saved: Draft): void {
  pairSavedIds(sent, saved);
}

// ใช้กับฉบับที่ถูกแก้ระหว่างรอการบันทึก: รหัสในฉบับนั้นถูกเปลี่ยนตาม และความสัมพันธ์ยังอยู่
export function adoptSavedIds(current: Draft, sent: Draft, saved: Draft): Draft {
  const { memberMap, itemMap } = pairSavedIds(sent, saved);
  if (memberMap.size === 0 && itemMap.size === 0) return current;
  const memberOf = (id: string) => memberMap.get(id) ?? id;
  return {
    ...current,
    members: current.members.map((m) => ({ ...m, id: memberOf(m.id) })),
    selectedIds: current.selectedIds.map(memberOf),
    items: current.items.map((it) => ({
      ...it,
      id: itemMap.get(it.id) ?? it.id,
      memberIds: it.memberIds.map(memberOf),
    })),
  };
}

// วันที่ของเครื่องในรูป YYYY-MM-DD (ไม่ใช้ toISOString เพราะจะเลื่อนวันตามเขตเวลา)
export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const offAdjust = (unit: Unit): Adjust => ({ enabled: false, unit, value: null });
const offCharge = (unit: Unit): Charge => ({ ...offAdjust(unit), allocation: "proportional" });

// บิลใหม่: เจ้าของคนเดียว ทุกช่องภาษีและค่าบริการไม่ติ๊ก (US-22 AC1)
export function emptyDraft(date: string | null): Draft {
  return {
    title: "",
    shop: "",
    date,
    note: "",
    receipt: null,
    netSatang: null,
    items: [],
    members: [{ id: OWNER_ID, name: "เจ้าของบิล" }],
    mode: "equal",
    selectedIds: [OWNER_ID],
    charges: {
      discount: offCharge("satang"),
      service: offCharge("bps"),
      vat: offCharge("bps"),
      tip: offCharge("satang"),
    },
    itemsConfirmed: false,
  };
}

export function newItem(): Item {
  return {
    id: newTmpId(),
    name: "",
    quantity: 1,
    unitSatang: null,
    discount: offAdjust("satang"),
    memberIds: [],
  };
}

// ตรวจชื่อสมาชิก: ไม่ว่าง ไม่ซ้ำ (เทียบหลังตัดช่องว่างรอบชื่อ) ไม่สนตัวพิมพ์เล็กใหญ่
export function memberNameError(name: string, members: Member[], exceptId?: string): string | null {
  const clean = name.trim();
  if (clean === "") return "ใส่ชื่อก่อน";
  if (clean.length > 40) return "ชื่อยาวเกิน 40 ตัวอักษร";
  const lower = clean.toLocaleLowerCase("th");
  const clash = members.some(
    (m) => m.id !== exceptId && m.name.trim().toLocaleLowerCase("th") === lower,
  );
  return clash ? "ชื่อนี้มีอยู่แล้ว ตั้งชื่ออื่นให้ต่างกัน" : null;
}

// ลบเพื่อนแล้วไม่เหลือรหัสค้างในรายการหรือการเลือก (เจ้าของลบไม่ได้)
export function removeMember(draft: Draft, memberId: string): Draft {
  if (memberId === OWNER_ID) return draft;
  return {
    ...draft,
    members: draft.members.filter((m) => m.id !== memberId),
    selectedIds: draft.selectedIds.filter((id) => id !== memberId),
    items: draft.items.map((item) => ({
      ...item,
      memberIds: item.memberIds.filter((id) => id !== memberId),
    })),
  };
}

// รายการที่ไม่มีคนรับ ยืนยันยอดไม่ได้ (US-06 AC3)
export function itemsWithoutMembers(draft: Draft): Item[] {
  return draft.items.filter((item) => item.memberIds.length === 0);
}

// ส่วนลดหรือค่าที่ยังไม่มีให้คิดในรายการ: ชี้เฉพาะรายการที่กรอกแล้ว
export function isItemFilled(item: Item): boolean {
  return item.name.trim() !== "" && item.unitSatang !== null && item.unitSatang > 0;
}

// ข้อมูลเงินเปลี่ยน ต้องกดยืนยันรายการใหม่ (US-03 AC2)
export function clearItemsConfirmed(draft: Draft): Draft {
  return draft.itemsConfirmed ? { ...draft, itemsConfirmed: false } : draft;
}

// แปลงชื่อช่องจาก issues ของหลังบ้านเป็นหัวข้อบนหน้าจอ เพื่อให้กดไปแก้ได้
export function sectionForField(field: string): string {
  if (field.startsWith("items") || field.startsWith("netSatang") || field.startsWith("receipt")) {
    return "sec-items";
  }
  if (field.startsWith("members")) return "sec-members";
  if (field.startsWith("selectedIds") || field.startsWith("mode")) return "sec-split";
  if (field.startsWith("charges")) return "sec-charges";
  return "sec-summary";
}
