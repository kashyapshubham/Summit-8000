import type { ClimberState, PlayerInfo } from '@summit/shared';

/**
 * Everything the game needs from the network, and nothing else.
 *
 * The game only talks to this interface. Today it is backed by Supabase
 * Realtime (or BroadcastChannel for local testing). When the project moves to
 * a VPS, a ColyseusTransport can implement the same interface and the game
 * code does not change.
 */
export interface RoomTransport {
  /** Short name shown in the HUD, e.g. "Supabase Realtime". */
  readonly label: string;

  /** Join the room. Resolves once messages can be sent. */
  join(roomId: string, self: PlayerInfo): Promise<void>;

  /** Broadcast our latest state to the other players in the room. */
  sendState(state: ClimberState): void;

  /** Called for every valid state received from another player. */
  onState(handler: (state: ClimberState) => void): void;

  /** Called when the set of players in the room changes (including us). */
  onPlayersChanged(handler: (players: PlayerInfo[]) => void): void;

  /** Called when a player leaves, so their climber can be removed. */
  onPlayerLeft(handler: (id: string) => void): void;

  leave(): Promise<void>;
}

export type TransportKind = 'supabase' | 'local';
