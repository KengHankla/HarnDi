import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../src/App";
import { installFakeServer, type FakeServer } from "./fakeServer";

// ทดสอบการไหลของหน้าจอ: ใช้เซิร์ฟเวอร์จำลอง (test double) ที่ทำตามสัญญาในแผน ไม่ใช่หลังบ้านจริง
const KEY_IN_LINK = /^[0-9a-f]{64}$/;
const WAIT = { timeout: 4000 };

let server: FakeServer;

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
  server = installFakeServer();
});

afterEach(() => {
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

describe("สร้างบิลและลิงก์เจ้าของ (US-01, US-18)", () => {
  it("กดสร้างรัวๆ สร้างบิลได้ครั้งเดียว และล้างกุญแจออกจากแถบที่อยู่", async () => {
    render(<App />);
    const button = screen.getByRole("button", { name: "สร้างบิลใหม่" });
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText("ฉบับร่าง · เจ้าของจัดการบิลนี้", undefined, WAIT);

    const creates = server.calls.filter((c) => c.method === "POST" && c.path === "/bills");
    expect(creates).toHaveLength(1);
    expect(server.bills.size).toBe(1);

    // URL ต้องไม่มีกุญแจ: เหลือแค่ #/owner/{id}
    expect(window.location.hash).toMatch(/^#\/owner\/[A-Za-z0-9_-]+$/);
    expect(window.location.hash).not.toMatch(KEY_IN_LINK);
  });

  it("ส่งกุญแจผ่าน Authorization เท่านั้น ไม่อยู่ใน path หรือ query", async () => {
    await openNewBill();
    const key = [...server.bills.values()][0].key;
    expect(KEY_IN_LINK.test(key)).toBe(true);
    for (const call of server.calls) {
      expect(call.path).not.toContain(key);
      expect(call.auth === null || call.auth === key).toBe(true);
    }
  });

  it("เปิดร่างล่าสุดบนเครื่องนี้ได้หลังกลับหน้าแรก (ร่างใหม่)", async () => {
    const user = await openNewBill();
    const id = [...server.bills.keys()][0];
    // กลับหน้าแรกแล้วควรเห็นลิงก์เปิดร่างล่าสุด
    await user.click(screen.getByRole("button", { name: "กลับหน้าแรก" }));
    const reopen = await screen.findByRole("link", { name: "เปิดร่างล่าสุดบนเครื่องนี้" });
    expect(reopen.getAttribute("href")).toContain(`#/owner/${id}/`);
  });

  it("เปิดลิงก์เจ้าของที่ไม่มีกุญแจและไม่เคยจำบนเครื่องนี้ แสดงข้อความแทนการเดา", () => {
    window.location.hash = "#/owner/bill999";
    render(<App />);
    expect(screen.getByText("ไม่พบกุญแจของบิลนี้บนเครื่องนี้")).toBeTruthy();
  });
});

describe("รายการ การยืนยัน และการคิดยอด (US-03, US-22)", () => {
  it("ปุ่มยืนยันรายการยังกดไม่ได้จนกว่าหลังบ้านจะบอกว่ายืนยันได้", async () => {
    const user = await openNewBill();
    await user.click(screen.getByRole("button", { name: "+ เพิ่มรายการ" }));
    const confirm = screen.getByRole("button", { name: "ยืนยันรายการ" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    await user.type(screen.getByLabelText("ชื่อรายการ"), "ข้าวผัด");
    const price = screen.getByLabelText("ราคาต่อหน่วย");
    await user.type(price, "120");

    await waitForEnabled(() => screen.getByRole("button", { name: "ยืนยันรายการ" }));
    await user.click(screen.getByRole("button", { name: "ยืนยันรายการ" }));
    await screen.findByRole("button", { name: "ยืนยันรายการแล้ว" }, WAIT);
    // ยืนยันผ่านเส้นทาง confirm-items สำเร็จ และไม่มีคำขอใดถูกปฏิเสธ 422 จากช่อง itemsConfirmed
    expect(server.calls.some((c) => c.path.endsWith("/confirm-items") && c.status === 200)).toBe(true);
    expect(server.calls.some((c) => c.status === 422)).toBe(false);
  });

  it("แก้ราคาหลังยืนยันแล้ว ต้องยืนยันใหม่ (ไม่ติ๊กค้าง)", async () => {
    const user = await openNewBill();
    await user.click(screen.getByRole("button", { name: "+ เพิ่มรายการ" }));
    await user.type(screen.getByLabelText("ชื่อรายการ"), "ต้มยำ");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย"), "200");
    await waitForEnabled(() => screen.getByRole("button", { name: "ยืนยันรายการ" }));
    await user.click(screen.getByRole("button", { name: "ยืนยันรายการ" }));
    await screen.findByRole("button", { name: "ยืนยันรายการแล้ว" }, WAIT);

    // แทนที่ราคาทั้งช่อง (เลือกทั้งหมดแล้วพิมพ์ใหม่) ไม่ต่อท้ายข้อความที่จัดรูปแล้ว
    const price = screen.getByLabelText("ราคาต่อหน่วย");
    await user.clear(price);
    await user.type(price, "250");
    await screen.findByRole("button", { name: "ยืนยันรายการ" }, WAIT);
    expect(screen.queryByRole("button", { name: "ยืนยันรายการแล้ว" })).toBeNull();
  });
});

describe("สมาชิกและการเลือกคนกิน (US-04, US-06)", () => {
  it("ชื่อเพื่อนซ้ำ (ไม่สนตัวพิมพ์) ถูกบล็อก", async () => {
    const user = await openNewBill();
    const input = screen.getByLabelText("ชื่อเพื่อนที่จะเพิ่ม");
    await user.type(input, "Ann");
    await user.click(screen.getByRole("button", { name: "เพิ่มเพื่อน" }));
    await user.type(screen.getByLabelText("ชื่อเพื่อนที่จะเพิ่ม"), "ann");
    await user.click(screen.getByRole("button", { name: "เพิ่มเพื่อน" }));
    expect(await screen.findByText("ชื่อนี้มีอยู่แล้ว ตั้งชื่ออื่นให้ต่างกัน")).toBeTruthy();
  });

  it("ไม่สามารถลบเจ้าของบิลได้", async () => {
    await openNewBill();
    expect(screen.queryByRole("button", { name: /^ลบ เจ้าของบิล$/ })).toBeNull();
  });

  it("โหมดตามรายการ: รายการที่ไม่มีคนรับต้องถูกเตือนและยอดยืนยันไม่ได้", async () => {
    const user = await openNewBill();
    await user.click(screen.getByRole("button", { name: "+ เพิ่มรายการ" }));
    await user.type(screen.getByLabelText("ชื่อรายการ"), "น้ำ");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย"), "30");
    await user.click(screen.getByLabelText(/ตามรายการ/));
    expect(await screen.findByText("ยังไม่มีคนรับรายการนี้ ต้องเลือกอย่างน้อย 1 คน", undefined, WAIT)).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "ยืนยันรายการ" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("การบันทึกเมื่อเวอร์ชันชนกัน (US-01 ข้อ save status)", () => {
  it("409: คงข้อความที่พิมพ์ไว้ แสดงแบนเนอร์ และให้กดโหลดฉบับล่าสุด", async () => {
    const user = await openNewBill();
    const id = [...server.bills.keys()][0];
    server.forceConflictOnNextSave();
    await user.type(screen.getByLabelText("ชื่อร้าน"), "ร้านทดสอบ");

    expect(await screen.findByText(/มีการแก้บิลนี้จากเครื่องอื่นไปแล้ว/, undefined, WAIT)).toBeTruthy();
    expect((screen.getByLabelText("ชื่อร้าน") as HTMLInputElement).value).toBe("ร้านทดสอบ");

    server.remoteEdit(id, (d) => ({ ...d, shop: "ร้านจากเครื่องอื่น" }));
    await user.click(screen.getByRole("button", { name: "โหลดฉบับล่าสุด" }));
    await waitForValue(() => screen.getByLabelText("ชื่อร้าน") as HTMLInputElement, "ร้านจากเครื่องอื่น");
  });
});

// รอจนปุ่มไม่ถูกปิดใช้งาน (การ preview วิ่งแบบ debounce)
async function waitForEnabled(get: () => HTMLElement): Promise<void> {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (!(get() as HTMLButtonElement).disabled) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("ปุ่มยังไม่เปิดใช้งาน");
}

async function waitForValue(get: () => HTMLInputElement, value: string): Promise<void> {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (get().value === value) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`ค่าไม่ตรง: ${get().value}`);
}

