import { useEffect, useState } from "react";
import { Home } from "./components/Home";
import { OwnerScreen } from "./components/OwnerScreen";
import { keyForBill, parseRoute, type OwnerCredential } from "./lib/owner";
import { ui } from "./components/ui";

function goHome() {
  window.location.hash = "#/";
}

export function App() {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const route = parseRoute(hash);
  const routeId = route.kind === "owner" ? route.id : null;
  const routeKey = route.kind === "owner" ? route.key : null;
  // กุญแจจากลิงก์ที่เพิ่งเปิด เก็บไว้ในหน่วยความจำชั่วคราว (แถบที่อยู่จะถูกล้าง)
  // ยังไม่เขียนทับกุญแจล่าสุดในเครื่อง จนกว่าบิลนั้นจะเปิดได้จริง (ดู OwnerScreen)
  const [carried, setCarried] = useState<OwnerCredential | null>(null);

  // ลิงก์ที่มีกุญแจ: ล้างกุญแจออกจากแถบที่อยู่ ลิงก์ที่ไม่ถูกต้องไม่แตะข้อมูลเดิม
  useEffect(() => {
    if (routeId && routeKey) {
      setCarried({ id: routeId, key: routeKey });
      window.history.replaceState(null, "", `#/owner/${routeId}`);
      setHash(window.location.hash);
    }
  }, [routeId, routeKey]);

  if (route.kind === "home") return <Home />;

  if (route.kind === "invalid") {
    return (
      <div className={ui.page}>
        <h1 className={ui.h1}>ลิงก์ไม่ถูกต้อง</h1>
        <p className={ui.error} role="alert">ลิงก์นี้เปิดไม่ได้ ตรวจว่าคัดลอกครบทั้งลิงก์</p>
        <button type="button" className={`${ui.btn.secondary} ${ui.wide}`} onClick={goHome}>กลับหน้าแรก</button>
      </div>
    );
  }

  const carriedKey = carried !== null && carried.id === route.id ? carried.key : null;
  const ownerKey = route.key ?? carriedKey ?? keyForBill(route.id);
  if (!ownerKey) {
    return (
      <div className={ui.page}>
        <h1 className={ui.h1}>ไม่พบกุญแจของบิลนี้บนเครื่องนี้</h1>
        <p className={ui.error} role="alert">
          เปิดลิงก์เจ้าของเต็มที่คุณเก็บไว้ เพื่อจัดการบิลจากเครื่องนี้
        </p>
        <button type="button" className={`${ui.btn.secondary} ${ui.wide}`} onClick={goHome}>กลับหน้าแรก</button>
      </div>
    );
  }

  return <OwnerScreen key={`${route.id}:${ownerKey}`} id={route.id} ownerKey={ownerKey} onExit={goHome} />;
}
