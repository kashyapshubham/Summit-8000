/**
 * Gear and the backpack. Everything a climber takes up the mountain has a
 * weight; items in the pack also take slots. Clothing and hardware you wear
 * count towards weight but not slots.
 */

export type GearId =
  | 'downSuit'
  | 'softshell'
  | 'boots'
  | 'mittens'
  | 'helmet'
  | 'harness'
  | 'crampons'
  | 'iceAxe'
  | 'goggles'
  | 'headlamp'
  | 'oxygenMask'
  | 'oxygenBottle'
  | 'food'
  | 'water'
  | 'stove'
  | 'tent'
  | 'sleepingBag'
  | 'rope'
  | 'anchors'
  | 'medkit';

export type GearCategory = 'clothing' | 'technical' | 'oxygen' | 'supplies' | 'camp';

export interface GearItem {
  id: GearId;
  name: string;
  category: GearCategory;
  /** Kilograms per unit. */
  weight: number;
  /** Pack slots per unit. 0 means it is worn or clipped to the harness. */
  slots: number;
  /** How many of this you can take. */
  max: number;
  /** Insulation it adds while worn (clothing only). */
  warmth?: number;
  /** One line on what it does in the game. */
  effect: string;
  /** Items that can't be taken together with this one. */
  excludes?: GearId[];
}

export const GEAR: Record<GearId, GearItem> = {
  downSuit: {
    id: 'downSuit',
    name: '8000 m down suit',
    category: 'clothing',
    weight: 2.4,
    slots: 0,
    max: 1,
    warmth: 38,
    effect: 'Big warmth. The difference between a cold night and frostbite.',
    excludes: ['softshell'],
  },
  softshell: {
    id: 'softshell',
    name: 'Softshell and fleece',
    category: 'clothing',
    weight: 1.3,
    slots: 0,
    max: 1,
    warmth: 16,
    effect: 'Lighter, but only enough warmth for calm, sunny weather.',
    excludes: ['downSuit'],
  },
  boots: {
    id: 'boots',
    name: 'Triple-layer 8000 m boots',
    category: 'clothing',
    weight: 2.8,
    slots: 0,
    max: 1,
    warmth: 14,
    effect: 'Warm feet. Without them, toes freeze quickly.',
  },
  mittens: {
    id: 'mittens',
    name: 'Down mittens',
    category: 'clothing',
    weight: 0.4,
    slots: 0,
    max: 1,
    warmth: 10,
    effect: 'Protects fingers from frostbite in the wind.',
  },
  goggles: {
    id: 'goggles',
    name: 'Goggles',
    category: 'clothing',
    weight: 0.15,
    slots: 0,
    max: 1,
    effect: 'See further in blowing snow. Prevents snow blindness.',
  },
  helmet: {
    id: 'helmet',
    name: 'Helmet',
    category: 'technical',
    weight: 0.35,
    slots: 0,
    max: 1,
    effect: 'Less damage from falls and rockfall.',
  },
  harness: {
    id: 'harness',
    name: 'Harness',
    category: 'technical',
    weight: 0.45,
    slots: 0,
    max: 1,
    effect: 'Needed to clip into a rope and anchors.',
  },
  crampons: {
    id: 'crampons',
    name: 'Crampons',
    category: 'technical',
    weight: 1.0,
    slots: 0,
    max: 1,
    effect: 'Grip on ice and steep snow. Without them you slip.',
  },
  iceAxe: {
    id: 'iceAxe',
    name: 'Ice axe',
    category: 'technical',
    weight: 0.55,
    slots: 0,
    max: 1,
    effect: 'Climb steep ice and rock, self-arrest a fall, probe for crevasses.',
  },
  headlamp: {
    id: 'headlamp',
    name: 'Headlamp',
    category: 'technical',
    weight: 0.15,
    slots: 0,
    max: 1,
    effect: 'Summit pushes start in the dark. Without it you see almost nothing.',
  },
  oxygenMask: {
    id: 'oxygenMask',
    name: 'Oxygen mask and regulator',
    category: 'oxygen',
    weight: 0.9,
    slots: 1,
    max: 1,
    effect: 'Needed to breathe from oxygen bottles.',
  },
  oxygenBottle: {
    id: 'oxygenBottle',
    name: 'Oxygen bottle (4 L)',
    category: 'oxygen',
    weight: 3.3,
    slots: 1,
    max: 4,
    effect: 'About 6 minutes at 2 L/min. Lowers the altitude your body feels.',
  },
  food: {
    id: 'food',
    name: 'Food ration',
    category: 'supplies',
    weight: 0.5,
    slots: 1,
    max: 6,
    effect: 'Energy. Hungry climbers tire fast and get cold.',
  },
  water: {
    id: 'water',
    name: 'Thermos (1 L)',
    category: 'supplies',
    weight: 1.2,
    slots: 1,
    max: 4,
    effect: 'Two drinks each. Dehydration cuts stamina and causes altitude sickness.',
  },
  medkit: {
    id: 'medkit',
    name: 'Medical kit (dexamethasone)',
    category: 'supplies',
    weight: 0.3,
    slots: 1,
    max: 2,
    effect: 'Emergency treatment: restores health and eases altitude sickness for a while.',
  },
  rope: {
    id: 'rope',
    name: 'Rope (30 m)',
    category: 'technical',
    weight: 2.4,
    slots: 2,
    max: 1,
    effect: 'With anchors and a harness, catches your falls.',
  },
  anchors: {
    id: 'anchors',
    name: 'Ice screws and pickets (×3)',
    category: 'technical',
    weight: 0.6,
    slots: 1,
    max: 4,
    effect: 'Three anchors per set. Place one to protect the next 30 m.',
  },
  stove: {
    id: 'stove',
    name: 'Stove and fuel',
    category: 'camp',
    weight: 0.9,
    slots: 1,
    max: 1,
    effect: 'In a tent, melt snow to refill your thermoses.',
  },
  tent: {
    id: 'tent',
    name: 'Bivouac tent',
    category: 'camp',
    weight: 2.6,
    slots: 2,
    max: 1,
    effect: 'Pitch it on gentle ground to rest out of the wind.',
  },
  sleepingBag: {
    id: 'sleepingBag',
    name: 'Down sleeping bag',
    category: 'camp',
    weight: 1.6,
    slots: 2,
    max: 1,
    effect: 'Rest in a tent much warmer and recover faster.',
  },
};

