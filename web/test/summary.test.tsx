import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SummarySection } from "../src/components/SummarySection";
import { emptyDraft, type Draft, type Preview } from "../src/lib/draft";

// ทดสอบหน้าจอสรุปยอด (ข้อ 5) จากรูปแบบ preview ของหลังบ้าน ด้วยข้อมูลสมมติ
// ตัวเลขในเทสต์เป็นค่าที่เลือกเองเพื่อทดสอบการแสดงผล ไม่ใช่ผลการคำนวณจริง
afterEach(() => cleanup());

function draftWithThree(): Draft {
  const base = emptyDraft("2026-01-01");
  return {
    ...base,
    members: [
      { id: "owner", name: "เจ้าของบิล" },
      { id: "m_1", name: "เอ" },
      { id: "m_2", name: "บี" },
    ],
    selectedIds: ["owner", "m_1", "m_2"],
  };
}

function share(memberId: string, amountSatang: number) {
  return { memberId, amountSatang, lines: [{ label: "ค่าอาหาร (จำลอง)", amountSatang }] };
}

function previewOf(partial: Partial<Preview>): Preview {
  return {
    calculatedSatang: 0,
    targetSatang: null,
    ownerSurplusSatang: 0,
    differenceSatang: null,
    canConfirmItems: true,
    canSplit: true,
    issues: [],
    shares: [],
    ...partial,
  };
}

