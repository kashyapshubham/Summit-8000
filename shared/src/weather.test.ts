import { describe, expect, it } from 'vitest';
import { forecast, weatherAt, weatherSeed } from './weather';

describe('weather', () => {
  it('is the same for everyone in a room at the same moment', () => {
    const seed = weatherSeed('test');
    expect(weatherAt(seed, 1_700_000_000)).toEqual(weatherAt(seed, 1_700_000_000));
    expect(weatherSeed('a')).not.toBe(weatherSeed('b'));
  });

  it('has both calm spells and storms', () => {
    const seed = weatherSeed('test');
    const kinds = new Set(forecast(seed, 1_700_000_000, 40, 60).map((f) => f.kind));
    expect(kinds.has('clear')).toBe(true);
    expect(kinds.has('storm')).toBe(true);
  });

  it('stays within sane ranges', () => {
    for (let t = 0; t < 5000; t += 37) {
      const w = weatherAt(99, t);
      expect(w.windKmh).toBeGreaterThan(0);
      expect(w.windKmh).toBeLessThan(140);
      expect(w.visibility).toBeGreaterThan(0);
    }
  });
});
