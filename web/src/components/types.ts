import type { Draft } from "../lib/draft";

// ฟังก์ชันแก้บิลที่ส่งลงหัวข้อทุกหัวข้อ
// money = true เมื่อแก้ข้อมูลที่มีผลต่อยอด จะบังคับให้ยืนยันรายการใหม่
export type EditFn = (change: (draft: Draft) => Draft, options?: { money?: boolean }) => void;
