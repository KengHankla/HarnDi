import { vi } from "vitest";
import type { Draft, Preview } from "../src/lib/draft";

// เซิร์ฟเวอร์จำลอง (test double) สำหรับเทสต์หน้าจอเท่านั้น ใช้ข้อมูลสมมติ
// ทำตามพฤติกรรมของ server/src/bills ที่อ่านจากซอร์ส ณ วันที่เขียนเทสต์:
// - กุญแจต้องตรง (401 ไม่มี/รูปแบบผิด, 404 ไม่พบบิล, 403 กุญแจไม่ใช่เจ้าของ)
// - ไม่รับ itemsConfirmed ในตัวบิล (422 unknown_field)
// - ยืนยันรายการผ่าน POST /bills/:id/confirm-items โดยส่ง { version }
// - รหัสสมาชิก/รายการใหม่ต้องขึ้นต้น tmp_ หลังบันทึกได้รหัสถาวร (m_ / i_) รหัสอื่นที่ไม่รู้จักได้ 422 unknown_id
// - preview แปลงรหัส tmp_ เป็นรหัสชั่วคราวใหม่ ไม่เขียนลงบิล (เหมือนหลังบ้าน)
// - ยอดจริงมาจากหลังบ้าน เทสต์นี้แค่ตรวจการไหลของหน้าจอ ไม่ได้ตรวจการคำนวณ
// ข้อมูลที่นี่เป็น "จำลอง": ผลทั้งหมดที่มาจากไฟล์นี้ต้องแยกจากผลเชื่อมหลังบ้านจริงในรายงาน

interface StoredBill {
  id: string;
  key: string;
  version: number;
  draft: Draft;
  itemsConfirmed: boolean;
}

export interface FakeCall {
  method: string;
  path: string;
  auth: string | null;
  status: number;
  body: unknown;
}

export interface FakeServer {
  calls: FakeCall[];
  bills: Map<string, StoredBill>;
  // ทำให้ PUT ถัดไปตอบ 409 เพื่อจำลองการแก้จากเครื่องอื่น
  forceConflictOnNextSave: () => void;
  // เปลี่ยนฉบับในเซิร์ฟเวอร์เองเพื่อจำลองเครื่องอื่นแก้ไปแล้ว
  remoteEdit: (id: string, change: (d: Draft) => Draft) => void;
  // หน่วงทุกคำตอบ (ms) เพื่อจำลองเครือข่ายช้า ตั้งกลับเป็น 0 เมื่อจบ
  setDelay: (ms: number) => void;
}

const DRAFT_KEYS = ["title", "shop", "date", "note", "receipt", "netSatang", "items", "members", "mode", "selectedIds", "charges"];

function previewFor(draft: Draft, confirmed: boolean): Preview {
  const calculatedSatang = draft.items.reduce((sum, it) => sum + it.quantity * (it.unitSatang ?? 0), 0);
  const issues: Preview["issues"] = [];
  const noMembers = draft.items.filter((it) => it.memberIds.length === 0);
  if (draft.mode === "equal" && draft.selectedIds.length === 0) {
    issues.push({ field: "selectedIds", message: "ยังไม่ได้เลือกใครกิน", blocking: true });
  }
  if (draft.mode === "item") {
    for (const item of noMembers) {
      issues.push({ field: `items.${item.id}.memberIds`, message: `รายการ "${item.name || "ไม่มีชื่อ"}" ยังไม่มีคนรับ`, blocking: true });
    }
  }
  const splitReady = draft.mode === "equal" ? draft.selectedIds.length > 0 : noMembers.length === 0 && draft.items.length > 0;
  const canConfirmItems = draft.items.length > 0
    && draft.items.every((it) => it.name.trim() !== "")
    && (draft.netSatang === null || draft.netSatang === calculatedSatang);
  const payers = draft.mode === "equal" ? draft.selectedIds : [];
  const shares: Preview["shares"] = draft.members.map((m) => {
    const eaten = draft.mode === "equal"
      ? (payers.includes(m.id) ? Math.floor(calculatedSatang / payers.length) : 0)
      : draft.items.reduce((sum, it) => (it.memberIds.includes(m.id)
        ? sum + Math.floor((it.quantity * (it.unitSatang ?? 0)) / it.memberIds.length) : sum), 0);
    return { memberId: m.id, amountSatang: eaten, lines: [{ label: "ค่าอาหาร (จำลอง)", amountSatang: eaten }] };
  });
  // เศษทั้งหมดให้เจ้าของ เพื่อให้รวมตรงเสมอในข้อมูลสมมติ
  const others = shares.filter((s) => s.memberId !== "owner").reduce((sum, s) => sum + s.amountSatang, 0);
  const owner = shares.find((s) => s.memberId === "owner");
  if (owner && draft.mode === "item") owner.amountSatang = calculatedSatang - others;
  const targetSatang = draft.netSatang === null ? calculatedSatang : draft.netSatang;
  return {
    calculatedSatang,
    targetSatang,
    ownerSurplusSatang: 0,
    differenceSatang: draft.netSatang === null ? null : calculatedSatang - draft.netSatang,
    canConfirmItems,
    canSplit: splitReady && canConfirmItems && confirmed,
    issues,
    shares,
  };
}

