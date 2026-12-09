import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import {
  MAX_PLAYERS_PER_ROOM,
  parseClimberState,
  sanitizeName,
  type ClimberState,
  type PlayerInfo,
} from '@summit/shared';
import type { RoomTransport } from './RoomTransport';

const STATE_EVENT = 'state';
const JOIN_TIMEOUT_MS = 10_000;

/**
 * Player sync over Supabase Realtime.
 *
 * - Broadcast carries climber states (low latency, not stored anywhere).
 * - Presence tracks who is in the room, and tells us when someone leaves.
 *
 * Each room is one Realtime channel named "room:<roomId>".
 */
export class SupabaseTransport implements RoomTransport {
  readonly label = 'Supabase Realtime';

  private client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private stateHandlers: ((s: ClimberState) => void)[] = [];
  private playersHandlers: ((p: PlayerInfo[]) => void)[] = [];
  private leftHandlers: ((id: string) => void)[] = [];

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }

  join(roomId: string, self: PlayerInfo): Promise<void> {
    const channel = this.client.channel(`room:${roomId}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: self.id } },
    });
    this.channel = channel;

    channel.on('broadcast', { event: STATE_EVENT }, ({ payload }) => {
      const state = parseClimberState(payload);
      if (!state || state.id === self.id) return;
      for (const h of this.stateHandlers) h(state);
    });

    channel.on('presence', { event: 'sync' }, () => {
      const players = this.currentPlayers();
      if (players.length > MAX_PLAYERS_PER_ROOM) {
        console.warn(
          `Room has ${players.length} players; the MVP is tuned for ${MAX_PLAYERS_PER_ROOM}.`,
        );
      }
      for (const h of this.playersHandlers) h(players);
    });

    channel.on('presence', { event: 'leave' }, ({ key }) => {
      if (key === self.id) return;
      for (const h of this.leftHandlers) h(key);
    });

    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(
        () => reject(new Error('Timed out joining the Supabase Realtime channel.')),
        JOIN_TIMEOUT_MS,
      );
      channel.subscribe(async (status, err) => {
        if (status === 'SUBSCRIBED') {
          window.clearTimeout(timer);
          await channel.track({ id: self.id, name: self.name });
          resolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          window.clearTimeout(timer);
          reject(err ?? new Error(`Realtime channel ${status}`));
        }
      });
    });
  }

  sendState(state: ClimberState): void {
    void this.channel?.send({ type: 'broadcast', event: STATE_EVENT, payload: state });
  }

  onState(handler: (state: ClimberState) => void): void {
    this.stateHandlers.push(handler);
  }

  onPlayersChanged(handler: (players: PlayerInfo[]) => void): void {
    this.playersHandlers.push(handler);
  }

  onPlayerLeft(handler: (id: string) => void): void {
    this.leftHandlers.push(handler);
  }

  async leave(): Promise<void> {
    if (!this.channel) return;
    await this.channel.untrack();
    await this.client.removeChannel(this.channel);
    this.channel = null;
  }

  private currentPlayers(): PlayerInfo[] {
    if (!this.channel) return [];
    const state = this.channel.presenceState<{ id?: unknown; name?: unknown }>();
    return Object.entries(state).map(([key, metas]) => {
      const name = metas[0]?.name;
      return { id: key, name: sanitizeName(typeof name === 'string' ? name : '') };
    });
  }
}
