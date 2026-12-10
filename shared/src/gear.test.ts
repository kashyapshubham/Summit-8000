import { describe, expect, it } from 'vitest';
import {
  BAG_SLOTS,
  MAX_CARRY_KG,
  RECOMMENDED_LOADOUT,
  addItem,
  cannotAdd,
  loadoutWarnings,
  removeItem,
  sanitizeLoadout,
  totalWeight,
  usedSlots,
  type Loadout,
} from './gear';

describe('backpack limits', () => {
  it('fits the recommended kit within the limits', () => {
    expect(usedSlots(RECOMMENDED_LOADOUT)).toBeLessThanOrEqual(BAG_SLOTS);
    expect(totalWeight(RECOMMENDED_LOADOUT)).toBeLessThanOrEqual(MAX_CARRY_KG);
  });

  it('refuses items once the pack is full', () => {
    let l: Loadout = {};
    for (let i = 0; i < 20; i++) l = addItem(addItem(l, 'food'), 'water');
    l = addItem(l, 'rope');
    l = addItem(l, 'tent');
    expect(usedSlots(l)).toBeLessThanOrEqual(BAG_SLOTS);
    expect(cannotAdd({ ...l }, 'medkit')).toMatch(/full|most|heavy/);
  });

  it('refuses items past the weight limit', () => {
    const heavy: Loadout = { oxygenBottle: 4, boots: 1, downSuit: 1, tent: 1, rope: 1, water: 1 };
    expect(totalWeight(heavy)).toBeGreaterThan(MAX_CARRY_KG - 3);
    expect(cannotAdd(heavy, 'sleepingBag')).toMatch(/heavy/);
  });

  it('enforces per-item maximums and exclusive clothing', () => {
    expect(cannotAdd({ iceAxe: 1 }, 'iceAxe')).toMatch(/at most 1/);
    expect(cannotAdd({ downSuit: 1 }, 'softshell')).toMatch(/Swap/);
  });

  it('removes items', () => {
    expect(removeItem({ food: 1 }, 'food')).toEqual({});
  });
});

describe('loadoutWarnings', () => {
  it('warns about missing essentials', () => {
    const w = loadoutWarnings({}).join(' ');
    expect(w).toMatch(/crampons/);
    expect(w).toMatch(/oxygen/);
  });
});

describe('sanitizeLoadout', () => {
  it('drops unknown ids and clamps counts', () => {
    expect(sanitizeLoadout({ food: 99, laser: 1, rope: -1 })).toEqual({ food: 6 });
    expect(sanitizeLoadout('nope')).toEqual({});
  });
});
