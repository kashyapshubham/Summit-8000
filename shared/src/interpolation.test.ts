import { describe, expect, it } from 'vitest';
import { SnapshotBuffer, angleDelta } from './interpolation';

const pose = (x: number, heading = 0) => ({ x, y: 0, z: 0, heading });

describe('SnapshotBuffer', () => {
  it('returns null when empty', () => {
    expect(new SnapshotBuffer().sample(0)).toBeNull();
  });

  it('blends between the two snapshots around the render time', () => {
    const b = new SnapshotBuffer();
    b.push(pose(0), 100);
    b.push(pose(10), 200);
    expect(b.sample(150)?.x).toBeCloseTo(5);
  });

  it('clamps before the first and after the last snapshot', () => {
    const b = new SnapshotBuffer();
    b.push(pose(0), 100);
    b.push(pose(10), 200);
    expect(b.sample(0)?.x).toBe(0);
    expect(b.sample(999)?.x).toBe(10);
  });

  it('ignores out-of-order snapshots', () => {
    const b = new SnapshotBuffer();
    b.push(pose(0), 200);
    b.push(pose(99), 100);
    expect(b.size).toBe(1);
  });

  it('turns the short way round when blending headings', () => {
    const b = new SnapshotBuffer();
    b.push(pose(0, Math.PI - 0.1), 0);
    b.push(pose(0, -Math.PI + 0.1), 100);
    const h = b.sample(50)!.heading;
    expect(Math.abs(Math.abs(h) - Math.PI)).toBeLessThan(1e-9);
  });
});

describe('angleDelta', () => {
  it('wraps to [-PI, PI]', () => {
    expect(angleDelta(0, Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
    expect(angleDelta(Math.PI * 1.5, 0)).toBeCloseTo(Math.PI / 2);
  });
});