export const GEAR_ORDER: readonly GearId[] = [
  'downSuit',
  'softshell',
  'boots',
  'mittens',
  'goggles',
  'helmet',
  'harness',
  'crampons',
  'iceAxe',
  'headlamp',
  'oxygenMask',
  'oxygenBottle',
  'food',
  'water',
  'medkit',
  'rope',
  'anchors',
  'stove',
  'tent',
  'sleepingBag',
];

/** Pack capacity: a 65 L expedition pack. */
export const BAG_SLOTS = 12;
/** Most a climber can carry at all, worn gear included. */
export const MAX_CARRY_KG = 26;
/** Above this, every step costs extra stamina. */
export const COMFORT_CARRY_KG = 16;
/** Anchors in one "anchors" set. */
export const ANCHORS_PER_SET = 3;
/** Drinks in one thermos. */
export const DRINKS_PER_THERMOS = 2;

export type Loadout = Partial<Record<GearId, number>>;

export function count(loadout: Loadout, id: GearId): number {
  return loadout[id] ?? 0;
}

export function has(loadout: Loadout, id: GearId): boolean {
  return count(loadout, id) > 0;
}

export function totalWeight(loadout: Loadout): number {
  let kg = 0;
  for (const id of GEAR_ORDER) kg += count(loadout, id) * GEAR[id].weight;
  return Math.round(kg * 100) / 100;
}

export function usedSlots(loadout: Loadout): number {
  let slots = 0;
  for (const id of GEAR_ORDER) slots += count(loadout, id) * GEAR[id].slots;
  return slots;
}

/** Insulation from worn clothing. */
export function insulation(loadout: Loadout): number {
  let w = 0;
  for (const id of GEAR_ORDER) if (has(loadout, id)) w += GEAR[id].warmth ?? 0;
  return w;
}

