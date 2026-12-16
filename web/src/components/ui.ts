// class ของ Tailwind ที่ใช้ซ้ำในหลายหน้าจอ ค่าระยะ 1 หน่วย = 4px (ดู --spacing ใน styles.css)
// ปุ่ม ช่องกรอก และ label พื้นฐานอยู่ใน styles.css แล้ว ไม่ต้องใส่ซ้ำที่นี่

export const ui = {
  page: "mx-auto max-w-[560px] px-3.5 pt-3 pb-12",
  h1: "my-2 text-[1.4rem] font-bold",
  h2: "mt-0 mb-2 text-[1.1rem] font-bold",
  hint: "mt-1 mb-2 text-[0.92rem] text-muted",
  error: "my-1.5 text-[0.95rem] text-bad",
  empty: "text-muted italic",
  lead: "text-muted",
  status: "text-[0.95rem]",
  field: "my-2.5 grid gap-1",
  fieldLabel: "text-[0.95rem] font-semibold",
  inputRow: "flex items-stretch gap-2",
  suffix: "self-center whitespace-nowrap text-muted",
  // เดิมใช้ @media (max-width: 360px) ซึ่งรวม 360 จึงเขียนแบบเดียวกันตรงตัว
  row2: "grid grid-cols-2 gap-2.5 [@media(max-width:360px)]:grid-cols-1",
  wide: "my-2 w-full",
  btn: {
    primary: "bg-brand text-brand-ink",
    secondary: "bg-chip text-ink border-[#c7cfdc]",
    danger: "border-[#e6b3ad] bg-white text-bad",
    link: "min-h-8 border-0 bg-transparent px-0.5 py-1 font-medium text-[#1d4ed8] underline",
  },
  section: "my-3 scroll-mt-[64px] rounded-[14px] border border-line bg-paper p-3.5",
  step: "inline-grid h-[1.7em] w-[1.7em] place-items-center rounded-full bg-brand text-[0.85rem] text-brand-ink",
  banner: "my-2.5 rounded-xl bg-warn-bg px-3 py-2.5 text-warn-ink",
  bannerWarn: "[&_p]:mt-0 [&_p]:mb-2",
  list: "m-0 list-none p-0",
  check: "flex min-h-11 items-center gap-2",
  checkInput: "size-[22px] shrink-0",
  fieldset: "my-2.5 min-w-0 rounded-[10px] border border-line px-2.5 pt-2 pb-2.5",
  legend: "px-1 font-semibold",
  // ขอบของการ์ดเลือกสีเดียวต่อกรณี: ปกติใช้ cardOk, มีคำเตือนใช้ cardWarn
  card: "my-2.5 list-none rounded-xl border p-2.5",
  cardOk: "border-line",
  cardWarn: "border-[#e6b3ad] bg-[#fff8f7]",
  cardHead: "flex items-center justify-between",
  cardIndex: "m-0 font-semibold",
  compare: "my-1.5 font-semibold",
  ok: "text-ok",
  bad: "text-bad",
} as const;
