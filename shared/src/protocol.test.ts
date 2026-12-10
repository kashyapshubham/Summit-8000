import { describe, expect, it } from 'vitest';
import { parseClimberState, randomId, sanitizeName, sanitizeRoomId } from './protocol';

describe('parseClimberState', () => {
  const valid = { id: 'abc', name: 'Tenzing', x: 1, y: 2, z: 3, heading: 0.5, t: 1000 };

  it('accepts a well-formed state', () => {
    expect(parseClimberState(valid)).toEqual(valid);
  });

  it('rejects non-objects and missing fields', () => {
    expect(parseClimberState(null)).toBeNull();
    expect(parseClimberState('hi')).toBeNull();
    expect(parseClimberState({ ...valid, id: '' })).toBeNull();
    expect(parseClimberState({ ...valid, x: undefined })).toBeNull();
  });

  it('rejects NaN and Infinity', () => {
    expect(parseClimberState({ ...valid, y: Number.NaN })).toBeNull();
    expect(parseClimberState({ ...valid, z: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('sanitizes the name', () => {
    expect(parseClimberState({ ...valid, name: '  a\u0000b   c  ' })?.name).toBe('ab c');
  });
});

describe('sanitizeName', () => {
  it('clamps length and falls back when empty', () => {
    expect(sanitizeName('x'.repeat(40))).toHaveLength(16);
    expect(sanitizeName('   ')).toBe('Climber');
  });
});

describe('sanitizeRoomId', () => {
  it('keeps only url-safe characters', () => {
    expect(sanitizeRoomId('Camp 4!/../x')).toBe('camp4x');
  });
});

describe('randomId', () => {
  it('returns ids of the requested length', () => {
    expect(randomId(6)).toMatch(/^[a-z0-9]{6}$/);
    expect(randomId()).not.toBe(randomId());
  });
});

describe('optional climber fields', () => {
  const base = { id: 'abc', name: 'T', x: 1, y: 2, z: 3, heading: 0, t: 1 };
  it('keeps valid action, gear and anchor', () => {
    const s = parseClimberState({ ...base, act: 2, gear: 5, anchor: [1, 2, 3] });
    expect(s).toMatchObject({ act: 2, gear: 5, anchor: [1, 2, 3] });
  });
  it('drops invalid optional fields but keeps the state', () => {
    const s = parseClimberState({ ...base, act: 99, gear: 'x', anchor: [1, 'a', 3] });
    expect(s).toEqual(base);
  });
});