describe("สรุปยอด (ข้อ 5)", () => {
  it("กรณีปัดตามใบ: ใช้ยอดที่ใช้หาร (441.00) ตรวจผลรวมตรง ไม่ฟ้องผิดจากยอดคำนวณ (441.38)", () => {
    // สมมติ: คำนวณได้ 44138 สตางค์ ปัดตามใบเป็น 44100 แล้วแบ่งสามคนคนละ 14700 (147 × 3)
    const preview = previewOf({
      calculatedSatang: 44138,
      targetSatang: 44100,
      differenceSatang: 38,
      shares: [share("owner", 14700), share("m_1", 14700), share("m_2", 14700)],
    });
    render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);

    expect(screen.getByText("ยอดที่ใช้หาร (ปัดตามใบเสร็จ)")).toBeTruthy();
    expect(screen.getByText("รวมทุกคนเท่ากับ 441.00 บาท ตรงทุกสตางค์")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ยอดรายคนแสดงเฉพาะเมื่อ canSplit เป็นจริง: ยังไม่ยืนยันรายการจะไม่เห็นยอดรายคน", () => {
    const preview = previewOf({
      calculatedSatang: 30000,
      canSplit: false,
      canConfirmItems: true,
      shares: [share("owner", 10000), share("m_1", 10000), share("m_2", 10000)],
    });
    const { container } = render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);
    expect(container.querySelector("[data-share-list]")).toBeNull();
    expect(screen.getByText(/ยังไม่แสดงยอดรายคน/)).toBeTruthy();
    expect(screen.queryByText("เอ")).toBeNull();
  });

  it("ข้อที่ห้ามผ่านกับคำเตือนแยกกัน: คำเตือนไม่เป็นข้อผิดพลาด และไม่มีปุ่มไปที่ช่อง", () => {
    const preview = previewOf({
      calculatedSatang: 30000,
      targetSatang: 30000,
      issues: [
        { field: "charges.tip", message: "ทิปสูงกว่าที่ปกติ ตรวจอีกครั้ง", blocking: false },
      ],
      shares: [share("owner", 10000), share("m_1", 10000), share("m_2", 10000)],
    });
    render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);
    expect(screen.getByRole("status", { name: "คำเตือน ยังผ่านได้" })).toBeTruthy();
    expect(screen.queryByText("ต้องแก้ก่อนจึงหารได้")).toBeNull();
    expect(screen.queryByRole("button", { name: "ไปที่ช่อง" })).toBeNull();
    expect(screen.getByText("รวมทุกคนเท่ากับ 300.00 บาท ตรงทุกสตางค์")).toBeTruthy();
  });

  it("ข้อที่ห้ามผ่านแสดงเป็นข้อผิดพลาดพร้อมปุ่มไปที่ช่อง และไม่แสดงว่าผ่าน", () => {
    const preview = previewOf({
      calculatedSatang: 30000,
      targetSatang: 30000,
      canSplit: false,
      issues: [{ field: "selectedIds", message: "ยังไม่ได้เลือกใครกิน", blocking: true }],
    });
    render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);
    expect(screen.getByRole("alert", { name: "ข้อที่ต้องแก้ก่อน" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ไปที่ช่อง" })).toBeTruthy();
    expect(screen.queryByText(/ตรงทุกสตางค์/)).toBeNull();
  });

  it("ยอดติดลบก่อนปัด (เจ้าของ) แสดงเหตุผล และไม่เรียกว่า 'ได้เกินจากการปัด'", () => {
    const preview = previewOf({
      calculatedSatang: 20000,
      targetSatang: 20000,
      issues: [{ field: "charges.discount", message: "ส่วนลดมากกว่าค่าอาหารบางรายการ", blocking: true }],
      shares: [share("owner", -1000), share("m_1", 10500), share("m_2", 10500)],
    });
    const { container } = render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);
    expect(screen.getByText(/ยอดติดลบก่อนปัดเศษ/)).toBeTruthy();
    expect(container.textContent).not.toContain("ได้เกิน");
    expect(container.textContent).not.toContain("จากการปัด");
  });

  it("เคส 03 (100 หารสามคน เจ้าของไม่กิน): เจ้าของได้เกิน 0.02 บาท ไม่เป็นข้อผิดพลาด แม้กางรายละเอียด", () => {
    // สมมติ: ยอด 300.00 เพื่อนสองคนปัดขึ้นคนละ 150.01 เจ้าของติดลบ 0.02 จึงได้เศษคืน
    const preview = previewOf({
      calculatedSatang: 30000,
      targetSatang: 30000,
      ownerSurplusSatang: 2,
      shares: [share("owner", -2), share("m_1", 15001), share("m_2", 15001)],
    });
    const { container } = render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);

    expect(screen.getByText("ได้เกิน 0.02 บาท")).toBeTruthy();
    expect(screen.getByText(/เจ้าของได้เกิน 0\.02 บาทจากการปัด/)).toBeTruthy();
    expect(container.querySelector("[data-negative]")).toBeNull();
    expect(container.querySelector("[data-error]")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("รวมทุกคนเท่ากับ 300.00 บาท ตรงทุกสตางค์")).toBeTruthy();
    expect(container.textContent).not.toContain("ติดลบ");
    expect(container.textContent).not.toContain("ต้องแก้");
  });

  it("เคส 36 (เจ้าของติดลบ 10 บาทจากส่วนลด): ห้ามผ่าน มีเหตุผลเดียวเรื่องติดลบ ไม่มีคำเตือนเรื่องปัด", () => {
    const preview = previewOf({
      calculatedSatang: 38000,
      targetSatang: 38000,
      canConfirmItems: false,
      canSplit: true,
      issues: [{ field: "members.0", message: "เจ้าของบิล ยอดติดลบ (ต้องแก้ส่วนลดหรือรายการก่อน)", blocking: true }],
      shares: [share("owner", -1000), share("m_1", 39000), share("m_2", 0)],
    });
    const { container } = render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);

    expect(screen.getByRole("alert", { name: "ข้อที่ต้องแก้ก่อน" })).toBeTruthy();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(container.textContent).not.toContain("ได้เกิน");
    expect(container.textContent).not.toContain("จากการปัด");
    expect(container.textContent).not.toContain("internal");
    expect(screen.queryByText(/ตรงทุกสตางค์/)).toBeNull();
  });

  it("ยอดรวมรายคนไม่ตรงกับยอดที่ใช้หาร: แจ้งเตือนไม่ให้ใช้ยอดนี้", () => {
    const preview = previewOf({
      calculatedSatang: 30000,
      targetSatang: 30000,
      shares: [share("owner", 10000), share("m_1", 10000), share("m_2", 9999)],
    });
    render(<SummarySection draft={draftWithThree()} preview={preview} previewError={null} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(/ห้ามใช้ยอดนี้จนกว่าจะตรวจ/)).toBeTruthy();
  });
});
