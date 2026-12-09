/**
 * The climber's body: stamina, blood oxygen, warmth, food, water and health.
 *
 * Pure functions with no browser dependencies, so the same rules can run on a
 * game server later and are covered by unit tests.
 */

/** Game seconds that pass per real second. A summit day (~14 h) takes about 20 minutes. */
export const GAME_TIME_SCALE = 40;
/** The summit push starts at 04:00, in the dark, like real summit days. Dawn comes ~2 minutes in. */
export const START_HOUR = 4;
/** Past this hour, a warning: summiting late means descending in the dark. */
export const TURNAROUND_HOUR = 13;
/** Gas in one bottle, in litres at the game's time scale. */
export const O2_PER_BOTTLE = 480;
export const O2_FLOW_STEPS = [0, 0.5, 1, 2, 3, 4] as const;
/** Each extra L/min of oxygen makes the body feel this many metres lower. */
export const O2_ALTITUDE_PER_LPM = 900;

export type Activity = 'idle' | 'walk' | 'steep' | 'climb' | 'rest' | 'tent' | 'hanging';

export type DamageCause =
  | 'hypoxia'
  | 'cold'
  | 'starvation'
  | 'dehydration'
  | 'fall'
  | 'crevasse'
  | 'rockfall'
  | 'frostbite';

export interface Vitals {
  health: number;
  stamina: number;
  /** Blood oxygen saturation, %. */
  spo2: number;
  /** Core warmth, 0 to 100. Below ~35 is hypothermia. */
  warmth: number;
  energy: number;
  hydration: number;
  /** Frostbite on hands and feet, 0 to 100. Does not heal on the mountain. */
  frostbite: number;
  /** Bottled oxygen left, litres, across all bottles. */
  o2Gas: number;
  /** Oxygen flow in L/min. */
  o2Flow: number;
  /** Seconds left of forced rest after collapsing from exhaustion. */
  exhausted: number;
  /** Seconds left of the medical kit's effect. */
  medicine: number;
  /** What hurt the climber most recently, for the outcome screen. */
  lastDamage: DamageCause | null;
}

export interface BodyContext {
  /** Real seconds since the last step. */
  dt: number;
  altitude: number;
  activity: Activity;
  sprint: boolean;
  loadKg: number;
  insulation: number;
  hasMask: boolean;
  hasMittens: boolean;
  hasBoots: boolean;
  hasSleepingBag: boolean;
  /** Air temperature in °C. */
  airTempC: number;
  /** Wind speed the climber feels, km/h (0 inside a tent). */
  windKmh: number;
}

export type BodyEvent = 'exhausted' | 'bottleEmpty' | 'oxygenOut' | 'frostbiteStarted' | 'died';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function initialVitals(bottles: number): Vitals {
  return {
    health: 100,
    stamina: 100,
    spo2: 72,
    warmth: 85,
    energy: 80,
    hydration: 75,
    frostbite: 0,
    o2Gas: bottles * O2_PER_BOTTLE,
    o2Flow: bottles > 0 ? 2 : 0,
    exhausted: 0,
    medicine: 0,
    lastDamage: null,
  };
}

/** Air temperature from altitude, time of day and storminess. */
export function airTemperature(altitude: number, hour: number, storm: number): number {
  const h = ((hour % 24) + 24) % 24;
  // Warmest mid-afternoon, coldest just before dawn.
  const daily = -Math.cos(((h - 3) / 24) * Math.PI * 2); // -1 at 03:00, +1 at 15:00
  return -26 - (altitude - 7950) * 0.0065 + daily * 6 - storm * 7;
}

/** Wind chill (°C) from air temperature and wind speed, Environment Canada formula. */
export function windChill(tempC: number, windKmh: number): number {
  if (windKmh < 4.8) return tempC;
  const v = Math.pow(windKmh, 0.16);
  return 13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v;
}

/** How much the body heats up from moving. */
const ACTIVITY_HEAT: Record<Activity, number> = {
  idle: 0,
  rest: 0,
  hanging: 0,
  tent: 0,
  walk: 8,
  steep: 10,
  climb: 12,
};

/** Stamina spent per second, before multipliers. */
const STAMINA_COST: Record<Activity, number> = {
  idle: 0,
  rest: 0,
  tent: 0,
  hanging: 0.6,
  walk: 0.55,
  steep: 1.5,
  climb: 2.7,
};

