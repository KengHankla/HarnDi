// Small helpers shared by the draft validator and the API envelope checks.
import { ApiError, ValidationIssue } from './api-error';

export type Obj = Record<string, unknown>;

export class Issues {
  readonly list: ValidationIssue[] = [];
  add(field: string, code: string, message: string): void {
    this.list.push({ field, code, message });
  }
  throwIfAny(): void {
    if (this.list.length > 0) {
      throw new ApiError(422, 'validation_failed', 'ข้อมูลยังไม่ถูกต้อง', { issues: this.list });
    }
  }
}

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function checkKeys(o: Obj, allowed: readonly string[], path: string, issues: Issues): void {
  for (const k of Object.keys(o)) {
    if (!allowed.includes(k)) issues.add(`${path}${k}`, 'unknown_field', `ไม่รู้จักช่อง ${k}`);
  }
}

export function cleanText(v: unknown, path: string, max: number, issues: Issues, required: boolean): string {
  if (typeof v !== 'string') {
    issues.add(path, 'type', 'ต้องเป็นข้อความ');
    return '';
  }
  const s = v.normalize('NFC').trim();
  if (required && s.length === 0) issues.add(path, 'required', 'ห้ามว่าง');
  if ([...s].length > max) issues.add(path, 'too_long', `ยาวได้ไม่เกิน ${max} ตัวอักษร`);
  return s;
}

export function cleanInt(v: unknown, path: string, min: number, max: number, issues: Issues): number {
  if (typeof v !== 'number' || !Number.isInteger(v)) {
    issues.add(path, 'type', 'ต้องเป็นจำนวนเต็ม');
    return 0;
  }
  if (v < min || v > max) issues.add(path, 'range', `ต้องอยู่ระหว่าง ${min} ถึง ${max}`);
  return v;
}
