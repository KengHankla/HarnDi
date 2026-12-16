import type { SaveState } from "../lib/useBill";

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

export function SaveStatus({ state, onRetry }: Props) {
  return (
    <div className={`save-status save-${state}`} role="status" aria-live="polite">
      <span>{LABELS[state]}</span>
      {state === "failed" ? (
        <button type="button" className="link-button" onClick={onRetry}>
          ลองบันทึกอีกครั้ง
        </button>
      ) : null}
    </div>
  );
}
