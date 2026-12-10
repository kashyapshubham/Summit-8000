/**
 * The summit-push test mountain: a compressed version of a final day on an
 * eight-thousander, from the high camp to the summit.
 *
 * Height is a pure function so the client (and a future server) agree on where
 * the ground is without loading a mesh. The route climbs towards +Z:
 *
 *   Camp 4 plateau ─► snow slope with a crevasse field ─► steep ice face
 *   ─► exposed snow ridge ─► rock step ─► summit ridge ─► summit
 */
export const TERRAIN_SIZE = 240; // metres, square, centred on the origin
export const TERRAIN_SUBDIVISIONS = 180;

/** Camp 4: where every climber starts and must come back to. */
export const SPAWN_Z = -100;
/** Anything below this Z counts as being back in camp. */
export const CAMP_ZONE_Z = -84;
/** The summit point. */
export const SUMMIT = { x: 0, z: 98 } as const;
/** How close (metres, on the ground) counts as standing on the summit. */
export const SUMMIT_RADIUS = 6;

/** Altitude of the high camp, in metres above sea level. */
export const BASE_ALTITUDE_M = 7950;
/** Altitude of the summit. */
export const SUMMIT_ALTITUDE_M = 8849;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Height of the route's centre line at each Z. The steep sections are where the
 * gradient between two points is high: the ice face (~60°) and the rock step (~59°).
 */
const PROFILE: readonly (readonly [z: number, h: number])[] = [
  [-120, 0],
  [-82, 1],
  [-68, 5], // start of the snow slope
  [-22, 30], // top of the snow slope (~29°), foot of the ice face
  [4, 76], // top of the ice face (~60°)
  [52, 104], // the snow ridge (~30°)
  [66, 128], // rock step (~60°)
  [98, 140], // summit ridge to the summit
  [120, 132],
];

/** Monotone cubic (Fritsch–Carlson) tangents so the profile never overshoots. */
const TANGENTS: number[] = (() => {
  const n = PROFILE.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [z0, h0] = PROFILE[i]!;
    const [z1, h1] = PROFILE[i + 1]!;
    d.push((h1 - h0) / (z1 - z0));
  }
  const m: number[] = [d[0]!];
  for (let i = 1; i < n - 1; i++) {
    const a = d[i - 1]!;
    const b = d[i]!;
    m.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  m.push(d[n - 2]!);
  return m;
})();

function profileHeight(z: number): number {
  const first = PROFILE[0]!;
  const last = PROFILE[PROFILE.length - 1]!;
  if (z <= first[0]) return first[1];
  if (z >= last[0]) return last[1];
  let i = 0;
  while (z > PROFILE[i + 1]![0]) i++;
  const [z0, h0] = PROFILE[i]!;
  const [z1, h1] = PROFILE[i + 1]!;
  const w = z1 - z0;
  const t = (z - z0) / w;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * h0 +
    (t3 - 2 * t2 + t) * w * TANGENTS[i]! +
    (-2 * t3 + 3 * t2) * h1 +
    (t3 - t2) * w * TANGENTS[i + 1]!
  );
}

/** Ground height in metres at world (x, z). */
export function heightAt(x: number, z: number): number {
  const half = TERRAIN_SIZE / 2;
  const cx = clamp(x, -half, half);
  const cz = clamp(z, -half, half);
  const u = (cz + half) / TERRAIN_SIZE; // 0 at the bottom edge, 1 at the top edge
  // The mountain narrows with height, so the sides fall away more on the upper ridge.
  const sideFall = -0.0035 * cx * cx * (0.25 + 1.1 * u * u);
  // Gentle bumps so the snow doesn't look flat.
  const bumps =
    0.9 * Math.sin(cx * 0.11) * Math.cos(cz * 0.09) + 0.4 * Math.sin(cx * 0.31 + cz * 0.23);
  return profileHeight(cz) + sideFall + bumps;
}

