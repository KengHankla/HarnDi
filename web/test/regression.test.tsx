import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../src/App";
import { adoptSavedIds, emptyDraft, type Draft } from "../src/lib/draft";
import { installFakeServer, type FakeServer } from "./fakeServer";

// เทสต์ถดถอยของรอบแก้ข้อ 2 และ 6 (ข้อมูลสมมติ, เซิร์ฟเวอร์จำลอง)
// ผลพวกนี้มาจากตัวจำลอง ไม่ใช่หลังบ้านจริง: ผลจากหลังบ้านจริงอยู่ในรายงานแยก
const WAIT = { timeout: 4000 };
const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);

let server: FakeServer;

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
  server = installFakeServer();
});

afterEach(() => {
  server.setDelay(0);
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

async function openNewBill() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("button", { name: "สร้างบิลใหม่" }));
  await screen.findByText("ฉบับร่าง · เจ้าของจัดการบิลนี้", undefined, WAIT);
  return user;
}

const stored = () => [...server.bills.values()][0];

async function waitUntil(check: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`รอไม่สำเร็จ: ${label}`);
}

describe("รหัสสมาชิกและรายการใหม่ (ข้อ 2)", () => {
  it("เพิ่มรายการแล้วบันทึกได้ ไม่มี 422 และได้รหัสถาวร i_ ไม่ใช่รหัสชั่วคราว", async () => {
    const user = await openNewBill();
    await user.click(screen.getByRole("button", { name: "+ เพิ่มรายการ" }));
    await user.type(screen.getByLabelText("ชื่อรายการ"), "ข้าวผัด");
    await waitUntil(() => stored().draft.items.length === 1 && stored().draft.items[0].name === "ข้าวผัด", "บันทึกชื่อรายการ");

    expect(server.calls.some((c) => c.status === 422)).toBe(false);
    expect(stored().draft.items[0].id).toMatch(/^i_/);
    // ยังไม่กรอกราคา ต้องส่งเป็น null ไม่ใช่ 0
    expect(stored().draft.items[0].unitSatang).toBeNull();
  });

  it("ช่องที่กำลังพิมพ์ไม่หลุดโฟกัสเมื่อรหัสชั่วคราวถูกแทนที่ตอนบันทึก", async () => {
    const user = await openNewBill();
    await user.click(screen.getByRole("button", { name: "+ เพิ่มรายการ" }));
    const name = screen.getByLabelText("ชื่อรายการ");
    await user.type(name, "ต้มยำ");
    await waitUntil(() => stored().draft.items[0]?.id.startsWith("i_") === true, "รหัสถาวรของรายการ");
    expect(document.activeElement).toBe(screen.getByLabelText("ชื่อรายการ"));
  });

  it("เพิ่มเพื่อนแล้วแก้ชื่อระหว่างบันทึก: ได้รหัสถาวรครั้งเดียว ไม่สร้างซ้ำ และยังเลือกคนนั้นกินอยู่", async () => {
    const user = await openNewBill();
    server.setDelay(300);
    await user.type(screen.getByLabelText("ชื่อเพื่อนที่จะเพิ่ม"), "เอ");
    await user.click(screen.getByRole("button", { name: "เพิ่มเพื่อน" }));
    // รอให้รอบบันทึกแรกเริ่มส่ง (หลัง 500 ms) แล้วแก้ชื่อระหว่างที่คำตอบยังไม่กลับ
    await waitUntil(() => server.calls.some((c) => c.method === "PUT"), "การบันทึกรอบแรกเริ่ม");
    const nameInput = screen.getByLabelText("ชื่อเพื่อน");
    await user.clear(nameInput);
    await user.type(nameInput, "เอก");

    await waitUntil(
      () => stored().draft.members.length === 2 && stored().draft.members[1].name === "เอก",
      "ชื่อใหม่ถูกบันทึก",
    );
    const friend = stored().draft.members[1];
    expect(friend.id).toMatch(/^m_/);
    expect(stored().draft.members.filter((m) => m.name.startsWith("เอ"))).toHaveLength(1);
    expect(stored().draft.selectedIds).toContain(friend.id);
    expect(server.calls.some((c) => c.status === 422)).toBe(false);
  });
});

