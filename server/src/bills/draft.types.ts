// Shapes shared by the validator, the calculator and the API.
// Money is always integer satang (100 satang = 1 baht).
// Percent values are basis points (100 bps = 1%).

export const OWNER_ID = 'owner';

export type Unit = 'satang' | 'bps';
export type Allocation = 'proportional' | 'equal';
export type SplitMode = 'item' | 'equal';

export interface Adjust {
  enabled: boolean;
  unit: Unit;
  value: number | null; // null = empty, which is different from 0
}

export interface ChargeRule extends Adjust {
  allocation: Allocation;
}

export interface Charges {
  discount: ChargeRule;
  service: ChargeRule;
  vat: ChargeRule;
  tip: ChargeRule;
}

export interface Member {
  id: string;
  name: string;
}

export interface Item {
  id: string;
  name: string;
  quantity: number | null;
  unitSatang: number | null;
  discount: Adjust; // item discount: no allocation, always goes to the people who eat the item
  memberIds: string[];
}

export interface Draft {
  title: string;
  shop: string;
  date: string | null;
  note: string;
  receipt: string | null; // data URL of a PNG/JPEG, or null
  netSatang: number | null; // total printed on the receipt
  items: Item[];
  members: Member[];
  mode: SplitMode;
  selectedIds: string[];
  charges: Charges;
}

export function defaultDraft(): Draft {
  const off = (allocation: Allocation = 'proportional'): ChargeRule => ({
    enabled: false,
    unit: 'satang',
    value: null,
    allocation,
  });
  return {
    title: '',
    shop: '',
    date: null,
    note: '',
    receipt: null,
    netSatang: null,
    items: [],
    members: [{ id: OWNER_ID, name: 'เจ้าของ' }],
    mode: 'item',
    selectedIds: [],
    charges: {
      discount: off(),
      service: off(),
      vat: off(),
      tip: off(),
    },
  };
}

// Fields that change the money. A change here clears the "items confirmed" flag.
export function moneyKey(d: Draft): string {
  return JSON.stringify({
    items: d.items,
    members: d.members,
    mode: d.mode,
    selectedIds: d.selectedIds,
    charges: d.charges,
    netSatang: d.netSatang,
  });
}
