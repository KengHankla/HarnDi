// Bill rules for the API: owner-key check, create (idempotent), save with version check,
// preview (never saves) and confirm-items. The server calculates; client totals are not accepted.
import { Inject, Injectable } from '@nestjs/common';
import { timingSafeEqual, createHash } from 'crypto';
import { ApiError } from '../common/api-error';
import { Issues, checkKeys, isObj } from '../common/validate';
import { calculate } from '../calculation/calculate';
import { BillRow, BillStore } from './bill.store';
import { Draft, defaultDraft, moneyKey } from './draft.types';
import { parseDraft, parseDraftWithIds } from './draft.validation';

export const hashKey = (key: string): string => createHash('sha256').update(key).digest('hex');

// Preview and status. canSplit is true only when the items are confirmed on the server
// and the money has not changed since.
function previewOf(draft: Draft, stored: { draft: Draft; itemsConfirmed: boolean } | null) {
  const r = calculate(draft);
  const canSplit = r.canConfirmItems && stored !== null && stored.itemsConfirmed && moneyKey(draft) === moneyKey(stored.draft);
  return { ...r, canSplit };
}

function view(row: BillRow) {
  return {
    id: row.id,
    status: row.status,
    version: row.version,
    itemsConfirmed: row.itemsConfirmed,
    draft: row.draft,
    preview: previewOf(row.draft, row),
  };
}

// Body must be a JSON object with only the listed keys. Returns the object.
function envelope(body: unknown, allowed: string[]): Record<string, unknown> {
  if (!isObj(body)) throw new ApiError(400, 'bad_body', 'ต้องส่งข้อมูลเป็นอ็อบเจกต์ JSON');
  const issues = new Issues();
  checkKeys(body, allowed, '', issues);
  issues.throwIfAny();
  return body;
}

function versionOf(body: Record<string, unknown>): number {
  const v = body.version;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    throw new ApiError(422, 'validation_failed', 'ต้องระบุ version ของบิล', {
      issues: [{ field: 'version', code: 'type', message: 'ต้องเป็นจำนวนเต็มตั้งแต่ 1' }],
    });
  }
  return v;
}

@Injectable()
export class BillsService {
  constructor(@Inject(BillStore) private readonly store: BillStore) {}

  // Same key again returns the existing bill and never overwrites it.
  create(key: string, body: unknown): { bill: ReturnType<typeof view>; created: boolean } {
    const hash = hashKey(key);
    const existing = this.store.findByKeyHash(hash);
    if (existing) return { bill: view(existing), created: false };

    let draft: Draft = defaultDraft();
    if (body !== undefined && body !== null) {
      const b = envelope(body, ['draft']);
      if (b.draft !== undefined) draft = parseDraft(b.draft, defaultDraft());
    }
    try {
      return { bill: view(this.store.insert(hash, draft)), created: true };
    } catch (err) {
      if ((err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
        const again = this.store.findByKeyHash(hash);
        if (again) return { bill: view(again), created: false };
      }
      throw err;
    }
  }

  // Owner check: bill id alone grants nothing. 404 unknown bill, 403 wrong key.
  private owned(id: string, key: string): BillRow {
    const row = this.store.findById(id);
    if (!row) throw new ApiError(404, 'not_found', 'ไม่พบบิลนี้');
    const given = Buffer.from(hashKey(key), 'hex');
    const expected = Buffer.from(row.ownerKeyHash, 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new ApiError(403, 'forbidden', 'รหัสนี้ไม่ใช่เจ้าของบิลนี้');
    }
    return row;
  }

  get(id: string, key: string) {
    return view(this.owned(id, key));
  }

  update(id: string, key: string, body: unknown) {
    const b = envelope(body, ['version', 'draft']);
    const version = versionOf(b);
    const row = this.owned(id, key);
    if (version !== row.version) throw this.conflict(row.version);
    const { draft, tmpIds } = parseDraftWithIds(b.draft, row.draft);
    const confirmed = moneyKey(draft) === moneyKey(row.draft) ? row.itemsConfirmed : false;
    const next = this.store.updateIfVersion(id, version, draft, confirmed);
    if (!next) throw this.conflict(this.store.findById(id)?.version ?? row.version);
    return { ...view(next), idMap: tmpIds };
  }

  // Preview: calculates and returns, never saves. Uses the body's draft.
  // idMap maps each new tmp_ id from the body to the id the server will keep on save.
  preview(id: string, key: string, body: unknown) {
    const b = envelope(body, ['draft']);
    const row = this.owned(id, key);
    const { draft, tmpIds } = parseDraftWithIds(b.draft, row.draft);
    return { ...previewOf(draft, row), idMap: tmpIds };
  }

  // Confirm items: only when the saved draft has no blocking issue.
  confirmItems(id: string, key: string, body: unknown) {
    const b = envelope(body, ['version']);
    const version = versionOf(b);
    const row = this.owned(id, key);
    if (version !== row.version) throw this.conflict(row.version);
    const r = calculate(row.draft);
    if (!r.canConfirmItems) {
      throw new ApiError(422, 'items_not_confirmable', 'ยังยืนยันรายการไม่ได้ ต้องแก้ข้อผิดพลาดก่อน', {
        issues: r.issues.filter((i) => i.blocking),
      });
    }
    const next = this.store.confirmItemsIfVersion(id, version);
    if (!next) throw this.conflict(this.store.findById(id)?.version ?? row.version);
    return view(next);
  }

  private conflict(currentVersion: number): ApiError {
    return new ApiError(409, 'version_conflict', 'บิลนี้ถูกแก้จากที่อื่นแล้ว กรุณาโหลดใหม่ก่อนบันทึก', {
      currentVersion,
    });
  }
}
