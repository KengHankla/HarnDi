import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, billApi, toWire } from "../src/lib/api";
import { emptyDraft } from "../src/lib/draft";

// ตรวจการแปลงรหัสตอบกลับเป็นชนิดข้อผิดพลาด (ตามแผน ข้อ 2–5) และการส่งกุญแจ
const KEY = "a".repeat(64);

function replyWith(status: number, body: unknown = { message: "ข้อความจากหลังบ้าน" }) {
  const fake = vi.fn(async () => new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  }));
  vi.stubGlobal("fetch", fake);
  return fake;
}

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error("ควรเกิดข้อผิดพลาดแต่ไม่เกิด");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("การแปลงรหัสตอบกลับ", () => {
  it.each([
    [401, "auth"],
    [403, "auth"],
    [400, "invalid"],
    [422, "invalid"],
    [409, "conflict"],
    [413, "too_large"],
    [429, "rate_limited"],
    [500, "server"],
    [503, "server"],
  ] as const)("สถานะ %i ต้องเป็นชนิด %s", async (status, kind) => {
    replyWith(status);
    const err = await errorOf(billApi.get("bill1", KEY));
    expect(err.kind).toBe(kind);
    expect(err.status).toBe(status);
    expect(err.message).toBe("ข้อความจากหลังบ้าน");
  });

  it("ถ้าหลังบ้านไม่ส่งข้อความ ใช้ข้อความไทยมาตรฐานของชนิดนั้น", async () => {
    replyWith(429, {});
    const err = await errorOf(billApi.get("bill1", KEY));
    expect(err.message).toBe("ส่งคำขอถี่เกินไป รอสักครู่แล้วลองใหม่");
  });

  it("ส่ง issues จาก 422 ที่มี field และ message ครบเท่านั้น", async () => {
    replyWith(422, {
      message: "ข้อมูลไม่ผ่าน",
      issues: [
        { field: "items.0.name", message: "ใส่ชื่อรายการ" },
        { field: 5, message: "ไม่ถูกต้อง" },
      ],
    });
    const err = await errorOf(billApi.preview("bill1", KEY, emptyDraft("2026-12-16")));
    expect(err.issues).toEqual([{ field: "items.0.name", message: "ใส่ชื่อรายการ" }]);
  });

  it("404 ตอนสร้างบิลแยกจาก 404 ตอนเปิดบิล (ตามแผน ข้อ 4)", async () => {
    replyWith(404, {});
    const createErr = await errorOf(billApi.create(KEY, emptyDraft("2026-12-16")));
    expect(createErr.status).toBe(404);
    expect(createErr.kind).toBe("network");
    expect(createErr.message).toContain("เชื่อมบริการสร้างบิลไม่ได้");

    replyWith(404, {});
    const openErr = await errorOf(billApi.get("bill_missing", KEY));
    expect(openErr.status).toBe(404);
    expect(openErr.kind).toBe("auth");
    expect(openErr.message).toBe("ไม่พบบิลนี้");
  });

  it("เครือข่ายล้มเหลว (fetch โยน) เป็นชนิด network", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("failed to fetch");
    }));
    const err = await errorOf(billApi.get("bill1", KEY));
    expect(err.kind).toBe("network");
    expect(err.status).toBe(0);
  });
});

describe("การส่งกุญแจ", () => {
  it("ใส่กุญแจใน Authorization แบบ Bearer ไม่อยู่ใน URL และไม่มี query", async () => {
    const fake = replyWith(200, { id: "bill1", status: "Draft", version: 1, draft: emptyDraft("2026-12-16"), preview: null });
    await billApi.get("bill1", KEY);
    const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/bills/bill1");
    expect(url).not.toContain(KEY);
    expect(url).not.toContain("?");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe(`Bearer ${KEY}`);
    expect(init.credentials).toBe("omit");
    expect(init.cache).toBe("no-store");
  });

  it("สร้างบิลส่ง body เป็น { draft } ตามสัญญา", async () => {
    const fake = replyWith(201, { id: "bill1", status: "Draft", version: 1, draft: emptyDraft("2026-12-16"), preview: null });
    const draft = emptyDraft("2026-12-16");
    await billApi.create(KEY, draft);
    const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/bills");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ draft: toWire(draft) });
    expect(JSON.parse(String(init.body)).draft).not.toHaveProperty("itemsConfirmed");
  });

  it("ยืนยันรายการส่ง { version } ไปที่ confirm-items", async () => {
    const fake = replyWith(200, { id: "bill1", status: "Draft", version: 3, itemsConfirmed: true, draft: emptyDraft("2026-12-16"), preview: null });
    const res = await billApi.confirmItems("bill1", KEY, 2);
    const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/bills/bill1/confirm-items");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ version: 2 });
    expect(res.itemsConfirmed).toBe(true);
  });

  it("บันทึกส่ง { version, draft } และ preview ส่ง { draft } ไปที่เส้นทางที่ถูกต้อง", async () => {
    const fake = replyWith(200, { id: "bill1", status: "Draft", version: 2, draft: emptyDraft("2026-12-16"), preview: null });
    const draft = emptyDraft("2026-12-16");
    await billApi.save("bill1", KEY, 1, draft);
    const [saveUrl, saveInit] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(saveUrl).toBe("/api/bills/bill1");
    expect(saveInit.method).toBe("PUT");
    expect(JSON.parse(String(saveInit.body))).toEqual({ version: 1, draft: toWire(draft) });

    const previewFake = replyWith(200, { calculatedSatang: 0, differenceSatang: 0, canConfirmItems: false, canSplit: false, issues: [], shares: [] });
    await billApi.preview("bill1", KEY, draft);
    const [previewUrl, previewInit] = previewFake.mock.calls[0] as unknown as [string, RequestInit];
    expect(previewUrl).toBe("/api/bills/bill1/preview");
    expect(previewInit.method).toBe("POST");
    expect(JSON.parse(String(previewInit.body))).toEqual({ draft: toWire(draft) });
    expect(JSON.parse(String(previewInit.body)).draft).not.toHaveProperty("itemsConfirmed");
  });
});
