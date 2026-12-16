import { useEffect, useRef, useState } from "react";
import { ApiError, billApi, type BillResponse } from "./api";
import { adoptSavedIds, clearItemsConfirmed, rememberSavedIds, type Draft, type Preview } from "./draft";

// จัดการบิลหนึ่งใบ: โหลด แก้ บันทึก ยืนยัน และดูยอดล่าสุด
// - คิวเดียว: บันทึกหรือยืนยัน ครั้งละคำขอ รอให้คำขอก่อนหน้าจบก่อนเสมอ
// - คำตอบเก่าไม่ทับการแก้ล่าสุด: ทั้ง preview บันทึก และยืนยัน
// - รหัสสมาชิก/รายการที่เพิ่มใหม่ (tmp_) ได้รหัสถาวรหลังบันทึก และเปลี่ยนในฉบับที่แก้ระหว่างรอ
// - เวอร์ชันชนกัน (409) เก็บข้อความที่กรอกไว้ หยุดบันทึกอัตโนมัติ และให้ผู้ใช้เลือกโหลดใหม่เอง
// - ปิดหน้าแล้วแต่ยังมีการแก้ค้าง ระบบส่งให้จบก่อน ไม่ทิ้งข้อมูล

export type SaveState = "saved" | "pending" | "saving" | "failed" | "conflict";

export interface BillView {
  phase: "loading" | "ready" | "error";
  loadError: string | null;
  draft: Draft | null;
  billStatus: string;
  preview: Preview | null;
  previewError: string | null;
  saveState: SaveState;
  saveError: string | null;
}

export interface BillHandle extends BillView {
  edit: (change: (draft: Draft) => Draft, options?: { money?: boolean }) => void;
  retrySave: () => void;
  reloadLatest: () => void;
  confirmItems: () => void;
  // true เมื่อยังมีการแก้ที่ยังไม่ถึงหลังบ้านครบ (กำลังรอ กำลังส่ง ล้มเหลว หรือชนกัน)
  hasUnsaved: boolean;
}

export const CONFLICT_MESSAGE =
  "มีการแก้บิลนี้จากเครื่องอื่นไปแล้ว ข้อมูลที่คุณกรอกยังอยู่บนหน้านี้ แต่ยังไม่ได้บันทึก กดโหลดฉบับล่าสุดเพื่อดูการแก้ล่าสุด (ข้อมูลที่กรอกไว้จะถูกแทนที่)";

const SAVE_DELAY_MS = 500;
const PREVIEW_DELAY_MS = 300;

const INITIAL: BillView = {
  phase: "loading",
  loadError: null,
  draft: null,
  billStatus: "Draft",
  preview: null,
  previewError: null,
  saveState: "saved",
  saveError: null,
};

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : "เกิดข้อผิดพลาดที่ไม่คาดคิด ลองใหม่อีกครั้ง";
}

// สถานะยืนยันรายการอยู่นอกตัวบิลบนหลังบ้าน จึงรวมกลับเข้า draft ฝั่งหน้าจอเพื่อให้ UI อ่านได้ที่เดียว
// itemsConfirmed อ่านจากชั้นบนของคำตอบเท่านั้น ไม่เคยส่งกลับไปในตัวบิล
function fromServer(res: BillResponse): Draft {
  return { ...res.draft, itemsConfirmed: res.itemsConfirmed };
}

interface Controller {
  load: () => Promise<void>;
  edit: BillHandle["edit"];
  retrySave: () => void;
  reloadLatest: () => void;
  confirmItems: () => void;
  flush: () => void;
  hasUnsaved: () => boolean;
  dispose: () => void;
}