/** Energy and water used per second, before the base rate. */
const BURN: Record<Activity, number> = {
  idle: 0,
  rest: 0,
  tent: 0,
  hanging: 0.06,
  walk: 0.07,
  steep: 0.11,
  climb: 0.16,
};

/** Whether the bottled oxygen is actually reaching the climber. */
export function breathingOxygen(v: Vitals, hasMask: boolean): boolean {
  return hasMask && v.o2Gas > 0 && v.o2Flow > 0;
}

/** The altitude the body feels, after bottled oxygen. */
export function effectiveAltitude(altitude: number, v: Vitals, hasMask: boolean): number {
  return breathingOxygen(v, hasMask) ? altitude - v.o2Flow * O2_ALTITUDE_PER_LPM : altitude;
}

/** Highest stamina the climber can reach right now. */
export function maxStamina(v: Vitals): number {
  const food = v.energy < 25 ? 0.55 + 0.45 * (v.energy / 25) : 1;
  const water = v.hydration < 25 ? 0.6 + 0.4 * (v.hydration / 25) : 1;
  const frost = 1 - 0.3 * (v.frostbite / 100);
  const hurt = v.health < 40 ? 0.6 + 0.4 * (v.health / 40) : 1;
  return 100 * food * water * frost * hurt;
}

/** Multiplier on every move's stamina cost from thin air: 1 at SpO2 ≥ 80. */
export function hypoxiaCost(spo2: number): number {
  return 1 + Math.max(0, 80 - spo2) * 0.04;
}

/** Multiplier on stamina cost from a heavy pack. */
export function loadCost(loadKg: number): number {
  return 1 + Math.max(0, loadKg - 16) / 12;
}

/** Advance the body by ctx.dt real seconds. Returns new vitals and anything that just happened. */
export function stepVitals(
  prev: Vitals,
  ctx: BodyContext,
): { vitals: Vitals; events: BodyEvent[] } {
  const v: Vitals = { ...prev };
  const dt = ctx.dt;
  const events: BodyEvent[] = [];
  if (v.health <= 0) return { vitals: v, events };

  const hurt = (amount: number, cause: DamageCause) => {
    if (amount <= 0) return;
    v.health -= amount;
    v.lastDamage = cause;
  };

  // ── Oxygen ──
  const breathing = breathingOxygen(v, ctx.hasMask);
  if (breathing) {
    const before = v.o2Gas;
    v.o2Gas = Math.max(0, v.o2Gas - (v.o2Flow * GAME_TIME_SCALE * dt) / 60);
    const bottleBefore = Math.ceil(before / O2_PER_BOTTLE);
    const bottleAfter = Math.ceil(v.o2Gas / O2_PER_BOTTLE);
    if (v.o2Gas === 0) events.push('oxygenOut');
    else if (bottleAfter < bottleBefore) events.push('bottleEmpty');
  }
  const effAlt = effectiveAltitude(ctx.altitude, v, ctx.hasMask);
  const exertion = { idle: 0, rest: -2, tent: -3, hanging: 2, walk: 2, steep: 4, climb: 7 }[
    ctx.activity
  ];
  let target =
    99 -
    0.0047 * Math.max(0, effAlt - 1500) +
    6 - // acclimatized from earlier rotations
    exertion -
    (ctx.sprint ? 3 : 0) -
    (v.hydration < 20 ? 5 : 0) +
    (v.medicine > 0 ? 4 : 0);
  target = clamp(target, 40, 99);
  // Saturation follows the target with a few seconds' lag.
  v.spo2 += (target - v.spo2) * Math.min(1, dt / 4);

  // ── Stamina ──
  const max = maxStamina(v);
  const moving = STAMINA_COST[ctx.activity] > 0;
  if (moving) {
    const cost =
      STAMINA_COST[ctx.activity] *
      (ctx.sprint ? 2 : 1) *
      loadCost(ctx.loadKg) *
      hypoxiaCost(v.spo2) *
      (v.warmth < 40 ? 1.25 : 1);
    v.stamina -= cost * dt;
  } else {
    const rate =
      ctx.activity === 'tent' ? (ctx.hasSleepingBag ? 16 : 11) : ctx.activity === 'rest' ? 6 : 4;
    v.stamina += rate * (v.spo2 >= 65 ? 1 : 0.6) * dt;
  }
  if (v.stamina <= 0 && prev.stamina > 0 && moving) {
    events.push('exhausted');
    v.exhausted = 4;
  }
  v.stamina = clamp(v.stamina, 0, max);
  v.exhausted = Math.max(0, v.exhausted - dt);
  v.medicine = Math.max(0, v.medicine - dt);

  // ── Food and water ──
  const cold = v.warmth < 50 ? 0.05 : 0;
  v.energy = clamp(v.energy - (0.045 + BURN[ctx.activity] + cold) * dt, 0, 100);
  v.hydration = clamp(v.hydration - (0.055 + BURN[ctx.activity] * 1.1) * dt, 0, 100);

  // ── Warmth ──
  const chill = windChill(ctx.airTempC, ctx.windKmh);
  const coldStress = 1.5 * Math.max(0, -chill);
  const shelter = ctx.activity === 'tent' ? 40 + (ctx.hasSleepingBag ? 25 : 0) : 0;
  const heat =
    ctx.insulation + ACTIVITY_HEAT[ctx.activity] + shelter + (v.energy > 20 ? 8 : 0) + 10;
  v.warmth = clamp(v.warmth + clamp(heat - coldStress, -40, 40) * 0.03 * dt, 0, 100);

  // Frostbite: cold core, or bare hands and feet in a bitter wind.
  let frost = 0;
  if (v.warmth < 50) frost += (50 - v.warmth) * 0.02;
  if (!ctx.hasMittens && chill < -40 && ctx.activity !== 'tent') frost += 0.35;
  if (!ctx.hasBoots && chill < -30 && ctx.activity !== 'tent') frost += 0.3;
  if (frost > 0) {
    if (v.frostbite === 0) events.push('frostbiteStarted');
    v.frostbite = clamp(v.frostbite + frost * dt, 0, 100);
  }

  // ── Health ──
  const hypoxiaDamage = Math.max(0, 60 - v.spo2) * 0.12 * (v.medicine > 0 ? 0.3 : 1);
  hurt(hypoxiaDamage * dt, 'hypoxia');
  if (v.warmth < 35) hurt((35 - v.warmth) * 0.05 * dt, 'cold');
  if (v.frostbite >= 100) hurt(0.2 * dt, 'frostbite');
  if (v.energy <= 0) hurt(0.12 * dt, 'starvation');
  if (v.hydration <= 0) hurt(0.15 * dt, 'dehydration');
  if (ctx.activity === 'tent' && v.warmth > 60) v.health += 0.15 * dt;
  v.health = clamp(v.health, 0, 100);
  if (v.health <= 0) events.push('died');

  return { vitals: v, events };
}

