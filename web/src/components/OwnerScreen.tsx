import { useEffect, useState } from "react";
import { ownerLink, rememberLatest } from "../lib/owner";
import { useBill } from "../lib/useBill";
import { BillInfoSection } from "./BillInfoSection";
import { ChargesSection } from "./ChargesSection";
import { ItemsSection } from "./ItemsSection";
import { MembersSection } from "./MembersSection";
import { SaveStatus } from "./SaveStatus";
import { SplitSection } from "./SplitSection";
import { SummarySection } from "./SummarySection";

interface Props {
  id: string;
  ownerKey: string;
  onExit: () => void;
}

const NAV: { id: string; label: string }[] = [
  { id: "sec-info", label: "1 ข้อมูลบิล" },
  { id: "sec-items", label: "2 รายการ" },
  { id: "sec-members", label: "3 คน" },
  { id: "sec-split", label: "4 ใครกินอะไร" },
  { id: "sec-charges", label: "5 ค่าบริการ" },
  { id: "sec-summary", label: "6 ยอด" },
];

// หน้าบิลของเจ้าของ: ทุกการแก้ผ่านหลังบ้านด้วยกุญแจลับใน Authorization เท่านั้น
export function OwnerScreen({ id, ownerKey, onExit }: Props) {
  const bill = useBill(id, ownerKey);
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveBlocked, setLeaveBlocked] = useState(false);

  // จำเป็นบิลล่าสุดบนเครื่องนี้ก็ต่อเมื่อเปิดบิลได้จริงเท่านั้น ลิงก์ที่ใช้ไม่ได้จึงไม่เขียนทับของเดิม
  const opened = bill.phase === "ready";
  useEffect(() => {
    if (opened) rememberLatest({ id, key: ownerKey });
  }, [opened, id, ownerKey]);

  // รอให้บันทึกเสร็จแล้วค่อยกลับ ถ้าบันทึกไม่ได้จะไม่กลับ และให้เห็นเหตุผล
  useEffect(() => {
    if (!leaving) return;
    if (bill.saveState === "saved") {
      onExit();
    } else if (bill.saveState === "failed" || bill.saveState === "conflict") {
      setLeaving(false);
      setLeaveBlocked(true);
    }
  }, [leaving, bill.saveState, onExit]);

  function leave() {
    if (!bill.hasUnsaved) {
      onExit();
      return;
    }
    setLeaveBlocked(false);
    setLeaving(true);
    bill.retrySave();
  }

  if (bill.phase === "loading") {
    return <div className="page"><p className="empty">กำลังเปิดบิล…</p></div>;
  }
  if (bill.phase === "error" || !bill.draft) {
    return (
      <div className="page">
        <h1>เปิดบิลไม่ได้</h1>
        <p className="error" role="alert">{bill.loadError ?? "ไม่พบข้อมูลบิล"}</p>
        <button type="button" className="secondary wide" onClick={onExit}>กลับหน้าแรก</button>
      </div>
    );
  }

  const draft = bill.draft;
  const edit = bill.edit;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(ownerLink(id, ownerKey));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <h1>{draft.title.trim() || "บิลใหม่"}</h1>
          <p className="hint">ฉบับร่าง · เจ้าของจัดการบิลนี้</p>
        </div>
        <SaveStatus state={bill.saveState} onRetry={bill.retrySave} />
      </header>

      {leaving ? <p className="status" role="status">กำลังบันทึกก่อนกลับหน้าแรก…</p> : null}
      {leaveBlocked ? (
        <div className="banner warn" role="alert">
          <p>กลับหน้าแรกยังไม่ได้ ข้อมูลยังไม่ได้บันทึก ข้อมูลที่กรอกยังอยู่บนหน้านี้ ลองบันทึกอีกครั้งก่อน</p>
        </div>
      ) : null}

      {bill.saveState === "conflict" ? (
        <div className="banner warn" role="alert">
          <p>{bill.saveError}</p>
          <button type="button" className="secondary" onClick={bill.reloadLatest}>
            โหลดฉบับล่าสุด
          </button>
        </div>
      ) : null}
      {bill.saveState === "failed" && bill.saveError ? (
        <div className="banner warn" role="alert">
          <p>{bill.saveError} ข้อมูลที่กรอกยังอยู่บนหน้านี้</p>
        </div>
      ) : null}

      <div className="owner-link">
        <p>
          <strong>เก็บลิงก์เจ้าของไว้ให้ดี</strong> ลิงก์นี้คือกุญแจจัดการบิล ห้ามส่งให้เพื่อน
          ถ้าหายจะกู้คืนไม่ได้ (ไม่มีบัญชี)
        </p>
        <button type="button" className="secondary" onClick={() => void copyLink()}>
          {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์เจ้าของ"}
        </button>
      </div>

      <nav className="jump-nav" aria-label="ไปยังหัวข้อ">
        {NAV.map((n) => (
          <a key={n.id} href={`#${n.id}`} onClick={(e) => {
            e.preventDefault();
            document.getElementById(n.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}>
            {n.label}
          </a>
        ))}
      </nav>

      <BillInfoSection draft={draft} onChange={(change) => edit(change)} />
      <ItemsSection
        draft={draft}
        preview={bill.preview}
        edit={edit}
        onConfirm={bill.confirmItems}
      />
      <MembersSection draft={draft} edit={edit} />
      <SplitSection draft={draft} edit={edit} />
      <ChargesSection draft={draft} edit={edit} />
      <SummarySection draft={draft} preview={bill.preview} previewError={bill.previewError} />

      <footer className="footer">
        <button type="button" className="link-button" onClick={leave}>กลับหน้าแรก</button>
      </footer>
    </div>
  );
}