describe("กลับหน้าแรกขณะยังไม่บันทึก และการยืนยันซ้ำ (ข้อ 6)", () => {
  it("พิมพ์ต่อระหว่างคำตอบที่หน่วงอยู่ แล้วกดกลับหน้าแรก: ต้องรอให้บันทึกเสร็จก่อนกลับ และข้อมูลครบ", async () => {
    const user = await openNewBill();
    server.setDelay(400);
    await user.type(screen.getByLabelText("ชื่อร้าน"), "ร้าน");
    // รอให้บันทึกรอบแรกเริ่ม (500 ms) แล้วพิมพ์ต่อระหว่างที่รอคำตอบ
    await waitUntil(() => server.calls.some((c) => c.method === "PUT"), "การบันทึกรอบแรกเริ่ม");
    await user.type(screen.getByLabelText("ชื่อร้าน"), "ทดสอบ");
    await user.click(screen.getByRole("button", { name: "กลับหน้าแรก" }));

    // ยังไม่กลับ: ต้องรอให้บันทึกเสร็จก่อน
    expect(window.location.hash).toMatch(/^#\/owner\//);
    expect(await screen.findByText("กำลังบันทึกก่อนกลับหน้าแรก…", undefined, WAIT)).toBeTruthy();

    await waitUntil(() => window.location.hash === "#/", "กลับหน้าแรกหลังบันทึกเสร็จ");
    expect(stored().draft.shop).toBe("ร้านทดสอบ");
    expect(server.calls.some((c) => c.status === 422)).toBe(false);
  });

  it("ยืนยันรายการรัวๆ ส่งคำขอยืนยันครั้งเดียว", async () => {
    const user = await openNewBill();
    await user.click(screen.getByRole("button", { name: "+ เพิ่มรายการ" }));
    await user.type(screen.getByLabelText("ชื่อรายการ"), "ไก่ทอด");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย"), "150");
    await waitFor(() => !(screen.getByRole("button", { name: "ยืนยันรายการ" }) as HTMLButtonElement).disabled);

    const confirm = screen.getByRole("button", { name: "ยืนยันรายการ" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByRole("button", { name: "ยืนยันรายการแล้ว" }, WAIT);
    expect(server.calls.filter((c) => c.path.endsWith("/confirm-items"))).toHaveLength(1);
    expect(server.calls.some((c) => c.status === 409)).toBe(false);
  });
});

describe("ลิงก์เจ้าของที่ไม่ถูกต้องต้องไม่เขียนทับกุญแจล่าสุด (ข้อ 6, App.tsx)", () => {
  it("ลิงก์ที่หาบิลไม่เจอ ไม่เปลี่ยนกุญแจล่าสุดที่ใช้ได้", async () => {
    localStorage.setItem("harndi.latestBill", JSON.stringify({ id: "billA", key: KEY_A }));
    window.location.hash = `#/owner/billMissing/${KEY_B}`;
    render(<App />);
    await screen.findByText("ไม่พบบิลนี้", undefined, WAIT);
    expect(JSON.parse(localStorage.getItem("harndi.latestBill") ?? "{}")).toEqual({ id: "billA", key: KEY_A });
  });

  it("ลิงก์รูปแบบผิด ไม่เปลี่ยนกุญแจล่าสุดที่ใช้ได้", () => {
    localStorage.setItem("harndi.latestBill", JSON.stringify({ id: "billA", key: KEY_A }));
    window.location.hash = "#/owner/billA/ไม่ใช่กุญแจ";
    render(<App />);
    expect(screen.getByText("ลิงก์ไม่ถูกต้อง")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("harndi.latestBill") ?? "{}")).toEqual({ id: "billA", key: KEY_A });
  });
});

describe("ยอดเก่าไม่ค้างหน้าจอหลังแก้เงิน (ข้อ 2)", () => {
  it("แก้ราคาแล้วระหว่างรอคำนวณใหม่ แสดงว่ากำลังคำนวณ ไม่แสดงยอดเดิม", async () => {
    const user = await openNewBill();
    await user.click(screen.getByRole("button", { name: "+ เพิ่มรายการ" }));
    await user.type(screen.getByLabelText("ชื่อรายการ"), "ข้าว");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย"), "100");
    await waitFor(() => document.body.textContent?.includes("ยอดคำนวณได้") === true);

    server.setDelay(1000);
    await user.type(screen.getByLabelText("ราคาต่อหน่วย"), "0");

    expect(screen.getByText("กำลังคำนวณยอด…")).toBeTruthy();
    expect(document.body.textContent).not.toContain("ยอดคำนวณได้");
    server.setDelay(0);
    await waitFor(() => document.body.textContent?.includes("ยอดคำนวณได้") === true);
  });
});

describe("adoptSavedIds: รหัสถาวรที่หลังบ้านคืนมา", () => {
  function draftWith(memberIds: string[], itemId: string): Draft {
    const base = emptyDraft("2026-01-01");
    return {
      ...base,
      members: [{ id: "owner", name: "เจ้าของบิล" }, ...memberIds.map((id, i) => ({ id, name: `คน${i + 1}` }))],
      items: [{ id: itemId, name: "น้ำ", quantity: 1, unitSatang: 3000, discount: base.charges.discount, memberIds: [memberIds[0]] }],
      selectedIds: ["owner", ...memberIds],
    };
  }

  it("เปลี่ยน tmp_ เป็นรหัสถาวรทั้งสมาชิก รายการ การเลือก และความสัมพันธ์", () => {
    const sent = draftWith(["tmp_m1"], "tmp_i1");
    const saved = draftWith(["m_9"], "i_9");
    const current = draftWith(["tmp_m1"], "tmp_i1");
    const out = adoptSavedIds(current, sent, saved);
    expect(out.members.map((m) => m.id)).toEqual(["owner", "m_9"]);
    expect(out.selectedIds).toEqual(["owner", "m_9"]);
    expect(out.items[0].id).toBe("i_9");
    expect(out.items[0].memberIds).toEqual(["m_9"]);
  });

  it("ถ้าชื่อไม่ตรงตามลำดับ ไม่เปลี่ยนรหัสเลย เพื่อกันสมาชิกซ้ำ", () => {
    const sent = draftWith(["tmp_m1"], "tmp_i1");
    const saved = draftWith(["m_9"], "i_9");
    saved.members[1] = { id: "m_9", name: "ชื่ออื่น" };
    const out = adoptSavedIds(sent, sent, saved);
    expect(out.members[1].id).toBe("tmp_m1");
  });
});

async function waitFor(check: () => boolean): Promise<void> {
  await waitUntil(check, "เงื่อนไขพร้อม");
}
