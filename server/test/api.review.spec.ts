// Review fixes at the API level: tmp_ id mapping in preview/save, itemsConfirmed handling,
// and confirm-items with the latest version. Fake data, in-memory database (HARNDI_DB=:memory:).
import { randomBytes } from 'crypto';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApp } from '../src/app';

const off = { enabled: false, unit: 'satang', value: null };
const noRule = { enabled: false, unit: 'bps', value: null, allocation: 'proportional' };

function draftWith(price: number, receipt: number | null, extra: Record<string, unknown> = {}) {
  return {
    title: 'ทดสอบ',
    shop: '',
    date: '2026-12-16',
    note: '',
    receipt: null,
    netSatang: receipt,
    items: [{ id: 'tmp_1', name: 'ข้าว', quantity: 1, unitSatang: price, discount: off, memberIds: ['owner', 'tmp_m1'] }],
    members: [
      { id: 'owner', name: 'เจ้าของ' },
      { id: 'tmp_m1', name: 'ก' },
    ],
    mode: 'item',
    selectedIds: [],
    charges: { discount: noRule, service: noRule, vat: noRule, tip: noRule },
    ...extra,
  };
}

describe('review fixes: API', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const key = () => randomBytes(32).toString('hex');
  const bearer = (k: string) => ({ Authorization: `Bearer ${k}` });

  beforeAll(async () => {
    app = await createApp({ dbPath: ':memory:', rateLimitPerMinute: 100000 });
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app.close();
  });

  async function newBill(k: string) {
    const res = await http.post('/api/bills').set(bearer(k));
    expect(res.status).toBe(201);
    return res.body as { id: string; version: number; itemsConfirmed: boolean };
  }

  it('preview maps new tmp_ ids to the ids the server will keep, and does not save', async () => {
    const k = key();
    const bill = await newBill(k);
    const res = await http
      .post(`/api/bills/${bill.id}/preview`)
      .set(bearer(k))
      .send({ draft: draftWith(10000, null) });
    expect(res.status).toBe(200);
    const map = res.body.idMap as Record<string, string>;
    expect(map.tmp_m1).toMatch(/^m_/);
    expect(map.tmp_1).toMatch(/^i_/);
    const share = res.body.shares.find((s: { memberId: string }) => s.memberId === map.tmp_m1);
    expect(share).toBeDefined();
    // Nothing saved: version is unchanged.
    const after = await http.get(`/api/bills/${bill.id}`).set(bearer(k));
    expect(after.body.version).toBe(1);
    expect(after.body.draft.members.map((m: { id: string }) => m.id)).toEqual(['owner']);
  });

  it('save returns the same mapping, and the saved draft uses the mapped ids', async () => {
    const k = key();
    const bill = await newBill(k);
    const res = await http.put(`/api/bills/${bill.id}`).set(bearer(k)).send({ version: 1, draft: draftWith(10000, null) });
    expect(res.status).toBe(200);
    const map = res.body.idMap as Record<string, string>;
    expect(res.body.draft.members.map((m: { id: string }) => m.id)).toContain(map.tmp_m1);
    expect(res.body.draft.items[0].memberIds).toContain(map.tmp_m1);
  });

  it('itemsConfirmed in the draft body is refused (422); it is read only from the top level', async () => {
    const k = key();
    const bill = await newBill(k);
    const res = await http
      .put(`/api/bills/${bill.id}`)
      .set(bearer(k))
      .send({ version: 1, draft: { ...draftWith(10000, null), itemsConfirmed: true } });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('validation_failed');
    const got = await http.get(`/api/bills/${bill.id}`).set(bearer(k));
    expect(got.body.itemsConfirmed).toBe(false);
    expect(got.body.draft.itemsConfirmed).toBeUndefined();
  });

  it('zero bill with receipt 0.50 is blocked in preview and in confirm-items, with the reason', async () => {
    const k = key();
    const bill = await newBill(k);
    const saved = await http.put(`/api/bills/${bill.id}`).set(bearer(k)).send({ version: 1, draft: draftWith(0, 50) });
    expect(saved.status).toBe(200);

    const pv = await http.get(`/api/bills/${bill.id}`).set(bearer(k));
    expect(pv.body.preview.canSplit).toBe(false);
    expect(pv.body.preview.issues.map((i: { code: string }) => i.code)).toContain('total.notPositive');

    const confirm = await http.post(`/api/bills/${bill.id}/confirm-items`).set(bearer(k)).send({ version: 2 });
    expect(confirm.status).toBe(422);
    expect(confirm.body.error).toBe('items_not_confirmable');
    expect(confirm.body.issues.map((i: { code: string }) => i.code)).toContain('total.notPositive');
  });

  it('confirm-items with the latest version works; changing money resets it; stale version gives 409', async () => {
    const k = key();
    const bill = await newBill(k);
    const saved = await http.put(`/api/bills/${bill.id}`).set(bearer(k)).send({ version: 1, draft: draftWith(10000, null) });
    expect(saved.status).toBe(200);

    const stale = await http.post(`/api/bills/${bill.id}/confirm-items`).set(bearer(k)).send({ version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.currentVersion).toBe(2);

    const ok = await http.post(`/api/bills/${bill.id}/confirm-items`).set(bearer(k)).send({ version: 2 });
    expect(ok.status).toBe(200);
    expect(ok.body.itemsConfirmed).toBe(true);
    expect(ok.body.preview.canSplit).toBe(true);

    const changed = await http
      .put(`/api/bills/${bill.id}`)
      .set(bearer(k))
      .send({ version: 3, draft: draftWith(20000, null) });
    expect(changed.status).toBe(200);
    expect(changed.body.itemsConfirmed).toBe(false);
  });

  it('confirm-items without a version is refused with 422', async () => {
    const k = key();
    const bill = await newBill(k);
    const res = await http.post(`/api/bills/${bill.id}/confirm-items`).set(bearer(k)).send({});
    expect(res.status).toBe(422);
  });

  it('the owner key check still applies to preview and confirm-items (401, 403, 404)', async () => {
    const k = key();
    const bill = await newBill(k);
    const body = { draft: draftWith(10000, null) };
    expect((await http.post(`/api/bills/${bill.id}/preview`).send(body)).status).toBe(401);
    expect((await http.post(`/api/bills/${bill.id}/preview`).set(bearer(key())).send(body)).status).toBe(403);
    expect((await http.post('/api/bills/bill_missing/preview').set(bearer(k)).send(body)).status).toBe(404);
    expect((await http.post(`/api/bills/${bill.id}/confirm-items`).set(bearer(key())).send({ version: 1 })).status).toBe(403);
  });
});
