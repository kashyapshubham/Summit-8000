import { describe, expect, it } from 'vitest';
import { SPAWN_Z, TERRAIN_SIZE, clampToTerrain, heightAt } from './terrain';

describe('heightAt', () => {
  it('rises from the spawn towards the top of the slope', () => {
    expect(heightAt(0, TERRAIN_SIZE / 2 - 5)).toBeGreaterThan(heightAt(0, SPAWN_Z) + 40);
  });

  it('is finite everywhere, including outside the terrain', () => {
    for (const [x, z] of [
      [0, 0],
      [1e6, -1e6],
      [-100, 100],
    ] as const) {
      expect(Number.isFinite(heightAt(x, z))).toBe(true);
    }
  });
});

describe('clampToTerrain', () => {
  it('keeps positions inside the edge', () => {
    const p = clampToTerrain(500, -500);
    expect(Math.abs(p.x)).toBeLessThan(TERRAIN_SIZE / 2);
    expect(Math.abs(p.z)).toBeLessThan(TERRAIN_SIZE / 2);
  });
});
