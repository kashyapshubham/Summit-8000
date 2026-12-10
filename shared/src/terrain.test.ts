import { describe, expect, it } from 'vitest';
import {
  CREVASSES,
  SPAWN_Z,
  SUMMIT,
  SUMMIT_ALTITUDE_M,
  TERRAIN_SIZE,
  altitudeAt,
  clampToTerrain,
  crevasseAt,
  heightAt,
  onLadder,
  slopeAt,
  surfaceAt,
} from './terrain';

describe('heightAt', () => {
  it('rises from camp to the summit', () => {
    expect(heightAt(SUMMIT.x, SUMMIT.z)).toBeGreaterThan(heightAt(0, SPAWN_Z) + 120);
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

describe('route sections', () => {
  it('has a gentle camp, a steep ice face and a rock step', () => {
    expect(surfaceAt(0, SPAWN_Z)).toBe('snow');
    expect(surfaceAt(0, -8)).toBe('ice');
    expect(slopeAt(0, -8)).toBeGreaterThan(55);
    expect(surfaceAt(0, 58)).toBe('rock');
    expect(surfaceAt(0, 30)).toBe('steepSnow');
  });

  it('puts the summit at the real altitude', () => {
    expect(altitudeAt(heightAt(SUMMIT.x, SUMMIT.z))).toBeCloseTo(SUMMIT_ALTITUDE_M, -1);
  });
});

describe('crevasses', () => {
  it('finds the big crevasse but not the ladder over it', () => {
    expect(crevasseAt(10, -48)?.id).toBe(0);
    expect(onLadder(0, -48)).toBe(true);
    expect(onLadder(10, -48)).toBe(false);
  });

  it('keeps the route corridor clear apart from the laddered crevasse', () => {
    for (let z = -80; z < -20; z += 0.5) {
      const c = crevasseAt(0, z, 1);
      if (c) expect(c.id).toBe(0);
    }
  });

  it('keeps camp clear and hides some of them', () => {
    expect(crevasseAt(0, SPAWN_Z)).toBeNull();
    expect(CREVASSES.some((c) => c.hidden)).toBe(true);
  });
});

describe('clampToTerrain', () => {
  it('keeps positions inside the edge', () => {
    const p = clampToTerrain(500, -500);
    expect(Math.abs(p.x)).toBeLessThan(TERRAIN_SIZE / 2);
    expect(Math.abs(p.z)).toBeLessThan(TERRAIN_SIZE / 2);
  });
});
