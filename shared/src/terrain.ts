/**
 * The M0 test slope: a procedural snow ridge that rises towards +Z.
 *
 * Height is a pure function so the client (and a future server) can agree on
 * where the ground is without loading a mesh. M1 replaces this with real
 * heightmap data.
 */

export const TERRAIN_SIZE = 200; // metres, square, centred on the origin
export const TERRAIN_SUBDIVISIONS = 128;
/** Spawn area at the bottom of the slope. */
export const SPAWN_Z = -80;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ground height in metres at world (x, z). */
export function heightAt(x: number, z: number): number {
  const half = TERRAIN_SIZE / 2;
  const cx = clamp(x, -half, half);
  const cz = clamp(z, -half, half);

  // Main incline: gentle at the bottom, steeper near the top (~35° average in the upper half).
  const u = (cz + half) / TERRAIN_SIZE; // 0 at the bottom edge, 1 at the top edge
  const incline = 70 * u * u;

  // A ridge line down the middle, so the sides fall away.
  const ridge = -0.004 * cx * cx * (0.4 + u);

  // Gentle bumps so the slope doesn't look flat.
  const bumps =
    1.2 * Math.sin(cx * 0.11) * Math.cos(cz * 0.09) + 0.6 * Math.sin(cx * 0.31 + cz * 0.23);

  return incline + ridge + bumps;
}

/** Keep a position inside the playable terrain. */
export function clampToTerrain(x: number, z: number): { x: number; z: number } {
  const limit = TERRAIN_SIZE / 2 - 2;
  return { x: clamp(x, -limit, limit), z: clamp(z, -limit, limit) };
}

/** Altitude shown in the HUD: the test slope sits at Everest's Camp 4. */
export const BASE_ALTITUDE_M = 7950;
