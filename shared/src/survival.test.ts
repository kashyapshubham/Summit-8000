import { describe, expect, it } from 'vitest';
import {
  O2_PER_BOTTLE,
  changeFlow,
  formatClock,
  gameHour,
  initialVitals,
  injure,
  stepVitals,
  windChill,
  type BodyContext,
  type Vitals,
} from './survival';

const ctx = (over: Partial<BodyContext> = {}): BodyContext => ({
  dt: 0.1,
  altitude: 8500,
  activity: 'walk',
  sprint: false,
  loadKg: 18,
  insulation: 62,
  hasMask: true,
  hasMittens: true,
  hasBoots: true,
  hasSleepingBag: false,
  airTempC: -30,
  windKmh: 25,
  ...over,
});

function run(v: Vitals, seconds: number, c: Partial<BodyContext> = {}): Vitals {
  for (let t = 0; t < seconds; t += 0.1) v = stepVitals(v, ctx(c)).vitals;
  return v;
}

describe('oxygen', () => {
  it('runs a bottle dry and reports it', () => {
    let v = initialVitals(1);
    let out = false;
    for (let t = 0; t < 600 && !out; t += 0.1) {
      const r = stepVitals(v, ctx());
      v = r.vitals;
      out = r.events.includes('oxygenOut');
    }
    expect(out).toBe(true);
    expect(v.o2Gas).toBe(0);
  });

  it('keeps SpO2 higher with bottled oxygen than without', () => {
    const withO2 = run(initialVitals(2), 30);
    const without = run(initialVitals(0), 30);
    expect(withO2.spo2).toBeGreaterThan(without.spo2 + 5);
    expect(withO2.o2Gas).toBeLessThan(2 * O2_PER_BOTTLE);
  });

  it('steps the flow rate', () => {
    expect(changeFlow(initialVitals(1), 1).o2Flow).toBe(3);
    expect(changeFlow({ ...initialVitals(1), o2Flow: 0 }, -1).o2Flow).toBe(0);
  });
});

describe('stamina', () => {
  it('drains climbing and recovers resting', () => {
    const tired = run(initialVitals(2), 10, { activity: 'climb' });
    expect(tired.stamina).toBeLessThan(80);
    const rested = run(tired, 10, { activity: 'rest' });
    expect(rested.stamina).toBeGreaterThan(tired.stamina + 20);
  });

  it('collapses from exhaustion when it hits zero', () => {
    let v = { ...initialVitals(0), stamina: 1 };
    let collapsed = false;
    for (let t = 0; t < 5 && !collapsed; t += 0.1) {
      const r = stepVitals(v, ctx({ activity: 'climb', hasMask: false }));
      v = r.vitals;
      collapsed = r.events.includes('exhausted');
    }
    expect(collapsed).toBe(true);
    expect(v.exhausted).toBeGreaterThan(0);
  });
});

describe('cold', () => {
  it('freezes a climber without a down suit in a storm', () => {
    const v = run(initialVitals(2), 240, {
      insulation: 16,
      hasMittens: false,
      airTempC: -38,
      windKmh: 80,
      activity: 'idle',
    });
    expect(v.warmth).toBeLessThan(35);
    expect(v.frostbite).toBeGreaterThan(20);
    expect(v.health).toBeLessThan(100);
  });

  it('keeps a well-dressed climber warm on a calm day', () => {
    const v = run(initialVitals(2), 120, { airTempC: -25, windKmh: 15 });
    expect(v.warmth).toBeGreaterThan(80);
  });

  it('matches the published wind chill table', () => {
    expect(windChill(-30, 30)).toBeCloseTo(-45.6, 0);
  });
});

describe('food and water', () => {
  it('starve and dehydrate a climber over time', () => {
    const v = run(initialVitals(2), 700, { activity: 'climb' });
    expect(v.energy).toBe(0);
    expect(v.hydration).toBe(0);
  });
});

describe('injure', () => {
  it('hurts less with a helmet', () => {
    const v = initialVitals(0);
    expect(injure(v, 40, 'fall', true).health).toBeGreaterThan(injure(v, 40, 'fall', false).health);
  });
});

describe('clock', () => {
  it('starts at 04:00 and runs 40x', () => {
    expect(formatClock(gameHour(0))).toBe('04:00');
    expect(formatClock(gameHour(90))).toBe('05:00');
  });
});
