import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

// หน้าจอทำงานที่ 127.0.0.1:5173 และส่ง /api ไปหลังบ้านที่ 127.0.0.1:HARNDI_API_PORT
// ค่าเริ่มต้น 3101 (พอร์ต 3000 ของเครื่องนี้มีโปรแกรมอื่นใช้อยู่) ต้องตรงกับ PORT ของหลังบ้าน
const apiPort = Number(process.env.HARNDI_API_PORT ?? "3101");
if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) {
  throw new Error(`HARNDI_API_PORT ไม่ถูกต้อง: ${process.env.HARNDI_API_PORT}`);
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false },
    },
  },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
