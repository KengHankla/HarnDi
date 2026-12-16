// Receipt picture check: only PNG or JPEG as a base64 data URL, at most 5 MiB decoded.
// The first bytes must match the declared type, so a renamed file is refused.
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export type ReceiptCheck = { ok: true } | { ok: false; message: string };

const DATA_URL = /^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIG = Buffer.from([0xff, 0xd8, 0xff]);

export function checkReceipt(value: unknown): ReceiptCheck {
  if (value === null) return { ok: true };
  if (typeof value !== 'string') return { ok: false, message: 'ใบเสร็จต้องเป็นรูป PNG หรือ JPEG หรือไม่มีรูป' };
  // Cheap length gate before decoding: base64 is about 4/3 of the decoded size.
  if (value.length > Math.ceil((MAX_RECEIPT_BYTES * 4) / 3) + 1024) {
    return { ok: false, message: 'รูปใบเสร็จใหญ่เกิน 5 MiB' };
  }
  const m = DATA_URL.exec(value);
  if (!m) return { ok: false, message: 'ต้องเป็นรูป PNG หรือ JPEG แบบ data URL (base64) เท่านั้น' };
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length === 0) return { ok: false, message: 'ไฟล์รูปว่างเปล่า' };
  if (bytes.length > MAX_RECEIPT_BYTES) return { ok: false, message: 'รูปใบเสร็จใหญ่เกิน 5 MiB' };
  const isPng = m[1] === 'image/png';
  const sig = isPng ? PNG_SIG : JPEG_SIG;
  if (!bytes.subarray(0, sig.length).equals(sig)) {
    return { ok: false, message: 'เนื้อไฟล์ไม่ตรงกับชนิดรูปที่ระบุ' };
  }
  return { ok: true };
}
