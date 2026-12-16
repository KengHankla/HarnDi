import { useRef, useState } from "react";
import { billApi } from "../lib/api";
import { emptyDraft, todayIso } from "../lib/draft";
import { loadLatest, newOwnerKey, ownerHash, pendingKey, rememberLatest, setPendingKey } from "../lib/owner";
import { ui } from "./ui";

// หน้าแรก: สร้างบิลใหม่โดยไม่ต้องสมัคร และเปิดร่างล่าสุดบนเครื่องนี้
export function Home() {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const latest = loadLatest();

  async function createBill() {
    if (busy.current) return;
    busy.current = true;
    setCreating(true);
    setError(null);
    // ใช้กุญแจเดิมถ้าส่งครั้งก่อนล้มเหลว เพื่อให้หลังบ้านคืนบิลเดิมแทนการสร้างซ้ำ
    const key = pendingKey() ?? newOwnerKey();
    setPendingKey(key);
    try {
      const res = await billApi.create(key, emptyDraft(todayIso()));
      rememberLatest({ id: res.id, key });
      setPendingKey(null);
      window.location.hash = ownerHash(res.id, key);
    } catch (err) {
      setError(err instanceof Error ? err.message : "สร้างบิลไม่สำเร็จ ลองอีกครั้ง");
    } finally {
      busy.current = false;
      setCreating(false);
    }
  }

  return (
    <div className={ui.page}>
      <h1 className="mt-6 mb-2 text-[1.8rem] font-bold">หารดิ</h1>
      <p className={ui.lead}>หารค่าใช้จ่ายร้านอาหารให้ตรงทุกสตางค์ ไม่ต้องสมัครสมาชิก</p>

      <button
        type="button"
        className={`${ui.btn.primary} ${ui.wide}`}
        onClick={() => void createBill()}
        disabled={creating}
      >
        {creating ? "กำลังสร้างบิล…" : "สร้างบิลใหม่"}
      </button>
      {error ? <p className={ui.error} role="alert">{error}</p> : null}

      {latest ? (
        <a
          className={`${ui.btn.secondary} ${ui.wide} flex min-h-11 items-center justify-center rounded-[10px] bg-chip font-semibold text-ink no-underline`}
          href={ownerHash(latest.id, latest.key)}
        >
          เปิดร่างล่าสุดบนเครื่องนี้
        </a>
      ) : null}

      <div className={ui.banner}>
        <p>
          <strong>ลิงก์เจ้าของ</strong> คือกุญแจจัดการบิล เก็บไว้ให้ดี ถ้าลิงก์หาย
          จะเปิดบิลจากเครื่องอื่นไม่ได้
        </p>
      </div>
    </div>
  );
}
