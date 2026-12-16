// กุญแจลับของเจ้าของบิล: สุ่มในเครื่อง 32 ไบต์เป็น hex 64 ตัว
// กุญแจอยู่ในส่วนท้ายลิงก์ (#) ซึ่งไม่ถูกส่งไปเซิร์ฟเวอร์เป็นส่วนของ URL
// หน้าจอเก็บไว้ในเครื่องนี้เพื่อเปิดร่างล่าสุดเท่านั้น ห้ามใส่ใน log หรือ query

const KEY_PATTERN = /^[0-9a-f]{64}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const LATEST_STORAGE = "harndi.latestBill";
const PENDING_STORAGE = "harndi.pendingKey";

export interface OwnerCredential {
  id: string;
  key: string;
}

export type Route =
  | { kind: "home" }
  | { kind: "owner"; id: string; key: string | null }
  | { kind: "invalid" };

export function newOwnerKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isOwnerKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

// #/owner/{id} หรือ #/owner/{id}/{key}
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "").replace(/^\/+/, "");
  if (path === "" || path === "home") return { kind: "home" };
  const parts = path.split("/");
  if (parts[0] !== "owner" || parts.length < 2 || parts.length > 3) return { kind: "invalid" };
  const [, id, key] = parts;
  if (!ID_PATTERN.test(id)) return { kind: "invalid" };
  if (key !== undefined && !isOwnerKey(key)) return { kind: "invalid" };
  return { kind: "owner", id, key: key ?? null };
}

export function ownerHash(id: string, key: string): string {
  return `#/owner/${id}/${key}`;
}

export function ownerLink(id: string, key: string): string {
  return `${window.location.origin}/${ownerHash(id, key)}`;
}

function readStorage(name: string): string | null {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
}

function writeStorage(name: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(name);
    else window.localStorage.setItem(name, value);
  } catch {
    // เบราว์เซอร์ปิดการเก็บข้อมูล: ยังใช้งานได้ แต่เปิดร่างล่าสุดไม่ได้
  }
}

export function loadLatest(): OwnerCredential | null {
  const raw = readStorage(LATEST_STORAGE);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OwnerCredential>;
    if (typeof parsed.id === "string" && ID_PATTERN.test(parsed.id)
      && typeof parsed.key === "string" && isOwnerKey(parsed.key)) {
      return { id: parsed.id, key: parsed.key };
    }
  } catch {
    // ข้อมูลเสียหาย ให้ถือว่าไม่มี
  }
  return null;
}

export function rememberLatest(credential: OwnerCredential): void {
  writeStorage(LATEST_STORAGE, JSON.stringify(credential));
}

// ใช้กุญแจที่บันทึกไว้เมื่อเปิดบิลเดิมด้วยรหัสอย่างเดียว
export function keyForBill(id: string): string | null {
  const latest = loadLatest();
  return latest && latest.id === id ? latest.key : null;
}

// กันสร้างซ้ำ: เก็บกุญแจที่กำลังสร้างไว้ ถ้าส่งไม่สำเร็จ ครั้งถัดไปใช้กุญแจเดิม
export function pendingKey(): string | null {
  const raw = readStorage(PENDING_STORAGE);
  return raw && isOwnerKey(raw) ? raw : null;
}

export function setPendingKey(key: string | null): void {
  writeStorage(PENDING_STORAGE, key);
}
