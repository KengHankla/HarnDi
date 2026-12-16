import { useEffect, useId, useState } from "react";
import { OWNER_ID, memberNameError, newTmpId, removeMember, rowKey, type Draft, type Member } from "../lib/draft";
import { Section } from "./Section";
import { ui } from "./ui";
import type { EditFn } from "./types";

interface Props {
  draft: Draft;
  edit: EditFn;
}

// หัวข้อ 3: คนร่วมบิล (US-04) เจ้าของคนเดียวจ่ายร้านและลบไม่ได้ เพื่อนเพิ่มหรือลบได้
export function MembersSection({ draft, edit }: Props) {
  const uid = useId();
  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  function addFriend() {
    const error = memberNameError(newName, draft.members);
    if (error) {
      setAddError(error);
      return;
    }
    const id = newTmpId();
    const name = newName.trim();
    // เพื่อนที่เพิ่มใหม่เข้าร่วมการหารเท่าทันที ผู้ใช้ยังเอาออกได้
    edit(
      (d) => ({
        ...d,
        members: [...d.members, { id, name }],
        selectedIds: [...d.selectedIds, id],
      }),
      { money: true },
    );
    setNewName("");
    setAddError(null);
  }

  return (
    <Section id="sec-members" step={3} title="คนร่วมบิล">
      <p className={ui.hint}>เจ้าของบิลเป็นคนจ่ายร้านคนเดียว เพื่อนไม่ต้องสมัครสมาชิก ใส่แค่ชื่อ</p>

      <ul className={ui.list}>
        {draft.members.map((member) => (
          <MemberRow
            key={rowKey(member.id)}
            member={member}
            members={draft.members}
            onRename={(name) =>
              edit((d) => ({
                ...d,
                members: d.members.map((m) => (m.id === member.id ? { ...m, name } : m)),
              }))
            }
            onRemove={() => edit((d) => removeMember(d, member.id), { money: true })}
          />
        ))}
      </ul>

      <div className={ui.field}>
        <label className={ui.fieldLabel} htmlFor={`${uid}-new`}>ชื่อเพื่อนที่จะเพิ่ม</label>
        <div className={ui.inputRow}>
          <input
            id={`${uid}-new`}
            type="text"
            className="min-w-0 flex-auto"
            maxLength={40}
            value={newName}
            placeholder="เช่น เอ"
            aria-invalid={addError !== null}
            aria-describedby={addError ? `${uid}-new-error` : undefined}
            onChange={(e) => {
              setNewName(e.target.value);
              setAddError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") addFriend();
            }}
          />
          <button type="button" className={ui.btn.secondary} onClick={addFriend}>
            เพิ่มเพื่อน
          </button>
        </div>
        {addError ? <p id={`${uid}-new-error`} className={ui.error} role="alert">{addError}</p> : null}
      </div>
    </Section>
  );
}

interface RowProps {
  member: Member;
  members: Member[];
  onRename: (name: string) => void;
  onRemove: () => void;
}

function MemberRow({ member, members, onRename, onRemove }: RowProps) {
  const uid = useId();
  const [text, setText] = useState(member.name);
  const [error, setError] = useState<string | null>(null);
  const isOwner = member.id === OWNER_ID;

  // ตั้งข้อความใหม่เฉพาะเมื่อชื่อในบิลเปลี่ยนจากที่อื่น (เช่น โหลดใหม่) เพื่อไม่ตัดช่องว่างตอนพิมพ์
  useEffect(() => {
    if (member.name !== text.trim()) setText(member.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member.name]);

  return (
    <li className="flex items-end gap-2">
      <div className="my-1.5 grid min-w-0 flex-auto gap-1">
        <label className={ui.fieldLabel} htmlFor={`${uid}-name`}>
          {isOwner ? "เจ้าของ · จ่ายร้านคนเดียว" : "ชื่อเพื่อน"}
        </label>
        <input
          id={`${uid}-name`}
          type="text"
          maxLength={40}
          value={text}
          aria-invalid={error !== null}
          aria-describedby={error ? `${uid}-error` : undefined}
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            const problem = memberNameError(next, members, member.id);
            if (problem) {
              setError(problem);
              return;
            }
            setError(null);
            const clean = next.trim();
            if (clean !== member.name) onRename(clean);
          }}
        />
        {error ? <p id={`${uid}-error`} className={ui.error} role="alert">{error}</p> : null}
      </div>
      {isOwner ? null : (
        <button type="button" className={ui.btn.danger} onClick={onRemove} aria-label={`ลบ ${member.name}`}>
          ลบ
        </button>
      )}
    </li>
  );
}