// แปลงรหัสตามกติกาหลังบ้าน: owner คงเดิม, tmp_ ได้รหัสถาวรใหม่, รหัสเดิมที่รู้จักคงไว้, อื่นๆ ผิด
// คืน null เมื่อรหัสไม่รู้จัก (หลังบ้านตอบ 422 unknown_id)
function adoptIds(raw: Draft, prev: Draft | null, nextId: (prefix: string) => string): Draft | null {
  const prevMembers = new Set((prev?.members ?? []).map((m) => m.id));
  const prevItems = new Set((prev?.items ?? []).map((i) => i.id));
  const memberMap = new Map<string, string>();
  const members = [];
  for (const m of raw.members) {
    let id: string;
    if (m.id === "owner") id = "owner";
    else if (m.id.startsWith("tmp_")) id = nextId("m_");
    else if (prevMembers.has(m.id)) id = m.id;
    else return null;
    memberMap.set(m.id, id);
    members.push({ ...m, id });
  }
  const items = [];
  for (const it of raw.items) {
    let id: string;
    if (it.id.startsWith("tmp_")) id = nextId("i_");
    else if (prevItems.has(it.id)) id = it.id;
    else return null;
    items.push({ ...it, id, memberIds: it.memberIds.map((r) => memberMap.get(r) ?? r) });
  }
  const selectedIds = raw.selectedIds.map((r) => memberMap.get(r) ?? r);
  return { ...raw, members, items, selectedIds };
}

// ส่วนที่ทำให้ต้องยืนยันรายการใหม่ (ยอด รายการ การเลือกคนกิน)
function moneyShape(draft: Draft): string {
  return JSON.stringify({
    items: draft.items,
    netSatang: draft.netSatang,
    charges: draft.charges,
    mode: draft.mode,
    selectedIds: draft.selectedIds,
  });
}

function bearer(init?: RequestInit): string | null {
  const headers = new Headers(init?.headers);
  const value = headers.get("Authorization");
  const m = value ? /^Bearer ([0-9a-fA-F]{64})$/.exec(value) : null;
  return m ? m[1].toLowerCase() : null;
}

function billResponse(id: string, stored: StoredBill) {
  return {
    id,
    status: "Draft",
    version: stored.version,
    itemsConfirmed: stored.itemsConfirmed,
    draft: stored.draft,
    preview: previewFor(stored.draft, stored.itemsConfirmed),
  };
}

