import type { Draft, Issue, Preview } from "./draft";

// สัญญาตาม plan.md ข้อ 2–5 และ server/README.md (เมื่อหลังบ้านส่งมา)
// กุญแจอยู่ใน Authorization แบบ Bearer เท่านั้น ไม่อยู่ใน URL หรือ query

export interface BillResponse {
  id: string;
  status: string;
  version: number;
  // หลังบ้านเก็บสถานะยืนยันรายการไว้นอกตัวบิล (ตอบกลับมาระดับบน)
  itemsConfirmed: boolean;
  draft: Draft;
  preview: Preview | null;
}

// หลังบ้านไม่รับ itemsConfirmed ในตัวบิล (ตอบ 422 unknown_field) จึงตัดออกทุกครั้งก่อนส่ง
export type WireDraft = Omit<Draft, "itemsConfirmed">;

export function toWire(draft: Draft): WireDraft {
  const { itemsConfirmed: _confirmed, ...rest } = draft;
  return rest;
}

export type ApiErrorKind =
  | "auth" // 401, 403, 404: ลิงก์ไม่ถูกต้องหรือไม่มีสิทธิ์
  | "invalid" // 400, 422: ข้อมูลไม่ผ่านกติกา
  | "too_large" // 413
  | "rate_limited" // 429
  | "conflict" // 409 แก้จากเครื่องอื่นไปแล้ว
  | "network"
  | "server";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly issues: Issue[];

  constructor(kind: ApiErrorKind, status: number, message: string, issues: Issue[] = []) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.issues = issues;
  }
}

const DEFAULT_MESSAGES: Record<ApiErrorKind, string> = {
  auth: "ลิงก์นี้ไม่ถูกต้องหรือไม่มีสิทธิ์จัดการบิลนี้",
  invalid: "ข้อมูลยังไม่ถูกต้อง ตรวจช่องที่แจ้งแล้วลองใหม่",
  too_large: "ข้อมูลใหญ่เกินที่รับได้ ลดขนาดรูปแล้วลองใหม่",
  rate_limited: "ส่งคำขอถี่เกินไป รอสักครู่แล้วลองใหม่",
  conflict: "มีการแก้บิลนี้จากเครื่องอื่นไปแล้ว",
  network: "เชื่อมหลังบ้านไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
  server: "หลังบ้านมีปัญหา ลองใหม่อีกครั้ง",
};

function kindForStatus(status: number): ApiErrorKind {
  if (status === 401 || status === 403 || status === 404) return "auth";
  if (status === 400 || status === 422) return "invalid";
  if (status === 409) return "conflict";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limited";
  return "server";
}

function readIssues(body: unknown): Issue[] {
  if (!body || typeof body !== "object" || !("issues" in body)) return [];
  const raw = (body as { issues: unknown }).issues;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (i): i is Issue =>
      typeof i === "object" && i !== null && typeof (i as Issue).field === "string"
      && typeof (i as Issue).message === "string",
  );
}

// 404 มีสองความหมาย: ตอนสร้างบิลคือเชื่อมบริการไม่ได้ ตอนเปิดบิลคือไม่พบบิลนี้
interface NotFoundRule {
  kind: ApiErrorKind;
  message: string;
}

async function request<T>(
  method: string,
  path: string,
  key: string,
  body?: unknown,
  notFound?: NotFoundRule,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    throw new ApiError("network", 0, DEFAULT_MESSAGES.network);
  }

  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return data as T;

  if (response.status === 404 && notFound) {
    throw new ApiError(notFound.kind, 404, notFound.message);
  }
  const kind = kindForStatus(response.status);
  const message =
    data && typeof data === "object" && "message" in data && typeof (data as { message: unknown }).message === "string"
      ? (data as { message: string }).message
      : DEFAULT_MESSAGES[kind];
  throw new ApiError(kind, response.status, message, readIssues(data));
}

const CREATE_NOT_FOUND: NotFoundRule = {
  kind: "network",
  message: "สร้างบิลไม่ได้ เชื่อมบริการสร้างบิลไม่ได้ ตรวจว่าหลังบ้านเปิดอยู่ที่พอร์ตที่ตั้งไว้ แล้วลองใหม่",
};
const OPEN_NOT_FOUND: NotFoundRule = { kind: "auth", message: "ไม่พบบิลนี้" };

export const billApi = {
  create(key: string, draft: Draft): Promise<BillResponse> {
    return request<BillResponse>("POST", "/bills", key, { draft: toWire(draft) }, CREATE_NOT_FOUND);
  },
  get(id: string, key: string): Promise<BillResponse> {
    return request<BillResponse>("GET", `/bills/${encodeURIComponent(id)}`, key, undefined, OPEN_NOT_FOUND);
  },
  save(id: string, key: string, version: number, draft: Draft): Promise<BillResponse> {
    return request<BillResponse>("PUT", `/bills/${encodeURIComponent(id)}`, key, { version, draft: toWire(draft) });
  },
  preview(id: string, key: string, draft: Draft): Promise<Preview> {
    return request<Preview>("POST", `/bills/${encodeURIComponent(id)}/preview`, key, { draft: toWire(draft) });
  },
  // ยืนยันรายการบนหลังบ้าน ต้องส่ง version ของฉบับที่บันทึกแล้วเท่านั้น
  confirmItems(id: string, key: string, version: number): Promise<BillResponse> {
    return request<BillResponse>("POST", `/bills/${encodeURIComponent(id)}/confirm-items`, key, { version });
  },
};