/** Steepest slope at (x, z), in degrees. */
export function slopeAt(x: number, z: number): number {
  const e = 0.5;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  return (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI;
}

/** Unit vector (x, z) pointing straight downhill at (x, z). */
export function downhillAt(x: number, z: number): { x: number; z: number } {
  const e = 0.5;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  const len = Math.hypot(dx, dz) || 1;
  return { x: -dx / len, z: -dz / len };
}

export type Surface = 'snow' | 'steepSnow' | 'ice' | 'rock';

/** Slopes steeper than this need technical climbing (ice axe, ideally a rope). */
export const TECHNICAL_SLOPE_DEG = 42;
/** Slopes steeper than this are steep snow: crampons matter, slips can happen. */
export const STEEP_SNOW_DEG = 24;

/** What the climber is standing on, which sets how they move. */
export function surfaceAt(x: number, z: number): Surface {
  const s = slopeAt(x, z);
  if (s >= TECHNICAL_SLOPE_DEG) return z > 40 ? 'rock' : 'ice';
  if (s >= STEEP_SNOW_DEG) return 'steepSnow';
  return 'snow';
}

/** Keep a position inside the playable terrain. */
export function clampToTerrain(x: number, z: number): { x: number; z: number } {
  const limit = TERRAIN_SIZE / 2 - 2;
  return { x: clamp(x, -limit, limit), z: clamp(z, -limit, limit) };
}

const SUMMIT_HEIGHT = profileHeight(SUMMIT.z);

/**
 * Altitude shown to the player. The test mountain is compressed: its ~140 m of
 * real height stand in for the 900 m from Camp 4 to the summit.
 */
export function altitudeAt(y: number): number {
  return BASE_ALTITUDE_M + (y / SUMMIT_HEIGHT) * (SUMMIT_ALTITUDE_M - BASE_ALTITUDE_M);
}

// ── Crevasses ────────────────────────────────────────────────────────────────

export interface Crevasse {
  id: number;
  /** Centre on the ground. */
  x: number;
  z: number;
  /** Length along its axis and width across, in metres. */
  length: number;
  width: number;
  /** Rotation of its long axis from +X, in radians. */
  angle: number;
  /** Hidden under a snow bridge until probed or fallen into. */
  hidden: boolean;
  /** Depth of the drop in metres. */
  depth: number;
}

/** An aluminium ladder laid across one crevasse, the safe way over. */
export interface Ladder {
  crevasseId: number;
  x: number;
  z: number;
  /** Ladder width across its rungs. */
  width: number;
}

/** Crevasse field on the snow slope. Deterministic so every player sees the same one. */
export const CREVASSES: readonly Crevasse[] = (() => {
  let seed = 8611; // K2's height, for luck
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const list: Crevasse[] = [
    // The big open crevasse across the route, crossed by a ladder.
    { id: 0, x: 0, z: -48, length: 70, width: 2.6, angle: 0.06, hidden: false, depth: 10 },
  ];
  for (let i = 1; i <= 10; i++) {
    const z = -64 + rand() * 36;
    if (Math.abs(z + 48) < 4) continue; // keep clear of the big one
    let x = (rand() * 2 - 1) * 34;
    const length = 6 + rand() * 12;
    // Keep the route corridor (|x| < 4) open: the ladder must lead somewhere.
    if (Math.abs(x) - length / 2 < 4) x = (x < 0 ? -1 : 1) * (length / 2 + 4.5);
    list.push({
      id: i,
      x,
      z,
      length,
      width: 1.2 + rand() * 1.2,
      angle: (rand() - 0.5) * 0.5,
      hidden: rand() < 0.65,
      depth: 7 + rand() * 6,
    });
  }
  return list;
})();

export const LADDERS: readonly Ladder[] = [{ crevasseId: 0, x: 0, z: -48, width: 2 }];

/** Signed distances of (x, z) from a crevasse's centre along and across its axis. */
function localCoords(c: Crevasse, x: number, z: number): { along: number; across: number } {
  const dx = x - c.x;
  const dz = z - c.z;
  const cos = Math.cos(c.angle);
  const sin = Math.sin(c.angle);
  return { along: dx * cos + dz * sin, across: -dx * sin + dz * cos };
}

/** The crevasse whose opening contains (x, z), if any. */
export function crevasseAt(x: number, z: number, margin = 0): Crevasse | null {
  for (const c of CREVASSES) {
    const { along, across } = localCoords(c, x, z);
    if (Math.abs(along) <= c.length / 2 + margin && Math.abs(across) <= c.width / 2 + margin) {
      return c;
    }
  }
  return null;
}

/** True when (x, z) is on a ladder over a crevasse. */
export function onLadder(x: number, z: number): boolean {
  return LADDERS.some((l) => Math.abs(x - l.x) <= l.width / 2 && Math.abs(z - l.z) <= 2.4);
}
