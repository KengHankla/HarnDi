// เงินเก็บเป็นจำนวนเต็มสตางค์เสมอ หน้าจอแปลงข้อความที่พิมพ์เป็นสตางค์ที่นี่
// การคำนวณยอดจริงอยู่ที่หลังบ้าน หน้าจอแค่แสดงผล

export type ParsedMoney = { ok: true; value: number | null } | { ok: false; error: string };

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const PERCENT_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;

function cleanInput(text: string): string {
  return text.trim().replace(/,/g, "");
}

// "120" → 12000, "120.5" → 12050, "120.50" → 12050; ช่องว่าง = null (ไม่ระบุ)
export function parseBaht(text: string): ParsedMoney {
  const t = cleanInput(text);
  if (t === "") return { ok: true, value: null };
  if (!MONEY_PATTERN.test(t)) {
    return { ok: false, error: "กรอกเป็นตัวเลขเท่านั้น เช่น 120 หรือ 120.50 (ทศนิยมไม่เกิน 2 ตำแหน่ง)" };
  }
  const [whole, frac = ""] = t.split(".");
  const satang = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(satang)) return { ok: false, error: "จำนวนเงินใหญ่เกินไป" };
  return { ok: true, value: satang };
}

// "10" → 1000 bps, "7.5" → 750 bps (100 bps = 1%)
export function parsePercent(text: string): ParsedMoney {
  const t = cleanInput(text);
  if (t === "") return { ok: true, value: null };
  if (!PERCENT_PATTERN.test(t)) {
    return { ok: false, error: "กรอกเปอร์เซ็นต์เป็นตัวเลข เช่น 7 หรือ 7.5 (ไม่เกิน 100)" };
  }
  const [whole, frac = ""] = t.split(".");
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (bps > 10000) return { ok: false, error: "เปอร์เซ็นต์ต้องไม่เกิน 100" };
  return { ok: true, value: bps };
}

// จำนวนเต็มบวก เช่น จำนวนจาน
export function parseQuantity(text: string): ParsedMoney {
  const t = cleanInput(text);
  if (t === "") return { ok: false, error: "ใส่จำนวนอย่างน้อย 1" };
  if (!/^\d+$/.test(t) || Number(t) < 1 || Number(t) > 999) {
    return { ok: false, error: "จำนวนต้องเป็นตัวเลขเต็ม 1 ถึง 999" };
  }
  return { ok: true, value: Number(t) };
}

function groupThousands(whole: number): string {
  return whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// 12050 → "120.50" (ไม่มีคำว่าบาท ใส่เองตอนแสดง)
export function formatBaht(satang: number): string {
  const sign = satang < 0 ? "-" : "";
  const abs = Math.abs(satang);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${groupThousands(whole)}.${String(frac).padStart(2, "0")}`;
}

// 1000 bps → "10", 750 bps → "7.5" (ใช้ใส่ช่องกรอก)
export function formatPercentInput(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

// 12050 → "120.50" สำหรับช่องกรอก ไม่มีลูกน้ำ
export function formatBahtInput(satang: number): string {
  const abs = Math.abs(satang);
  const sign = satang < 0 ? "-" : "";
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
