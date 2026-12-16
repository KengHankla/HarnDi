// SQLite storage for bills. Only the SHA-256 hash of the owner key is stored.
// Every write is a compare-and-set on `version`, so two tabs cannot overwrite each other.
import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { randomBytes } from 'crypto';
import { OnModuleDestroy } from '@nestjs/common';
import { Draft } from './draft.types';

export interface BillRow {
  id: string;
  ownerKeyHash: string;
  status: 'Draft';
  version: number;
  draft: Draft;
  itemsConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

interface Raw {
  id: string;
  owner_key_hash: string;
  status: 'Draft';
  version: number;
  draft_json: string;
  items_confirmed: number;
  created_at: string;
  updated_at: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  owner_key_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  version INTEGER NOT NULL,
  draft_json TEXT NOT NULL,
  items_confirmed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`;

export class BillStore implements OnModuleDestroy {
  private readonly db: Database.Database;

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(SCHEMA);
  }

  onModuleDestroy(): void {
    this.db.close();
  }

  private toRow(r: Raw): BillRow {
    return {
      id: r.id,
      ownerKeyHash: r.owner_key_hash,
      status: r.status,
      version: r.version,
      draft: JSON.parse(r.draft_json) as Draft,
      itemsConfirmed: r.items_confirmed === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  findById(id: string): BillRow | undefined {
    const r = this.db.prepare('SELECT * FROM bills WHERE id = ?').get(id) as Raw | undefined;
    return r ? this.toRow(r) : undefined;
  }

  findByKeyHash(hash: string): BillRow | undefined {
    const r = this.db.prepare('SELECT * FROM bills WHERE owner_key_hash = ?').get(hash) as Raw | undefined;
    return r ? this.toRow(r) : undefined;
  }

  // Throws a SQLITE_CONSTRAINT_UNIQUE error if the key hash already has a bill.
  insert(hash: string, draft: Draft): BillRow {
    const id = `bill_${randomBytes(12).toString('base64url')}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO bills (id, owner_key_hash, status, version, draft_json, items_confirmed, created_at, updated_at) VALUES (?, ?, ?, 1, ?, 0, ?, ?)',
      )
      .run(id, hash, 'Draft', JSON.stringify(draft), now, now);
    return this.findById(id) as BillRow;
  }

  // Returns the new row, or null when `expectedVersion` is stale.
  updateIfVersion(id: string, expectedVersion: number, draft: Draft, itemsConfirmed: boolean): BillRow | null {
    const r = this.db
      .prepare(
        'UPDATE bills SET draft_json = ?, items_confirmed = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?',
      )
      .run(JSON.stringify(draft), itemsConfirmed ? 1 : 0, new Date().toISOString(), id, expectedVersion);
    return r.changes === 1 ? this.findById(id) ?? null : null;
  }

  confirmItemsIfVersion(id: string, expectedVersion: number): BillRow | null {
    const r = this.db
      .prepare('UPDATE bills SET items_confirmed = 1, version = version + 1, updated_at = ? WHERE id = ? AND version = ?')
      .run(new Date().toISOString(), id, expectedVersion);
    return r.changes === 1 ? this.findById(id) ?? null : null;
  }
}