function createController(
  id: string,
  key: string,
  patch: (p: Partial<BillView>) => void,
): Controller {
  let draft: Draft | null = null;
  let version = 0;
  let editSeq = 0; // เพิ่มทุกครั้งที่ผู้ใช้แก้ ใช้ตัดสินว่าคำตอบยังตรงกับฉบับบนหน้าจอหรือไม่
  let dirty = false; // มีการแก้ที่ยังไม่ได้ส่งสำเร็จ
  let busy = false; // มีคำขอบันทึกหรือยืนยันค้างอยู่ (ทีละคำขอ)
  let confirming = false;
  let conflict = false;
  let halted = false; // บันทึกล้มเหลว รอให้ผู้ใช้กดลองใหม่ ไม่วนส่งเอง
  let stopped = false; // หน้าจอปิดแล้ว: ไม่อัปเดต UI แต่ยังส่งการแก้ที่ค้างให้จบ
  let confirmWanted = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewSeq = 0;

  const set = (p: Partial<BillView>) => {
    if (!stopped) patch(p);
  };

  // ทุกครั้งที่ยังไม่มีคำขอค้าง และไม่ชนกันหรือล้มเหลว: ส่งการแก้ก่อน แล้วค่อยยืนยัน
  function pump(): void {
    if (busy || conflict || halted) return;
    if (dirty) {
      void runSave();
      return;
    }
    if (confirmWanted) void runConfirm();
  }

  async function runPreview(): Promise<void> {
    const current = draft;
    if (!current) return;
    const seq = ++previewSeq;
    try {
      const preview = await billApi.preview(id, key, current);
      // คำตอบของฉบับที่ถูกแก้ไปแล้วไม่ใช่ยอดปัจจุบัน จึงทิ้ง
      if (seq === previewSeq) set({ preview, previewError: null });
    } catch (error) {
      if (seq === previewSeq) set({ previewError: messageOf(error) });
    }
  }

  function schedulePreview(): void {
    previewSeq += 1; // ทำให้ preview ที่ยังค้างอยู่ใช้ไม่ได้
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => void runPreview(), PREVIEW_DELAY_MS);
  }

  function enterConflict(): void {
    conflict = true;
    confirmWanted = false;
    set({ saveState: "conflict", saveError: CONFLICT_MESSAGE });
  }

  async function runSave(): Promise<void> {
    const sent = draft;
    if (!sent || busy || conflict) return;
    busy = true;
    halted = false;
    const seq = editSeq;
    set({ saveState: "saving", saveError: null });
    try {
      const res = await billApi.save(id, key, version, sent);
      busy = false;
      version = res.version;
      const saved = fromServer(res);
      if (seq === editSeq) {
        // ไม่มีการแก้ระหว่างส่ง รับฉบับจากหลังบ้านได้เลย (รวมรหัสถาวร)
        dirty = false;
        rememberSavedIds(sent, saved);
        draft = saved;
        previewSeq += 1;
        set({
          draft,
          billStatus: res.status,
          ...(res.preview ? { preview: res.preview, previewError: null } : {}),
          saveState: "saved",
        });
      } else {
        // มีการแก้ระหว่างส่ง คงฉบับที่กรอกอยู่ เปลี่ยนแค่รหัสใหม่ที่หลังบ้านให้มา
        draft = adoptSavedIds(draft ?? sent, sent, saved);
        set({ draft, billStatus: res.status, saveState: "pending" });
      }
      pump();
    } catch (error) {
      busy = false;
      if (error instanceof ApiError && error.kind === "conflict") {
        enterConflict();
        return;
      }
      halted = true;
      set({ saveState: "failed", saveError: messageOf(error) });
    }
  }

  // ยืนยันรายการด้วย version ล่าสุดของฉบับที่บันทึกแล้วเท่านั้น (ไม่มี dirty)
  async function runConfirm(): Promise<void> {
    if (busy || conflict || dirty) return;
    confirmWanted = false;
    busy = true;
    confirming = true;
    const seq = editSeq;
    set({ saveState: "saving", saveError: null });
    try {
      const res = await billApi.confirmItems(id, key, version);
      busy = false;
      confirming = false;
      version = res.version;
      if (seq === editSeq) {
        draft = fromServer(res);
        previewSeq += 1;
        set({
          draft,
          billStatus: res.status,
          ...(res.preview ? { preview: res.preview, previewError: null } : {}),
          saveState: "saved",
          saveError: null,
        });
      } else {
        // ผู้ใช้แก้ระหว่างรอยืนยัน: ไม่เขียนทับฉบับที่แก้ค้างอยู่ ส่งการแก้ก่อนแล้วค่อยยืนยันใหม่
        set({ saveState: "pending" });
      }
      pump();
    } catch (error) {
      busy = false;
      confirming = false;
      if (error instanceof ApiError && error.kind === "conflict") {
        enterConflict();
        return;
      }
      // ข้อมูลไม่ผ่านการยืนยัน (422) ไม่ให้กดซ้ำเอง ส่วนปัญหาการเชื่อมต่อให้ลองใหม่ได้
      confirmWanted = !(error instanceof ApiError && error.kind === "invalid");
      halted = true;
      set({ saveState: "failed", saveError: messageOf(error) });
    }
  }

  function scheduleSave(): void {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(pump, SAVE_DELAY_MS);
  }

  async function load(): Promise<void> {
    try {
      const res = await billApi.get(id, key);
      if (stopped) return;
      draft = fromServer(res);
      version = res.version;
      set({
        phase: "ready",
        loadError: null,
        draft,
        billStatus: res.status,
        preview: res.preview,
        saveState: "saved",
      });
      void runPreview();
    } catch (error) {
      set({ phase: "error", loadError: messageOf(error) });
    }
  }

  function edit(change: (d: Draft) => Draft, options?: { money?: boolean }): void {
    if (!draft) return;
    let next = change(draft);
    if (options?.money) {
      next = clearItemsConfirmed(next);
      // การแก้ยอดหลังกดยืนยันทำให้คำขอยืนยันที่ค้างอยู่ไม่ถูกต้องอีกต่อไป
      confirmWanted = false;
    }
    if (next === draft) return;
    draft = next;
    editSeq += 1;
    dirty = true;
    halted = false;
    // หลังแก้เงิน ไม่แสดงยอดเก่าระหว่างรอคำนวณใหม่ (ตามแผน ข้อ 2)
    const staleMoney = options?.money ? { preview: null, previewError: null } : {};
    set({ draft: next, saveState: conflict ? "conflict" : "pending", ...staleMoney });
    if (!conflict) scheduleSave();
    schedulePreview();
  }

  function flushNow(): void {
    clearTimeout(saveTimer);
    halted = false;
    pump();
  }

  return {
    load,
    edit,
    retrySave() {
      if (!conflict) flushNow();
    },
    async reloadLatest() {
      if (busy) return;
      try {
        const res = await billApi.get(id, key);
        if (stopped) return;
        conflict = false;
        dirty = false;
        halted = false;
        confirmWanted = false;
        editSeq += 1;
        draft = fromServer(res);
        version = res.version;
        previewSeq += 1;
        set({
          draft,
          billStatus: res.status,
          preview: res.preview,
          previewError: null,
          saveState: "saved",
          saveError: null,
        });
        void runPreview();
      } catch (error) {
        set({ saveError: messageOf(error) });
      }
    },
    confirmItems() {
      if (!draft || conflict || confirming || draft.itemsConfirmed) return;
      confirmWanted = true;
      halted = false;
      clearTimeout(saveTimer);
      pump();
    },
    flush: flushNow,
    hasUnsaved: () => dirty || busy,
    dispose() {
      stopped = true;
      clearTimeout(previewTimer);
      // ไม่ทิ้งการแก้ที่ยังไม่ถึงหลังบ้าน: ส่งให้จบแม้หน้าจอปิดไปแล้ว
      if (dirty || confirmWanted) {
        clearTimeout(saveTimer);
        halted = false;
        pump();
      }
    },
  };
}

export function useBill(id: string, key: string): BillHandle {
  const [view, setView] = useState<BillView>(INITIAL);
  const controllerRef = useRef<Controller | null>(null);

  useEffect(() => {
    setView(INITIAL);
    const controller = createController(id, key, (p) => setView((prev) => ({ ...prev, ...p })));
    controllerRef.current = controller;
    void controller.load();

    const onVisibility = () => {
      if (document.visibilityState === "hidden") controller.flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (controller.hasUnsaved()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      controller.dispose();
      controllerRef.current = null;
    };
  }, [id, key]);

  return {
    ...view,
    hasUnsaved: view.saveState !== "saved",
    edit: (change, options) => controllerRef.current?.edit(change, options),
    retrySave: () => controllerRef.current?.retrySave(),
    reloadLatest: () => controllerRef.current?.reloadLatest(),
    confirmItems: () => controllerRef.current?.confirmItems(),
  };
}
