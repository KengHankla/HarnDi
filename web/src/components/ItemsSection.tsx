import { useId } from "react";
import {
  isItemFilled,
  newItem,
  rowKey,
  sectionForField,
  type Draft,
  type Item,
  type Preview,
} from "../lib/draft";
import { formatBahtInput, formatBaht, formatPercentInput, parseBaht, parsePercent, parseQuantity } from "../lib/money";
import { NumberField } from "./NumberField";
import { Section } from "./Section";
import type { EditFn } from "./types";

interface Props {
  draft: Draft;
  preview: Preview | null;
  edit: EditFn;
  onConfirm: () => void;
}

// หัวข้อ 2: กรอกรายการเอง เทียบกับยอดสุทธิบนใบ แล้วกดยืนยันรายการก่อนหาร (US-03, US-22 ส่วนยอดใบ)
export function ItemsSection({ draft, preview, edit, onConfirm }: Props) {
  const uid = useId();
  const difference = preview?.differenceSatang ?? null;
  const itemIssues = (preview?.issues ?? []).filter((i) => sectionForField(i.field) === "sec-items");

  function updateItem(itemId: string, patch: Partial<Item>, money: boolean) {
    edit(
      (d) => ({ ...d, items: d.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)) }),
      { money },
    );
  }

  function removeItem(itemId: string) {
    edit((d) => ({ ...d, items: d.items.filter((it) => it.id !== itemId) }), { money: true });
  }

  return (
    <Section id="sec-items" step={2} title="รายการอาหารและยอดบนใบเสร็จ">
      <p className="hint">
        กรอกเองได้เลย ยอดรวมจะคำนวณใหม่ทุกครั้งที่แก้ ต้องกดยืนยันรายการก่อนหารบิล
      </p>

      {draft.items.length === 0 ? (
        <p className="empty">ยังไม่มีรายการ กดเพิ่มรายการด้านล่างได้เลย</p>
      ) : null}

      <ul className="item-list">
        {draft.items.map((item, index) => (
          <li key={rowKey(item.id)} className="card">
            <div className="card-head">
              <span className="card-index">รายการที่ {index + 1}</span>
              <button
                type="button"
                className="danger"
                onClick={() => removeItem(item.id)}
                aria-label={`ลบรายการที่ ${index + 1}`}
              >
                ลบรายการ
              </button>
            </div>

            <div className="field">
              <label htmlFor={`${uid}-name-${item.id}`}>ชื่อรายการ</label>
              <input
                id={`${uid}-name-${item.id}`}
                type="text"
                maxLength={80}
                value={item.name}
                placeholder="เช่น ข้าวผัด"
                onChange={(e) => updateItem(item.id, { name: e.target.value }, false)}
              />
              {item.name.trim() === "" ? <p className="hint">ใส่ชื่อรายการก่อนหาร</p> : null}
            </div>

            <div className="row-2">
              <NumberField
                id={`${uid}-qty-${item.id}`}
                label="จำนวน"
                value={item.quantity}
                inputMode="numeric"
                parse={parseQuantity}
                format={(v) => String(v)}
                onChange={(v) => updateItem(item.id, { quantity: v ?? 1 }, true)}
              />
              <NumberField
                id={`${uid}-unit-${item.id}`}
                label="ราคาต่อหน่วย"
                suffix="บาท"
                value={item.unitSatang}
                parse={parseBaht}
                format={formatBahtInput}
                onChange={(v) => updateItem(item.id, { unitSatang: v }, true)}
              />
            </div>

            <fieldset className="discount-box">
              <legend>ส่วนลดของรายการนี้</legend>
              <label className="check">
                <input
                  type="checkbox"
                  checked={item.discount.enabled}
                  onChange={(e) =>
                    updateItem(item.id, { discount: { ...item.discount, enabled: e.target.checked } }, true)
                  }
                />
                มีส่วนลดรายการนี้
              </label>
              {item.discount.enabled ? (
                <div className="row-2">
                  <div className="field">
                    <label htmlFor={`${uid}-dunit-${item.id}`}>หน่วยส่วนลด</label>
                    <select
                      id={`${uid}-dunit-${item.id}`}
                      value={item.discount.unit}
                      onChange={(e) =>
                        updateItem(
                          item.id,
                          { discount: { ...item.discount, unit: e.target.value as "satang" | "bps", value: null } },
                          true,
                        )
                      }
                    >
                      <option value="satang">บาท</option>
                      <option value="bps">เปอร์เซ็นต์</option>
                    </select>
                  </div>
                  <NumberField
                    id={`${uid}-dval-${item.id}`}
                    label="จำนวนส่วนลด"
                    suffix={item.discount.unit === "satang" ? "บาท" : "%"}
                    value={item.discount.value}
                    parse={item.discount.unit === "satang" ? parseBaht : parsePercent}
                    format={item.discount.unit === "satang" ? formatBahtInput : (v) => formatPercentInput(v)}
                    onChange={(v) =>
                      updateItem(item.id, { discount: { ...item.discount, value: v } }, true)
                    }
                  />
                </div>
              ) : null}
            </fieldset>
            {isItemFilled(item) ? null : <p className="hint">กรอกชื่อและราคาให้ครบ</p>}
          </li>
        ))}
      </ul>

      <button type="button" className="secondary wide" onClick={() => edit((d) => ({ ...d, items: [...d.items, newItem()] }), { money: true })}>
        + เพิ่มรายการ
      </button>

      <div className="confirm-box">
        <NumberField
          id={`${uid}-net`}
          label="ยอดสุทธิที่พิมพ์บนใบเสร็จ"
          suffix="บาท"
          value={draft.netSatang}
          parse={parseBaht}
          format={formatBahtInput}
          hint="ใส่ยอดสุทธิจากใบเสร็จ ระบบจะเทียบกับยอดที่คำนวณได้ให้ เว้นว่างได้ถ้ายังไม่มี"
          onChange={(v) => edit((d) => ({ ...d, netSatang: v }), { money: true })}
        />

        {preview && draft.netSatang !== null && difference !== null ? (
          <p className={difference === 0 ? "compare ok" : "compare"}>
            คำนวณได้ {formatBaht(preview.calculatedSatang)} บาท · ต่างจากใบ{" "}
            {difference > 0 ? "+" : ""}
            {formatBaht(difference)} บาท
          </p>
        ) : null}

        <p className={draft.itemsConfirmed ? "status ok" : "status"}>
          {draft.itemsConfirmed
            ? "ยืนยันรายการแล้ว ถ้าแก้ราคาหรือส่วนลด ต้องยืนยันใหม่"
            : "ยังไม่ได้ยืนยันรายการ ต้องยืนยันก่อนจึงหารได้"}
        </p>

        {itemIssues.length > 0 ? (
          <ul className="issues" role="alert">
            {itemIssues.map((i) => (
              <li key={`${i.field}-${i.message}`}>{i.message}</li>
            ))}
          </ul>
        ) : null}

        <button
          type="button"
          className="primary wide"
          disabled={!preview || !preview.canConfirmItems || draft.items.length === 0 || draft.itemsConfirmed}
          onClick={onConfirm}
        >
          {draft.itemsConfirmed ? "ยืนยันรายการแล้ว" : "ยืนยันรายการ"}
        </button>
        {!preview ? <p className="hint">รอผลคำนวณก่อนจึงจะยืนยันได้</p> : null}
      </div>
    </Section>
  );
}
