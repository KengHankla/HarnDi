import { useId, useState } from "react";
import { checkReceiptFile } from "../lib/receipt";
import type { Draft } from "../lib/draft";
import { Section } from "./Section";

interface Props {
  draft: Draft;
  onChange: (change: (draft: Draft) => Draft) => void;
}

// หัวข้อ 1: ชื่อบิล ร้าน วันที่ รายละเอียด และรูปใบเสร็จ (US-01 AC3)
export function BillInfoSection({ draft, onChange }: Props) {
  const uid = useId();
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setChecking(true);
    setPhotoError(null);
    const result = await checkReceiptFile(file);
    setChecking(false);
    if (!result.ok) {
      setPhotoError(result.error);
      return;
    }
    onChange((d) => ({ ...d, receipt: result.dataUrl }));
  }

  return (
    <Section id="sec-info" step={1} title="ข้อมูลบิล">
      <div className="field">
        <label htmlFor={`${uid}-title`}>ชื่อบิล</label>
        <input
          id={`${uid}-title`}
          type="text"
          maxLength={60}
          value={draft.title}
          placeholder="เช่น มื้อเย็นทีมงาน"
          onChange={(e) => onChange((d) => ({ ...d, title: e.target.value }))}
        />
      </div>

      <div className="field">
        <label htmlFor={`${uid}-shop`}>ชื่อร้าน</label>
        <input
          id={`${uid}-shop`}
          type="text"
          maxLength={60}
          value={draft.shop}
          placeholder="เช่น ครัว ก"
          onChange={(e) => onChange((d) => ({ ...d, shop: e.target.value }))}
        />
      </div>

      <div className="field">
        <label htmlFor={`${uid}-date`}>วันที่</label>
        <input
          id={`${uid}-date`}
          type="date"
          value={draft.date ?? ""}
          onChange={(e) => onChange((d) => ({ ...d, date: e.target.value === "" ? null : e.target.value }))}
        />
      </div>

      <div className="field">
        <label htmlFor={`${uid}-note`}>รายละเอียด</label>
        <textarea
          id={`${uid}-note`}
          rows={2}
          maxLength={300}
          value={draft.note}
          placeholder="เช่น โต๊ะ 3"
          onChange={(e) => onChange((d) => ({ ...d, note: e.target.value }))}
        />
      </div>

      <div className="field">
        <label htmlFor={`${uid}-photo`}>รูปใบเสร็จ (ไม่บังคับ)</label>
        <p id={`${uid}-photo-hint`} className="hint">
          รับ JPEG หรือ PNG ไม่เกิน 5 MB รูปนี้เก็บเพื่อเทียบรายการเท่านั้น ยังไม่ส่งให้ AI อ่านในรอบนี้
        </p>
        <input
          id={`${uid}-photo`}
          type="file"
          accept="image/jpeg,image/png"
          aria-describedby={`${uid}-photo-hint`}
          disabled={checking}
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {checking ? <p className="hint">กำลังตรวจรูป…</p> : null}
        {photoError ? <p className="error" role="alert">{photoError}</p> : null}
        {draft.receipt ? (
          <div className="receipt-preview">
            <img src={draft.receipt} alt="รูปใบเสร็จที่แนบไว้" />
            <button
              type="button"
              className="secondary"
              onClick={() => onChange((d) => ({ ...d, receipt: null }))}
            >
              เอารูปออก
            </button>
          </div>
        ) : null}
      </div>
    </Section>
  );
}
