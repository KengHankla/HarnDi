import type { SaveState } from "../lib/useBill";
import { ui } from "./ui";

const LABELS: Record<SaveState, string> = {
  saved: "บันทึกแล้ว",
  pending: "มีการแก้ที่ยังไม่บันทึก",
  saving: "กำลังบันทึก…",
  failed: "บันทึกไม่สำเร็จ",
  conflict: "มีการแก้จากเครื่องอื่น",
};

interface Props {
  state: SaveState;
  onRetry: () => void;
}

// สีของป้ายสถานะการบันทึก
const TONES: Record<SaveState, string> = {
  saved: "bg-[#e3f4e8] text-ok",
  pending: "bg-[#eef2ff] text-[#2c3e91]",
  saving: "bg-[#eef2ff] text-[#2c3e91]",
  failed: "bg-[#fde8e6] text-bad",
  conflict: "bg-[#fde8e6] text-bad",
};

export function SaveStatus({ state, onRetry }: Props) {
  return (
    <div
      className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[0.88rem] ${TONES[state]}`}
      role="status"
      aria-live="polite"
    >
      <span>{LABELS[state]}</span>
      {state === "failed" ? (
        <button type="button" className={ui.btn.link} onClick={onRetry}>
          ลองบันทึกอีกครั้ง
        </button>
      ) : null}
    </div>
  );
}