export function installFakeServer(): FakeServer {
  const bills = new Map<string, StoredBill>();
  const calls: FakeCall[] = [];
  let conflictNext = false;
  let counter = 0;
  let delayMs = 0;

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  const idError = () =>
    json(422, {
      error: "validation_failed",
      message: "ข้อมูลยังไม่ถูกต้อง",
      issues: [{ field: "members[1].id", code: "unknown_id", message: "ไม่รู้จักรหัสนี้" }],
    });
  let nextIdCounter = 0;
  const nextId = (prefix: string) => `${prefix}${++nextIdCounter}`;

  function checkDraftKeys(draft: unknown): Response | null {
    if (!draft || typeof draft !== "object") {
      return json(400, { error: "bad_body", message: "ต้องส่งข้อมูลเป็นอ็อบเจกต์ JSON" });
    }
    const unknown = Object.keys(draft).filter((k) => !DRAFT_KEYS.includes(k));
    if (unknown.length === 0) return null;
    return json(422, {
      error: "validation_failed",
      message: "ข้อมูลยังไม่ถูกต้อง",
      issues: unknown.map((k) => ({ field: k, code: "unknown_field", message: `ไม่รู้จักช่อง ${k}` })),
    });
  }

  function route(method: string, path: string, auth: string | null, body: unknown): Response {
    if (path === "/bills" && method === "POST") {
      if (!auth) return json(401, { error: "unauthorized", message: "ต้องมีรหัสเจ้าของบิลในหัวข้อ Authorization" });
      const draft = (body as { draft?: unknown } | undefined)?.draft;
      const bad = checkDraftKeys(draft);
      if (bad) return bad;
      const existing = [...bills.values()].find((b) => b.key === auth);
      if (existing) return json(200, billResponse(existing.id, existing));
      const adopted = adoptIds(draft as Draft, null, nextId);
      if (!adopted) return idError();
      counter += 1;
      const stored: StoredBill = { id: `bill${counter}`, key: auth, version: 1, draft: adopted, itemsConfirmed: false };
      bills.set(stored.id, stored);
      return json(201, billResponse(stored.id, stored));
    }

    const match = /^\/bills\/([^/]+)(\/preview|\/confirm-items)?$/.exec(path);
    if (!match) return json(404, { error: "not_found", message: "ไม่พบเส้นทางนี้" });
    const [, id, suffix] = match;
    const stored = bills.get(id);
    if (!stored || !auth) return json(404, { error: "not_found", message: "ไม่พบบิลนี้" });
    if (stored.key !== auth) return json(403, { error: "forbidden", message: "รหัสนี้ไม่ใช่เจ้าของบิลนี้" });

    if (suffix === "/preview" && method === "POST") {
      const draft = (body as { draft?: unknown } | undefined)?.draft;
      const bad = checkDraftKeys(draft);
      if (bad) return bad;
      const adopted = adoptIds(draft as Draft, stored.draft, nextId);
      if (!adopted) return idError();
      const same = moneyShape(adopted) === moneyShape(stored.draft);
      return json(200, previewFor(adopted, stored.itemsConfirmed && same));
    }

    if (suffix === "/confirm-items" && method === "POST") {
      const version = (body as { version?: unknown } | undefined)?.version;
      if (version !== stored.version) {
        return json(409, {
          error: "version_conflict",
          message: "บิลนี้ถูกแก้จากที่อื่นแล้ว กรุณาโหลดใหม่ก่อนบันทึก",
          currentVersion: stored.version,
        });
      }
      if (!previewFor(stored.draft, false).canConfirmItems) {
        return json(422, { error: "items_not_confirmable", message: "ยังยืนยันรายการไม่ได้ ต้องแก้ข้อผิดพลาดก่อน", issues: [] });
      }
      stored.itemsConfirmed = true;
      return json(200, billResponse(id, stored));
    }

    if (!suffix && method === "GET") return json(200, billResponse(id, stored));

    if (!suffix && method === "PUT") {
      if (conflictNext) {
        conflictNext = false;
        return json(409, {
          error: "version_conflict",
          message: "บิลนี้ถูกแก้จากที่อื่นแล้ว กรุณาโหลดใหม่ก่อนบันทึก",
          currentVersion: stored.version + 1,
        });
      }
      const b = body as { version?: unknown; draft?: unknown } | undefined;
      if (typeof b?.version !== "number") return json(422, { error: "validation_failed", message: "ต้องระบุ version ของบิล" });
      if (b.version !== stored.version) {
        return json(409, {
          error: "version_conflict",
          message: "บิลนี้ถูกแก้จากที่อื่นแล้ว กรุณาโหลดใหม่ก่อนบันทึก",
          currentVersion: stored.version,
        });
      }
      const bad = checkDraftKeys(b.draft);
      if (bad) return bad;
      const next = adoptIds(b.draft as Draft, stored.draft, nextId);
      if (!next) return idError();
      if (moneyShape(next) !== moneyShape(stored.draft)) stored.itemsConfirmed = false;
      stored.version += 1;
      stored.draft = next;
      return json(200, billResponse(id, stored));
    }
    return json(405, { error: "method_not_allowed", message: "ไม่รองรับ" });
  }

  const fake = vi.fn(async (input: string, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = input.replace(/^\/api/, "");
    const auth = bearer(init);
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const call: FakeCall = { method, path, auth, status: 0, body };
    calls.push(call);
    const response = route(method, path, auth, body);
    call.status = response.status;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    return response;
  });

  vi.stubGlobal("fetch", fake);

  return {
    calls,
    bills,
    forceConflictOnNextSave() {
      conflictNext = true;
    },
    remoteEdit(id, change) {
      const stored = bills.get(id);
      if (!stored) throw new Error("ไม่พบบิลในเทสต์");
      stored.draft = change(stored.draft);
      stored.version += 1;
    },
    setDelay(ms) {
      delayMs = ms;
    },
  };
}
