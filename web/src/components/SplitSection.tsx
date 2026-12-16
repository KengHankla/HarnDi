import { useId } from "react";
import { itemsWithoutMembers, type Draft, type SplitMode } from "../lib/draft";
import { Section } from "./Section";
import { ui } from "./ui";
import type { EditFn } from "./types";

interface Props {
  draft: Draft;
  edit: EditFn;
}

// หัวข้อ 4: เลือกคนกิน (US-05 หารเท่า, US-06 ตามรายการหรือจานแชร์)
// ไม่มีคนรับรายการ หรือไม่มีคนเลือกในโหมดหารเท่า ระบบต้องบอกและห้ามหาร
export function SplitSection({ draft, edit }: Props) {
  const uid = useId();
  const unassigned = itemsWithoutMembers(draft);

  function setMode(mode: SplitMode) {
    edit((d) => ({ ...d, mode }), { money: true });
  }

  function toggleSelected(memberId: string) {
    edit(
      (d) => ({
        ...d,
        selectedIds: d.selectedIds.includes(memberId)
          ? d.selectedIds.filter((id) => id !== memberId)
          : [...d.selectedIds, memberId],
      }),
      { money: true },
    );
  }

  function toggleItemMember(itemId: string, memberId: string) {
    edit(
      (d) => ({
        ...d,
        items: d.items.map((it) =>
          it.id !== itemId
            ? it
            : {
                ...it,
                memberIds: it.memberIds.includes(memberId)
                  ? it.memberIds.filter((id) => id !== memberId)
                  : [...it.memberIds, memberId],
              },
        ),
      }),
      { money: true },
    );
  }

  return (
    <Section id="sec-split" step={4} title="ใครกินอะไร">
      <fieldset className={`${ui.fieldset} bg-[#fbfcfe]`}>
        <legend className={ui.legend}>วิธีหาร</legend>
        <label className={ui.check}>
          <input
            type="radio"
            className={ui.checkInput}
            name={`${uid}-mode`}
            checked={draft.mode === "equal"}
            onChange={() => setMode("equal")}
          />
          หารเท่า: ทั้งบิลหารเท่ากันในคนที่เลือก
        </label>
        <label className={ui.check}>
          <input
            type="radio"
            className={ui.checkInput}
            name={`${uid}-mode`}
            checked={draft.mode === "item"}
            onChange={() => setMode("item")}
          />
          ตามรายการ: เลือกคนรับแต่ละรายการ (รับคนเดียว หรือจานแชร์)
        </label>
      </fieldset>

      {draft.mode === "equal" ? (
        <div>
          <p className={ui.hint}>ติ๊กคนที่กินทั้งบิล เอาคนออกแล้วยอดของคนที่เหลือคิดใหม่ทันที</p>
          <ul className={ui.list}>
            {draft.members.map((m) => (
              <li key={m.id}>
                <label className={ui.check}>
                  <input
                    type="checkbox"
                    className={ui.checkInput}
                    checked={draft.selectedIds.includes(m.id)}
                    onChange={() => toggleSelected(m.id)}
                  />
                  {m.name}
                </label>
              </li>
            ))}
          </ul>
          {draft.selectedIds.length === 0 ? (
            <p className={ui.error} role="alert">ยังไม่ได้เลือกใครกิน หารไม่ได้จนกว่าจะเลือกอย่างน้อย 1 คน</p>
          ) : null}
        </div>
      ) : (
        <div>
          {draft.items.length === 0 ? (
            <p className={ui.empty}>ยังไม่มีรายการ ไปเพิ่มรายการในหัวข้อที่ 2 ก่อน</p>
          ) : null}
          <ul className={ui.list}>
            {draft.items.map((item) => {
              const none = item.memberIds.length === 0;
              return (
                <li key={item.id} className={`${ui.card} ${none ? ui.cardWarn : ui.cardOk}`}>
                  <p className={ui.cardIndex}>
                    {item.name.trim() === "" ? "(ยังไม่ตั้งชื่อ)" : item.name}
                  </p>
                  <ul className="flex flex-wrap gap-x-3.5 gap-y-1.5 m-0 list-none p-0">
                    {draft.members.map((m) => (
                      <li key={m.id}>
                        <label className={`${ui.check} min-h-10!`}>
                          <input
                            type="checkbox"
                            className={ui.checkInput}
                            checked={item.memberIds.includes(m.id)}
                            onChange={() => toggleItemMember(item.id, m.id)}
                          />
                          {m.name}
                        </label>
                      </li>
                    ))}
                  </ul>
                  {none ? (
                    <p className={ui.error} role="alert">ยังไม่มีคนรับรายการนี้ ต้องเลือกอย่างน้อย 1 คน</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {unassigned.length > 0 ? (
            <p className={ui.hint}>มี {unassigned.length} รายการที่ยังไม่มีคนรับ ยืนยันยอดไม่ได้จนกว่าจะเลือก</p>
          ) : null}
        </div>
      )}
    </Section>
  );
}
