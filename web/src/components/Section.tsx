import type { ReactNode } from "react";
import { ui } from "./ui";

interface Props {
  id: string;
  step: number;
  title: string;
  children: ReactNode;
}

// กรอบหนึ่งหัวข้อของหน้าบิล มี id ให้ปุ่มลัดและข้อความ "ไปที่ช่อง" เลื่อนไปถึง
export function Section({ id, step, title, children }: Props) {
  return (
    <section id={id} className={ui.section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={ui.h2}>
        <span className={ui.step}>{step}</span> {title}
      </h2>
      {children}
    </section>
  );
}