/** Why one more of this item can't go in, or null when it fits. */
export function cannotAdd(loadout: Loadout, id: GearId): string | null {
  const item = GEAR[id];
  if (count(loadout, id) >= item.max) return `You can take at most ${item.max}.`;
  for (const other of item.excludes ?? []) {
    if (has(loadout, other)) return `Swap out the ${GEAR[other].name.toLowerCase()} first.`;
  }
  if (usedSlots(loadout) + item.slots > BAG_SLOTS) return 'Your pack is full.';
  if (totalWeight(loadout) + item.weight > MAX_CARRY_KG + 1e-9) {
    return `Too heavy: you can carry at most ${MAX_CARRY_KG} kg.`;
  }
  return null;
}

/** Add one unit if it fits. Returns the new loadout (the input is not changed). */
export function addItem(loadout: Loadout, id: GearId): Loadout {
  if (cannotAdd(loadout, id)) return loadout;
  return { ...loadout, [id]: count(loadout, id) + 1 };
}

export function removeItem(loadout: Loadout, id: GearId): Loadout {
  const n = count(loadout, id);
  if (n === 0) return loadout;
  const next = { ...loadout, [id]: n - 1 };
  if (next[id] === 0) delete next[id];
  return next;
}

/** Problems that are allowed but worth warning about before leaving camp. */
export function loadoutWarnings(loadout: Loadout): string[] {
  const w: string[] = [];
  if (!has(loadout, 'downSuit') && !has(loadout, 'softshell')) {
    w.push('No insulated clothing: you will freeze within minutes.');
  } else if (!has(loadout, 'downSuit')) {
    w.push('No down suit: fine in calm sun, dangerous in wind or at night.');
  }
  if (!has(loadout, 'boots')) w.push('No 8000 m boots: expect frostbitten feet.');
  if (!has(loadout, 'mittens')) w.push('No mittens: fingers will freeze in the wind.');
  if (!has(loadout, 'crampons')) w.push('No crampons: you will slip on ice and steep snow.');
  if (!has(loadout, 'iceAxe')) w.push('No ice axe: you cannot climb the ice face or self-arrest.');
  if (!has(loadout, 'headlamp')) w.push('No headlamp: the climb starts in the dark.');
  if (has(loadout, 'oxygenBottle') && !has(loadout, 'oxygenMask')) {
    w.push('Oxygen bottles without a mask are dead weight.');
  }
  if (!has(loadout, 'oxygenBottle')) {
    w.push('No bottled oxygen: only the toughest climbers summit without it.');
  }
  if (has(loadout, 'rope') && !has(loadout, 'harness')) {
    w.push('A rope without a harness cannot catch you.');
  }
  if (has(loadout, 'anchors') && !has(loadout, 'rope')) {
    w.push('Anchors without a rope cannot catch a fall.');
  }
  if (!has(loadout, 'food')) w.push('No food: your energy will run out.');
  if (!has(loadout, 'water')) w.push('No water: dehydration comes fast at altitude.');
  if (totalWeight(loadout) > COMFORT_CARRY_KG) {
    w.push(`Over ${COMFORT_CARRY_KG} kg: every step costs extra stamina.`);
  }
  return w;
}

/** A sensible starting kit, close to what a guided summit push carries. */
export const RECOMMENDED_LOADOUT: Loadout = {
  downSuit: 1,
  boots: 1,
  mittens: 1,
  goggles: 1,
  helmet: 1,
  harness: 1,
  crampons: 1,
  iceAxe: 1,
  headlamp: 1,
  oxygenMask: 1,
  oxygenBottle: 2,
  food: 2,
  water: 2,
  medkit: 1,
  rope: 1,
  anchors: 2,
};

/** Validate a loadout from storage or the network. Unknown ids and bad counts are dropped. */
export function sanitizeLoadout(raw: unknown): Loadout {
  const out: Loadout = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const id of GEAR_ORDER) {
    const v = (raw as Record<string, unknown>)[id];
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) {
      out[id] = Math.min(v, GEAR[id].max);
    }
  }
  for (const id of GEAR_ORDER) {
    for (const other of GEAR[id].excludes ?? []) {
      if (out[id] && out[other]) delete out[other];
    }
  }
  return out;
}
