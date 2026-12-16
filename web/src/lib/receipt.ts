import { MAX_RECEIPT_BYTES } from "./draft";

// ตรวจรูปใบเสร็จในเครื่องก่อนส่ง: ชนิด ขนาด และลายเซ็นไฟล์ (หลังบ้านตรวจซ้ำอีกชั้น)
export type ReceiptCheck = { ok: true; dataUrl: string } | { ok: false; error: string };

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((b, i) => bytes[i] === b);
}

// ใช้ FileReader ทั้งสองทาง (Blob.arrayBuffer ไม่มีในบางสภาพแวดล้อม เช่น jsdom รุ่นเก่า)
function readBlob(file: Blob, mode: "dataUrl" | "buffer"): Promise<ArrayBuffer | string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer | string);
    reader.onerror = () => reject(reader.error);
    if (mode === "dataUrl") reader.readAsDataURL(file);
    else reader.readAsArrayBuffer(file);
  });
}

async function readHead(file: Blob, length: number): Promise<Uint8Array> {
  const buffer = (await readBlob(file.slice(0, length), "buffer")) as ArrayBuffer;
  return new Uint8Array(buffer);
}

export async function checkReceiptFile(file: File): Promise<ReceiptCheck> {
  if (file.type !== "image/jpeg" && file.type !== "image/png") {
    return { ok: false, error: "รับเฉพาะไฟล์ JPEG หรือ PNG" };
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    return { ok: false, error: "รูปใหญ่เกิน 5 MB ลองถ่ายใหม่หรือย่อรูปก่อน" };
  }
  const head = await readHead(file, 4);
  const isJpeg = file.type === "image/jpeg" && startsWith(head, JPEG_SIGNATURE);
  const isPng = file.type === "image/png" && startsWith(head, PNG_SIGNATURE);
  if (!isJpeg && !isPng) {
    return { ok: false, error: "ไฟล์นี้ไม่ใช่รูป JPEG หรือ PNG ที่ถูกต้อง" };
  }
  return { ok: true, dataUrl: String(await readBlob(file, "dataUrl")) };
}
