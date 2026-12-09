import { parseClimberState, type ClimberState, type PlayerInfo } from '@summit/shared';
import type { RoomTransport } from './RoomTransport';

type LocalMessage =
  | { kind: 'state'; state: ClimberState }
  | { kind: 'hello'; player: PlayerInfo; reply: boolean }
  | { kind: 'bye'; id: string };

/** Drop a peer we have not heard from in this long (tab crashed or closed without "bye"). */
const PEER_TIMEOUT_MS = 5000;

/**
 * Syncs tabs of the same browser with BroadcastChannel. No account or network
 * needed, so you can test multiplayer before setting up Supabase.
 */
export class LocalTransport implements RoomTransport {
  readonly label = 'Local (same browser only)';

  private channel: BroadcastChannel | null = null;
  private self: PlayerInfo | null = null;
  private peers = new Map<string, { info: PlayerInfo; lastSeen: number }>();
  private sweepTimer: number | undefined;
  private stateHandlers: ((s: ClimberState) => void)[] = [];
  private playersHandlers: ((p: PlayerInfo[]) => void)[] = [];
  private leftHandlers: ((id: string) => void)[] = [];
  private readonly onUnload = () => this.post({ kind: 'bye', id: this.self?.id ?? '' });

  async join(roomId: string, self: PlayerInfo): Promise<void> {
    this.self = self;
    this.channel = new BroadcastChannel(`summit8000:${roomId}`);
    this.channel.onmessage = (e: MessageEvent<LocalMessage>) => this.receive(e.data);
    window.addEventListener('pagehide', this.onUnload);
    this.post({ kind: 'hello', player: self, reply: true });
    this.sweepTimer = window.setInterval(() => this.sweep(), 1000);
    this.emitPlayers();
  }

  sendState(state: ClimberState): void {
    this.post({ kind: 'state', state });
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
    this.onUnload();
    window.removeEventListener('pagehide', this.onUnload);
    window.clearInterval(this.sweepTimer);
    this.channel?.close();
    this.channel = null;
  }

  private post(msg: LocalMessage): void {
    this.channel?.postMessage(msg);
  }

  private receive(msg: LocalMessage): void {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.kind) {
      case 'state': {
        const state = parseClimberState(msg.state);
        if (!state || state.id === this.self?.id) return;
        this.touch({ id: state.id, name: state.name });
        for (const h of this.stateHandlers) h(state);
        break;
      }
      case 'hello':
        this.touch(msg.player);
        if (msg.reply && this.self) this.post({ kind: 'hello', player: this.self, reply: false });
        break;
      case 'bye':
        this.drop(msg.id);
        break;
    }
  }

  private touch(info: PlayerInfo): void {
    const isNew = !this.peers.has(info.id);
    this.peers.set(info.id, { info, lastSeen: performance.now() });
    if (isNew) this.emitPlayers();
  }

  private drop(id: string): void {
    if (!this.peers.delete(id)) return;
    for (const h of this.leftHandlers) h(id);
    this.emitPlayers();
  }

  private sweep(): void {
    const now = performance.now();
    for (const [id, p] of this.peers) if (now - p.lastSeen > PEER_TIMEOUT_MS) this.drop(id);
  }

  private emitPlayers(): void {
    const list = [
      ...(this.self ? [this.self] : []),
      ...[...this.peers.values()].map((p) => p.info),
    ];
    for (const h of this.playersHandlers) h(list);
  }
}
