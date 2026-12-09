/**
 * Snapshot interpolation for remote climbers.
 *
 * Each remote state is stored with the local time it arrived. Rendering samples
 * the buffer at (now - delay), blending between the two snapshots around that
 * time. This hides network jitter without any server.
 */

export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

interface Snapshot extends Pose {
  /** Local receive time in ms. */
  at: number;
}

const MAX_SNAPSHOTS = 32;

/** Shortest signed difference between two angles, in radians. */
export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class SnapshotBuffer {
  private snapshots: Snapshot[] = [];

  push(pose: Pose, receivedAt: number): void {
    const last = this.snapshots[this.snapshots.length - 1];
    // Drop out-of-order arrivals.
    if (last && receivedAt < last.at) return;
    this.snapshots.push({ ...pose, at: receivedAt });
    if (this.snapshots.length > MAX_SNAPSHOTS) this.snapshots.shift();
  }

  get size(): number {
    return this.snapshots.length;
  }

  /** Pose at the given local time, or null when nothing has arrived yet. */
  sample(renderTime: number): Pose | null {
    const s = this.snapshots;
    const first = s[0];
    const last = s[s.length - 1];
    if (!first || !last) return null;
    if (renderTime <= first.at) return pick(first);
    if (renderTime >= last.at) return pick(last); // no extrapolation in M0

    for (let i = s.length - 1; i > 0; i--) {
      const a = s[i - 1]!;
      const b = s[i]!;
      if (renderTime >= a.at) {
        const span = b.at - a.at;
        const k = span > 0 ? (renderTime - a.at) / span : 1;
        return {
          x: a.x + (b.x - a.x) * k,
          y: a.y + (b.y - a.y) * k,
          z: a.z + (b.z - a.z) * k,
          heading: a.heading + angleDelta(a.heading, b.heading) * k,
        };
      }
    }
    return pick(last);
  }
}

function pick(s: Snapshot): Pose {
  return { x: s.x, y: s.y, z: s.z, heading: s.heading };
}
