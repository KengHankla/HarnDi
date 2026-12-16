import { describe, expect, it } from "vitest";
import {
  OWNER_ID,
  emptyDraft,
  memberNameError,
  removeMember,
  sectionForField,
  todayIso,
  type Draft,
} from "../src/lib/draft";
import { isOwnerKey, newOwnerKey, parseRoute } from "../src/lib/owner";
import { checkReceiptFile } from "../src/lib/receipt";

describe("ฉบับร่างใหม่", () => {
  it("เจ้าของคนเดียว และทุกช่องภาษีหรือค่าบริการไม่ติ๊ก (US-22 AC1)", () => {
    const draft = emptyDraft("2026-12-16");
    expect(draft.members).toEqual([{ id: OWNER_ID, name: "เจ้าของบิล" }]);
    expect(draft.selectedIds).toEqual([OWNER_ID]);
    expect(draft.charges.service.enabled).toBe(false);
    expect(draft.charges.vat.enabled).toBe(false);
    expect(draft.charges.discount.enabled).toBe(false);
    expect(draft.charges.tip.enabled).toBe(false);
    expect(draft.itemsConfirmed).toBe(false);
  });

  it("วันที่ใช้รูป YYYY-MM-DD ตามเครื่อง", () => {
    expect(todayIso(new Date(2026, 11, 16, 23, 30))).toBe("2026-12-16");
  });
});

describe("ชื่อสมาชิก (US-04)", () => {
  const members = [
    { id: OWNER_ID, name: "เจ้าของบิล" },
    { id: "m1", name: "เอ" },
  ];

  it("ห้ามว่างและห้ามชื่อซ้ำ แม้ต่างช่องว่างรอบชื่อหรือตัวพิมพ์", () => {
    expect(memberNameError("   ", members)).toBe("ใส่ชื่อก่อน");
    expect(memberNameError(" เอ ", members)).not.toBeNull();
    expect(memberNameError("เจ้าของบิล", members)).not.toBeNull();
    expect(memberNameError("บี", members)).toBeNull();
  });

  it("ตั้งชื่อเดิมให้ตัวเองได้ (ไม่นับตัวเองเป็นชื่อซ้ำ)", () => {
    expect(memberNameError("เอ", members, "m1")).toBeNull();
  });

  it("ลบเพื่อนแล้วไม่เหลือรหัสค้างในการเลือกหรือรายการ และลบเจ้าของไม่ได้", () => {
    const draft: Draft = {
      ...emptyDraft("2026-12-16"),
      members,
      selectedIds: [OWNER_ID, "m1"],
      mode: "item",
      items: [
        {
          id: "i1",
          name: "ข้าวผัด",
          quantity: 1,
          unitSatang: 12000,
          discount: { enabled: false, unit: "satang", value: 0 },
          memberIds: [OWNER_ID, "m1"],
        },
      ],
    };
    const after = removeMember(draft, "m1");
    expect(after.members.map((m) => m.id)).toEqual([OWNER_ID]);
    expect(after.selectedIds).toEqual([OWNER_ID]);
    expect(after.items[0].memberIds).toEqual([OWNER_ID]);
    expect(removeMember(draft, OWNER_ID)).toBe(draft);
  });
});

describe("แปลงชื่อช่องของหลังบ้านเป็นหัวข้อ", () => {
  it("จับคู่ช่องกับหัวข้อที่ถูกต้อง", () => {
    expect(sectionForField("items[0].name")).toBe("sec-items");
    expect(sectionForField("netSatang")).toBe("sec-items");
    expect(sectionForField("members")).toBe("sec-members");
    expect(sectionForField("selectedIds")).toBe("sec-split");
    expect(sectionForField("charges.vat")).toBe("sec-charges");
    expect(sectionForField("something")).toBe("sec-summary");
  });
});

describe("ลิงก์เจ้าของ (US-18)", () => {
  it("กุญแจเป็น hex 64 ตัว และไม่ซ้ำกัน", () => {
    const a = newOwnerKey();
    const b = newOwnerKey();
    expect(isOwnerKey(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("อ่านเส้นทางได้ทั้งแบบมีและไม่มีกุญแจ และปฏิเสธรูปแบบผิด", () => {
    const key = "a".repeat(64);
    expect(parseRoute("")).toEqual({ kind: "home" });
    expect(parseRoute("#/")).toEqual({ kind: "home" });
    expect(parseRoute(`#/owner/bill1/${key}`)).toEqual({ kind: "owner", id: "bill1", key });
    expect(parseRoute("#/owner/bill1")).toEqual({ kind: "owner", id: "bill1", key: null });
    expect(parseRoute("#/owner/bill1/short")).toEqual({ kind: "invalid" });
    expect(parseRoute("#/owner/../../x")).toEqual({ kind: "invalid" });
    expect(parseRoute("#/other/bill1")).toEqual({ kind: "invalid" });
  });
});

describe("รูปใบเสร็จ (US-01 AC3, ข้อ 3 แผน)", () => {
  const pngBytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const jpegBytes = [0xff, 0xd8, 0xff, 0xe0];

  it("รับ PNG และ JPEG ที่ลายเซ็นตรง", async () => {
    const png = new File([new Uint8Array(pngBytes)], "r.png", { type: "image/png" });
    const jpg = new File([new Uint8Array(jpegBytes)], "r.jpg", { type: "image/jpeg" });
    const a = await checkReceiptFile(png);
    const b = await checkReceiptFile(jpg);
    expect(a.ok && a.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(b.ok && b.dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
  });

  it("ปฏิเสธไฟล์ชนิดอื่นและไฟล์ที่ชนิดไม่ตรงลายเซ็น", async () => {
    const gif = new File([new Uint8Array([0x47, 0x49, 0x46])], "r.gif", { type: "image/gif" });
    const fake = new File([new Uint8Array([1, 2, 3, 4])], "r.png", { type: "image/png" });
    const gifResult = await checkReceiptFile(gif);
    const fakeResult = await checkReceiptFile(fake);
    expect(gifResult.ok).toBe(false);
    expect(fakeResult.ok).toBe(false);
    if (!fakeResult.ok) expect(fakeResult.error).toContain("ไม่ใช่รูป");
  });

  it("ปฏิเสธรูปที่ใหญ่กว่า 5 MiB ก่อนอ่านไฟล์", async () => {
    const big = new File([new Uint8Array(0)], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 5 * 1024 * 1024 + 1 });
    const result = await checkReceiptFile(big);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("5 MB");
  });
});
