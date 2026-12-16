import { useId } from "react";
import type { Allocation, Charge, Charges, Draft, Unit } from "../lib/draft";
import { formatBahtInput, formatPercentInput, parseBaht, parsePercent } from "../lib/money";
import { NumberField } from "./NumberField";
import { Section } from "./Section";
import { ui } from "./ui";
import type { EditFn } from "./types";

interface Props {
  draft: Draft;
  edit: EditFn;
}

type ChargeKey = keyof Charges;

const ROWS: { key: ChargeKey; title: string; note: string; defaultUnit: Unit }[] = [
  { key: "discount", title: "ส่วนลดท้ายบิล", note: "ลดรวมทั้งบิล กระจายตามที่เลือกด้านล่าง", defaultUnit: "satang" },
  { key: "service", title: "ค่าบริการ (Service Charge)", note: "คิดก่อน VAT", defaultUnit: "bps" },
  { key: "vat", title: "VAT", note: "ถ้าราคาบนใบรวม VAT แล้ว ไม่ต้องติ๊ก", defaultUnit: "bps" },
  { key: "tip", title: "ทิป", note: "บวกท้ายสุด", defaultUnit: "satang" },
];

// หัวข้อ 5: ส่วนลดท้ายบิล ค่าบริการ VAT และทิป (US-22 ปิดทั้งคู่เริ่มต้น, US-07 กระจายตามสัดส่วนหรือหารเท่า)
// ระบบไม่ติ๊กช่องให้เอง ผู้ใช้ติ๊กเองเท่านั้น
export function ChargesSection({ draft, edit }: Props) {
  const uid = useId();

  function update(key: ChargeKey, patch: Partial<Charge>) {
    edit(
      (d) => ({ ...d, charges: { ...d.charges, [key]: { ...d.charges[key], ...patch } } }),
      { money: true },
    );
  }

  return (
    <Section id="sec-charges" step={5} title="ค่าบริการ VAT ส่วนลดและทิป">
      <p className={ui.hint}>
        ทุกช่องเริ่มไม่ติ๊ก เพื่อไม่บวกซ้ำโดยไม่ตั้งใจ ถ้าใบเสร็จมีรายการไหนให้ติ๊กและกรอกตามใบ
        ถ้าร้านคิดเป็นเปอร์เซ็นต์ของคนละฐาน ให้กรอกเป็นจำนวนบาทตามใบแทน
      </p>

      {ROWS.map((row) => {
        const charge = draft.charges[row.key];
        const rowId = `${uid}-${row.key}`;
        return (
          <fieldset key={row.key} className={`${ui.fieldset} bg-[#fbfcfe]`}>
            <legend className={ui.legend}>{row.title}</legend>
            <p className={ui.hint}>{row.note}</p>
            <label className={ui.check}>
              <input
                type="checkbox"
                className={ui.checkInput}
                checked={charge.enabled}
                onChange={(e) => update(row.key, { enabled: e.target.checked })}
              />
              ติ๊กเพื่อคิด{row.title}
            </label>

            <div className={ui.row2}>
              <div className={ui.field}>
                <label className={ui.fieldLabel} htmlFor={`${rowId}-unit`}>หน่วย</label>
                <select
                  id={`${rowId}-unit`}
                  value={charge.unit}
                  onChange={(e) => update(row.key, { unit: e.target.value as Unit, value: null })}
                >
                  <option value="satang">บาท</option>
                  <option value="bps">เปอร์เซ็นต์</option>
                </select>
              </div>
              <NumberField
                id={`${rowId}-value`}
                label="จำนวน"
                suffix={charge.unit === "satang" ? "บาท" : "%"}
                value={charge.value}
                parse={charge.unit === "satang" ? parseBaht : parsePercent}
                format={charge.unit === "satang" ? formatBahtInput : (v) => formatPercentInput(v)}
                onChange={(v) => update(row.key, { value: v })}
              />
            </div>

            <AllocationSelect
              id={`${rowId}-alloc`}
              value={charge.allocation}
              onChange={(allocation) => update(row.key, { allocation })}
            />
          </fieldset>
        );
      })}
    </Section>
  );
}

interface AllocationProps {
  id: string;
  value: Allocation;
  onChange: (value: Allocation) => void;
}

function AllocationSelect({ id, value, onChange }: AllocationProps) {
  return (
    <div className={ui.field}>
      <label className={ui.fieldLabel} htmlFor={id}>กระจายให้แต่ละคนแบบ</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as Allocation)}>
        <option value="proportional">ตามสัดส่วนค่าอาหารของแต่ละคน</option>
        <option value="equal">หารเท่ากันทุกคน</option>
      </select>
    </div>
  );
}