/** Apply a fall, rockfall or crevasse injury. Helmets take the edge off. */
export function injure(v: Vitals, amount: number, cause: DamageCause, helmet: boolean): Vitals {
  const dmg = amount * (helmet ? 0.65 : 1);
  const health = clamp(v.health - dmg, 0, 100);
  return { ...v, health, lastDamage: dmg > 0 ? cause : v.lastDamage };
}

export function eat(v: Vitals): Vitals {
  return { ...v, energy: clamp(v.energy + 35, 0, 100), warmth: clamp(v.warmth + 4, 0, 100) };
}

export function drink(v: Vitals): Vitals {
  return { ...v, hydration: clamp(v.hydration + 30, 0, 100), warmth: clamp(v.warmth + 6, 0, 100) };
}

export function takeMedicine(v: Vitals): Vitals {
  return { ...v, health: clamp(v.health + 35, 0, 100), medicine: 60 };
}

/** Next or previous oxygen flow setting. */
export function changeFlow(v: Vitals, dir: 1 | -1): Vitals {
  const i = O2_FLOW_STEPS.indexOf(v.o2Flow as (typeof O2_FLOW_STEPS)[number]);
  const next = clamp((i < 0 ? 3 : i) + dir, 0, O2_FLOW_STEPS.length - 1);
  return { ...v, o2Flow: O2_FLOW_STEPS[next]! };
}

/** Game clock as hours (e.g. 13.5 = 13:30) after `elapsedSec` real seconds. */
export function gameHour(elapsedSec: number): number {
  return START_HOUR + (elapsedSec * GAME_TIME_SCALE) / 3600;
}

export function formatClock(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 0 at night, 1 in full daylight. Sunrise ~05:30, sunset ~18:30. */
export function daylight(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const up = clamp((h - 4.8) / 1.2, 0, 1);
  const down = clamp((19 - h) / 1.5, 0, 1);
  return Math.min(up, down);
}
