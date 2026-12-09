/**
 * Network messages exchanged between climbers in a room.
 *
 * These types are transport-agnostic: the same shapes travel over Supabase
 * Realtime today and can travel over a Colyseus/WebSocket server later.
 */

/** How often a moving climber broadcasts its state, in Hz. */
export const SEND_RATE_HZ = 10;
/** How often an idle climber re-sends its state so late joiners see it, in Hz. */
export const IDLE_SEND_RATE_HZ = 1;
/** Remote climbers are drawn this far in the past so there are two snapshots to blend. */
export const INTERPOLATION_DELAY_MS = 150;
/** Max players per room in the MVP. */
export const MAX_PLAYERS_PER_ROOM = 4;

export const MAX_NAME_LENGTH = 16;
export const MAX_ROOM_ID_LENGTH = 32;

/** A climber's state as broadcast to the other players in the room. */
export interface ClimberState {
  /** Random id chosen by the client for this session. */
  id: string;
  name: string;
  /** World position in metres. */
  x: number;
  y: number;
  z: number;
  /** Facing angle around the Y axis, in radians. */
  heading: number;
  /** Sender's clock when the state was sampled, in ms. Only compared against the same sender. */
  t: number;
  /** What the climber is doing, for animation (see ClimberAction). Optional for older clients. */
  act?: ClimberAction;
  /** Visible gear as a bitmask (see GearBits). */
  gear?: number;
  /** The anchor the climber is clipped to, drawn as a rope. */
  anchor?: [number, number, number];
}

/** What a climber is doing, so other players can animate it. */
export const ClimberAction = {
  Idle: 0,
  Walk: 1,
  Climb: 2,
  Rest: 3,
  Fall: 4,
  Crevasse: 5,
  Collapsed: 6,
  Tent: 7,
  Hanging: 8,
  Summit: 9,
} as const;
export type ClimberAction = (typeof ClimberAction)[keyof typeof ClimberAction];

/** Gear that shows on the climber model. */
export const GearBits = {
  iceAxe: 1,
  crampons: 2,
  oxygen: 4,
  rope: 8,
  helmet: 16,
  downSuit: 32,
  headlampOn: 64,
} as const;

/** Player identity shared via presence when joining a room. */
export interface PlayerInfo {
  id: string;
  name: string;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Trim and clamp a nickname; falls back to "Climber" when empty. */
export function sanitizeName(raw: string): string {
  // Strip control characters, collapse whitespace.
  const cleaned = raw
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, MAX_NAME_LENGTH) || 'Climber';
}

/** Room ids are used in URLs and channel names: lowercase letters, digits and dashes only. */
export function sanitizeRoomId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, MAX_ROOM_ID_LENGTH);
}

/**
 * Validate a state received from another player. Anything arriving over the
 * network is untrusted, so reject malformed payloads instead of rendering them.
 */
export function parseClimberState(payload: unknown): ClimberState | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.id !== 'string' || p.id.length === 0 || p.id.length > 64) return null;
  if (typeof p.name !== 'string') return null;
  if (![p.x, p.y, p.z, p.heading, p.t].every(isFiniteNumber)) return null;
  const state: ClimberState = {
    id: p.id,
    name: sanitizeName(p.name),
    x: p.x as number,
    y: p.y as number,
    z: p.z as number,
    heading: p.heading as number,
    t: p.t as number,
  };
  if (Number.isInteger(p.act) && (p.act as number) >= 0 && (p.act as number) <= 9) {
    state.act = p.act as ClimberAction;
  }
  if (Number.isInteger(p.gear) && (p.gear as number) >= 0 && (p.gear as number) < 1024) {
    state.gear = p.gear as number;
  }
  if (Array.isArray(p.anchor) && p.anchor.length === 3 && p.anchor.every(isFiniteNumber)) {
    state.anchor = [p.anchor[0], p.anchor[1], p.anchor[2]] as [number, number, number];
  }
  return state;
}

/** Short random id for a player session or a new room. */
export function randomId(length = 8): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  // Web Crypto exists in every modern browser and in Node 20+.
  (
    globalThis as unknown as { crypto: { getRandomValues(a: Uint8Array): void } }
  ).crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}
