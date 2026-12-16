import { describe, expect, it } from "vitest";
import { formatBaht, formatBahtInput, formatPercentInput, parseBaht, parsePercent, parseQuantity } from "../src/lib/money";

describe("parseBaht", () => {
  it("แปลงบาทเป็นสตางค์จำนวนเต็ม", () => {
    expect(parseBaht("120")).toEqual({ ok: true, value: 12000 });
    expect(parseBaht("120.5")).toEqual({ ok: true, value: 12050 });
    expect(parseBaht("1,000.25")).toEqual({ ok: true, value: 100025 });
    expect(parseBaht("0.01")).toEqual({ ok: true, value: 1 });
  });

  it("ช่องว่างหมายถึงไม่ระบุ", () => {
    expect(parseBaht("   ")).toEqual({ ok: true, value: null });
  });

  it("ปฏิเสธทศนิยมเกินสองตำแหน่งและตัวอักษร", () => {
    expect(parseBaht("12.345").ok).toBe(false);
    expect(parseBaht("abc").ok).toBe(false);
    expect(parseBaht("-5").ok).toBe(false);
  });
});

describe("parsePercent", () => {
  it("แปลงเปอร์เซ็นต์เป็น bps (100 bps = 1%)", () => {
    expect(parsePercent("10")).toEqual({ ok: true, value: 1000 });
    expect(parsePercent("7.5")).toEqual({ ok: true, value: 750 });
  });

  it("ไม่เกิน 100 เปอร์เซ็นต์", () => {
    expect(parsePercent("100")).toEqual({ ok: true, value: 10000 });
    expect(parsePercent("100.01").ok).toBe(false);
  });
});

describe("parseQuantity", () => {
  it("รับจำนวนเต็ม 1 ถึง 999 เท่านั้น", () => {
    expect(parseQuantity("2")).toEqual({ ok: true, value: 2 });
    expect(parseQuantity("0").ok).toBe(false);
    expect(parseQuantity("1.5").ok).toBe(false);
    expect(parseQuantity("").ok).toBe(false);
  });
});

describe("formatBaht", () => {
  it("แสดงสองตำแหน่งเสมอและมีลูกน้ำ", () => {
    expect(formatBaht(44138)).toBe("441.38");
    expect(formatBaht(100000000)).toBe("1,000,000.00");
    expect(formatBaht(0)).toBe("0.00");
  });

  it("แสดงค่าลบจากการปัดเศษได้", () => {
    expect(formatBaht(-2)).toBe("-0.02");
  });
});

describe("formatting for inputs", () => {
  it("ค่าช่องกรอกไม่มีลูกน้ำ และเปอร์เซ็นต์ตัดศูนย์ท้าย", () => {
    expect(formatBahtInput(12050)).toBe("120.50");
    expect(formatPercentInput(1000)).toBe("10");
    expect(formatPercentInput(750)).toBe("7.5");
  });
});
