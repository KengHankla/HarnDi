// API tests with supertest against a temporary SQLite file. Fake data only.
import { randomBytes } from 'crypto';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApp } from '../src/app';

const off = { enabled: false, unit: 'satang', value: null };
const rule = (enabled = false) => ({ enabled, unit: 'bps', value: enabled ? 1000 : null, allocation: 'proportional' });

const pngOf = (bytes: number) => {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, Buffer.alloc(Math.max(0, bytes - sig.length), 1)]);
};

function baseDraft() {
  return {
    title: 'ทดสอบ',
    shop: '',
    date: '2026-12-16',
    note: '',
    receipt: null,
    netSatang: null,
    items: [
      { id: 'tmp_1', name: 'ข้าว', quantity: 1, unitSatang: 10000, discount: off, memberIds: ['owner', 'tmp_m1'] },
    ],
    members: [
      { id: 'owner', name: 'เจ้าของ' },
      { id: 'tmp_m1', name: 'ก' },
    ],
    mode: 'item',
    selectedIds: [],
    charges: { discount: rule(), service: rule(), vat: rule(), tip: rule() },
  };
}

// Clone the saved draft for editing, the way the front end would.
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('HarnDi API', () => {
  let dir: string;
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  const key = () => randomBytes(32).toString('hex');
  const bearer = (k: string) => ({ Authorization: `Bearer ${k}` });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'harndi-test-'));
    app = await createApp({ dbPath: join(dir, 'test.sqlite'), rateLimitPerMinute: 100000 });
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  async function createBill(k: string, body?: unknown) {
    const res = await http.post('/api/bills').set(bearer(k)).send(body ?? {});
    expect(res.status).toBe(201);
    return res.body as { id: string; version: number; draft: ReturnType<typeof baseDraft> };
  }

  // Fresh bill with the saved draft, so ids are real server ids.
  async function freshBill() {
    const k = key();
    const created = await createBill(k, { draft: baseDraft() });
    return { k, id: created.id, view: (await http.get(`/api/bills/${created.id}`).set(bearer(k))).body };
  }

  describe('create (US-01, US-18)', () => {
    it('refuses without a key or with a malformed key (401)', async () => {
      expect((await http.post('/api/bills').send({})).status).toBe(401);
      expect((await http.post('/api/bills').set('Authorization', 'Bearer abc').send({})).status).toBe(401);
    });

    it('creates a Draft with version 1 and no-store header', async () => {
      const k = key();
      const res = await http.post('/api/bills').set(bearer(k)).send({});
      expect(res.status).toBe(201);
      expect(res.body.status).toBe('Draft');
      expect(res.body.version).toBe(1);
      expect(res.body.itemsConfirmed).toBe(false);
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('same key again returns the same bill and never overwrites it (no duplicate)', async () => {
      const k = key();
      const first = await http.post('/api/bills').set(bearer(k)).send({ draft: baseDraft() });
      const again = await http.post('/api/bills').set(bearer(k)).send({ draft: { ...baseDraft(), title: 'ทับ' } });
      expect(first.status).toBe(201);
      expect(again.status).toBe(200);
      expect(again.body.id).toBe(first.body.id);
      expect(again.body.draft.title).toBe('ทดสอบ');
    });
  });

  describe('owner access (US-18)', () => {
    it('no key → 401, bill id alone is not enough', async () => {
      const b = await createBill(key());
      expect((await http.get(`/api/bills/${b.id}`)).status).toBe(401);
    });

    it('wrong key → 403; unknown bill → 404; owner key → 200', async () => {
      const owner = key();
      const b = await createBill(owner);
      expect((await http.get(`/api/bills/${b.id}`).set(bearer(key()))).status).toBe(403);
      expect((await http.get('/api/bills/bill_nope').set(bearer(owner))).status).toBe(404);
      expect((await http.get(`/api/bills/${b.id}`).set(bearer(owner))).status).toBe(200);
    });

    it('does not show the key or its hash in the response', async () => {
      const owner = key();
      const b = await createBill(owner);
      const text = JSON.stringify((await http.get(`/api/bills/${b.id}`).set(bearer(owner))).body);
      expect(text).not.toContain(owner);
    });
  });

  describe('save with version check (duplicate save, two tabs)', () => {
    it('stale version → 409 with current version', async () => {
      const { k, id } = await freshBill();
      const ok = await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: 1, draft: baseDraft() });
      expect(ok.status).toBe(200);
      const stale = await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: 1, draft: baseDraft() });
      expect(stale.status).toBe(409);
      expect(stale.body.currentVersion).toBe(2);
    });

    it('duplicate save of the same version: second one is refused, saved once', async () => {
      const { k, id, view } = await freshBill();
      const body = { version: view.version, draft: { ...clone(view.draft), note: 'หนึ่งครั้ง' } };
      const a = await http.put(`/api/bills/${id}`).set(bearer(k)).send(body);
      const b = await http.put(`/api/bills/${id}`).set(bearer(k)).send(body);
      expect(a.status).toBe(200);
      expect(b.status).toBe(409);
      expect(a.body.version).toBe(view.version + 1);
    });

    it('two tabs: the second save is refused and nothing is overwritten', async () => {
      const { k, id, view } = await freshBill();
      const tabA = { version: view.version, draft: { ...clone(view.draft), note: 'จากแท็บ A' } };
      const tabB = { version: view.version, draft: { ...clone(view.draft), note: 'จากแท็บ B' } };
      expect((await http.put(`/api/bills/${id}`).set(bearer(k)).send(tabA)).status).toBe(200);
      const b = await http.put(`/api/bills/${id}`).set(bearer(k)).send(tabB);
      expect(b.status).toBe(409);
      expect((await http.get(`/api/bills/${id}`).set(bearer(k))).body.draft.note).toBe('จากแท็บ A');
    });

    it('client-sent itemsConfirmed is refused (422)', async () => {
      const { k, id, view } = await freshBill();
      const res = await http
        .put(`/api/bills/${id}`)
        .set(bearer(k))
        .send({ version: view.version, draft: { ...clone(view.draft), itemsConfirmed: true } });
      expect(res.status).toBe(422);
      expect(res.body.issues[0].field).toBe('itemsConfirmed');
    });
  });

  describe('receipt picture (US-03)', () => {
    const save = (k: string, id: string, receipt: string | null) =>
      http
        .put(`/api/bills/${id}`)
        .set(bearer(k))
        .send({ version: 1, draft: { ...baseDraft(), receipt } });

    it('rejects a non-image data URL', async () => {
      const { k, id } = await freshBill();
      const res = await save(k, id, 'data:text/plain;base64,aGVsbG8=');
      expect(res.status).toBe(422);
      expect(res.body.issues[0].field).toBe('receipt');
    });

    it('rejects a GIF', async () => {
      const { k, id } = await freshBill();
      expect((await save(k, id, 'data:image/gif;base64,R0lGODlhAQABAAAAACw=')).status).toBe(422);
    });

    it('rejects a JPEG renamed as PNG (bytes do not match the declared type)', async () => {
      const { k, id } = await freshBill();
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]).toString('base64');
      const res = await save(k, id, `data:image/png;base64,${jpeg}`);
      expect(res.status).toBe(422);
      expect(res.body.issues[0].message).toContain('ไม่ตรง');
    });

    it('rejects a picture over 5 MiB decoded', async () => {
      const { k, id } = await freshBill();
      const big = pngOf(5 * 1024 * 1024 + 1).toString('base64');
      const res = await save(k, id, `data:image/png;base64,${big}`);
      expect(res.status).toBe(422);
      expect(res.body.issues[0].message).toContain('5 MiB');
    });

    it('accepts a small PNG', async () => {
      const { k, id } = await freshBill();
      const res = await save(k, id, `data:image/png;base64,${pngOf(64).toString('base64')}`);
      expect(res.status).toBe(200);
    });

    it('body over the limit → 413', async () => {
      const { k, id } = await freshBill();
      const huge = 'x'.repeat(8 * 1024 * 1024);
      const res = await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: 1, draft: { note: huge } });
      expect(res.status).toBe(413);
    });

    it('malformed JSON → 400', async () => {
      const { k, id } = await freshBill();
      const res = await http
        .put(`/api/bills/${id}`)
        .set(bearer(k))
        .set('Content-Type', 'application/json')
        .send('{"version": 1,');
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('bad_json');
    });
  });

  describe('members (US-04)', () => {
    it('empty name → 422 on that member', async () => {
      const { k, id, view } = await freshBill();
      const d = clone(view.draft);
      d.members[1].name = '   ';
      const res = await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: view.version, draft: d });
      expect(res.status).toBe(422);
      expect(res.body.issues.some((i: { field: string }) => i.field === 'members[1].name')).toBe(true);
    });

    it('duplicate name, case-insensitive → 422', async () => {
      const { k, id, view } = await freshBill();
      const d = clone(view.draft);
      d.members.push({ id: 'tmp_m2', name: 'Ann' }, { id: 'tmp_m3', name: 'ann' });
      const res = await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: view.version, draft: d });
      expect(res.status).toBe(422);
      expect(res.body.issues.some((i: { code: string }) => i.code === 'duplicate_name')).toBe(true);
    });

    it('removed member still referenced by an item → 422, nothing saved', async () => {
      const { k, id, view } = await freshBill();
      const d = clone(view.draft);
      d.members = d.members.filter((m: { id: string }) => m.id === 'owner');
      const res = await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: view.version, draft: d });
      expect(res.status).toBe(422);
      expect(res.body.issues.some((i: { code: string }) => i.code === 'member.unknownReference')).toBe(true);
      expect((await http.get(`/api/bills/${id}`).set(bearer(k))).body.version).toBe(1);
    });

    it('owner only → cannot confirm items (G4)', async () => {
      const { k, id, view } = await freshBill();
      const d = clone(view.draft);
      d.items[0].memberIds = ['owner'];
      d.members = [d.members[0]];
      const pv = await http.post(`/api/bills/${id}/preview`).set(bearer(k)).send({ draft: d });
      expect(pv.status).toBe(200);
      expect(pv.body.canConfirmItems).toBe(false);
      expect(pv.body.issues.some((i: { code: string }) => i.code === 'members.onlyOwner')).toBe(true);
    });
  });

  describe('preview and confirm (US-06, US-05, plan API)', () => {
    it('preview never saves', async () => {
      const { k, id, view } = await freshBill();
      const d = clone(view.draft);
      d.items[0].unitSatang = 20000;
      const pv = await http.post(`/api/bills/${id}/preview`).set(bearer(k)).send({ draft: d });
      expect(pv.status).toBe(200);
      expect(pv.body.calculatedSatang).toBe(20000);
      const after = await http.get(`/api/bills/${id}`).set(bearer(k));
      expect(after.body.version).toBe(1);
      expect(after.body.draft.items[0].unitSatang).toBe(10000);
    });

    it('confirm items, then a money change clears the flag', async () => {
      const { k, id } = await freshBill();
      const c = await http.post(`/api/bills/${id}/confirm-items`).set(bearer(k)).send({ version: 1 });
      expect(c.status).toBe(200);
      expect(c.body.itemsConfirmed).toBe(true);
      expect(c.body.preview.canSplit).toBe(true);

      const d = clone(c.body.draft);
      d.items[0].unitSatang = 30000;
      const saved = await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: c.body.version, draft: d });
      expect(saved.status).toBe(200);
      expect(saved.body.itemsConfirmed).toBe(false);
      expect(saved.body.preview.canSplit).toBe(false);
    });

    it('confirm refused while a blocking issue exists (422)', async () => {
      const { k, id, view } = await freshBill();
      const d = clone(view.draft);
      d.items[0].memberIds = ['owner'];
      d.members = [d.members[0]];
      await http.put(`/api/bills/${id}`).set(bearer(k)).send({ version: 1, draft: d });
      const c = await http.post(`/api/bills/${id}/confirm-items`).set(bearer(k)).send({ version: 2 });
      expect(c.status).toBe(422);
      expect(c.body.error).toBe('items_not_confirmable');
    });

    it('confirm with stale version → 409', async () => {
      const { k, id } = await freshBill();
      const c = await http.post(`/api/bills/${id}/confirm-items`).set(bearer(k)).send({ version: 9 });
      expect(c.status).toBe(409);
    });

    it('preview with a bad body → 422 with field list', async () => {
      const { k, id } = await freshBill();
      const res = await http.post(`/api/bills/${id}/preview`).set(bearer(k)).send({ draft: { ...baseDraft(), mode: 'x' } });
      expect(res.status).toBe(422);
      expect(res.body.issues.some((i: { field: string }) => i.field === 'mode')).toBe(true);
    });
  });

  describe('rate limit (429)', () => {
    it('too many requests from one client → 429', async () => {
      const small = await createApp({ dbPath: join(dir, 'rl.sqlite'), rateLimitPerMinute: 3 });
      await small.init();
      const h = request(small.getHttpServer());
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) statuses.push((await h.get('/api/bills/bill_x').set(bearer(key()))).status);
      expect(statuses).toEqual([404, 404, 404, 429]);
      await small.close();
    });
  });
});
