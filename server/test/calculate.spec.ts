import { calculate, CalcResult } from '../src/calculation/calculate';
import { Draft, OWNER_ID, Item, Member } from '../src/bills/draft.types';
import { CASES, Case, baht } from './cases36';

const toBaht = (satang: number) => Number((satang / 100).toFixed(2));

function sharesMap(r: CalcResult): Record<string, number> {
  const m: Record<string, number> = {};
  for (const s of r.shares) m[s.memberId] = toBaht(s.amountSatang);
  return m;
}

function check(c: Case, r: CalcResult) {
  const blocking = r.issues.filter((i) => i.blocking);
  if (c.pass) {
    expect(blocking.map((i) => i.code)).toEqual([]);
    const got = sharesMap(r);
    const want: Record<string, number> = {};
    for (const [k, v] of Object.entries(c.expect)) want[k === 'อ' ? OWNER_ID : k] = v;
    for (const [id, amount] of Object.entries(want)) expect([id, got[id] ?? 0]).toEqual([id, amount]);
    for (const [id, amount] of Object.entries(got)) if (!(id in want)) expect([id, amount]).toEqual([id, 0]);
  } else {
    // Blocked: the plan's reason code must be present, not just "some problem".
    expect(blocking.length).toBeGreaterThan(0);
    expect(blocking.map((i) => i.code)).toContain(c.reason);
  }
  if (c.diffBaht !== undefined && r.differenceSatang !== null) {
    expect(toBaht(r.differenceSatang)).toBe(c.diffBaht);
  }
  if (c.surplus !== undefined) expect(toBaht(r.ownerSurplusSatang)).toBe(c.surplus);
  // A discount problem must never also show as a rounding problem.
  if (!c.pass) expect(blocking.map((i) => i.code)).not.toContain('internal.ownerRounding');
}

// Sort arrays so only the content is compared, not the input order.
function normalize(r: CalcResult): unknown {
  const issues = r.issues.map((i) => ({ code: i.code, blocking: i.blocking, message: i.message })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const shares = r.shares
    .map((s) => ({ ...s, lines: [...s.lines].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) }))
    .sort((a, b) => a.memberId.localeCompare(b.memberId));
  return { ...r, issues, shares };
}

// Same bill with members and items in reverse order: result must not change.
function reversed(d: Draft): Draft {
  return {
    ...d,
    members: [...d.members].reverse() as Member[],
    items: [...d.items].reverse() as Item[],
    selectedIds: [...d.selectedIds].reverse(),
  };
}

describe('36 worked examples from plan.md', () => {
  for (const c of CASES) {
    it(`case ${c.no}: ${c.title} (${c.pass ? 'pass' : 'blocked'})`, () => {
      const d = c.build();
      const first = calculate(d);
      check(c, first);
      // repeat: identical output
      expect(calculate(d)).toEqual(first);
      // reversed order: same numbers (array order and member-index fields may differ)
      expect(normalize(calculate(reversed(d)))).toEqual(normalize(first));
    });
  }
});

describe('performance', () => {
  it('50 items across 10 members finishes under 500 ms', () => {
    const members: Member[] = [{ id: OWNER_ID, name: 'อ' }];
    for (let i = 1; i < 10; i++) members.push({ id: `m${i}`, name: `m${i}` });
    const items: Item[] = [];
    for (let i = 0; i < 50; i++) {
      items.push({
        id: `i${i}`,
        name: `item ${i}`,
        quantity: 1 + (i % 3),
        unitSatang: baht(10 + (i % 17)) + 33,
        discount: { enabled: i % 5 === 0, unit: 'bps', value: 500 },
        memberIds: members.slice(0, 1 + (i % 10)).map((m) => m.id),
      });
    }
    const d: Draft = {
      title: 'big',
      shop: '',
      date: null,
      note: '',
      receipt: null,
      netSatang: null,
      items,
      members,
      mode: 'item',
      selectedIds: [],
      charges: {
        discount: { enabled: true, unit: 'bps', value: 300, allocation: 'proportional' },
        service: { enabled: true, unit: 'bps', value: 1000, allocation: 'proportional' },
        vat: { enabled: true, unit: 'bps', value: 700, allocation: 'equal' },
        tip: { enabled: true, unit: 'satang', value: 5000, allocation: 'proportional' },
      },
    };
    const t0 = Date.now();
    const r = calculate(d);
    const ms = Date.now() - t0;
    expect(ms).toBeLessThan(500);
    expect(r.shares.length).toBe(10);
  });
});
