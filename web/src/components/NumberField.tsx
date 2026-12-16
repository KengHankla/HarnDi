import { useEffect, useState } from "react";
import type { ParsedMoney } from "../lib/money";
import { ui } from "./ui";

// ช่องตัวเลขที่รับข้อความระหว่างพิมพ์ ส่งค่าขึ้นไปเฉพาะเมื่อถูกต้อง
// ข้อความผิดจะแสดงคำอธิบายใต้ช่อง และยังไม่ส่งค่าเดิมไปแก้บิล

interface Props {
  id: string;
  label: string;
  value: number | null;
  parse: (text: string) => ParsedMoney;
  format: (value: number) => string;
  onChange: (value: number | null) => void;
  suffix?: string;
  hint?: string;
  disabled?: boolean;
  inputMode?: "decimal" | "numeric";
}

export function NumberField({
  id,
  label,
  value,
  parse,
  format,
  onChange,
  suffix,
  hint,
  disabled,
  inputMode = "decimal",
}: Props) {
  const [text, setText] = useState(() => (value === null ? "" : format(value)));
  const [error, setError] = useState<string | null>(null);

  // รับค่าใหม่จากภายนอก (เช่น โหลดใหม่) เมื่อข้อความที่พิมพ์ไม่ตรงกับค่านั้น
  useEffect(() => {
    const parsed = parse(text);
    const same = parsed.ok && parsed.value === value;
    if (!same) {
      setText(value === null ? "" : format(value));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ") || undefined;

  return (
    <div className={ui.field}>
      <label className={ui.fieldLabel} htmlFor={id}>{label}</label>
      <div className={ui.inputRow}>
        <input
          id={id}
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          className="min-w-0 flex-auto"
          value={text}
          disabled={disabled}
          aria-invalid={error !== null}
          aria-describedby={describedBy}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const parsed = parse(next);
            if (!parsed.ok) {
              setError(parsed.error);
              return;
            }
            setError(null);
            if (parsed.value !== value) onChange(parsed.value);
          }}
        />
        {suffix ? <span className={ui.suffix}>{suffix}</span> : null}
      </div>
      {hint ? <p id={`${id}-hint`} className={ui.hint}>{hint}</p> : null}
      {error ? <p id={`${id}-error`} className={ui.error} role="alert">{error}</p> : null}
    </div>
  );
}
