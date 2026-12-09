import { LocalTransport } from './LocalTransport';
import type { RoomTransport, TransportKind } from './RoomTransport';
import { SupabaseTransport } from './SupabaseTransport';

export interface TransportConfig {
  kind: TransportKind;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

/** Decide which transport to use from build-time env vars (see client/.env.example). */
export function resolveTransportConfig(env: Record<string, string | undefined>): TransportConfig {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() || undefined;
  const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY?.trim() || undefined;
  const requested = env.VITE_REALTIME_PROVIDER?.trim().toLowerCase();

  if (requested === 'local') return { kind: 'local' };
  if (requested === 'supabase' || (!requested && supabaseUrl && supabaseAnonKey)) {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        'VITE_REALTIME_PROVIDER is "supabase" but VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing.',
      );
    }
    return { kind: 'supabase', supabaseUrl, supabaseAnonKey };
  }
  if (requested && requested !== 'supabase') {
    throw new Error(`Unknown VITE_REALTIME_PROVIDER "${requested}". Use "supabase" or "local".`);
  }
  return { kind: 'local' };
}

export function createTransport(config: TransportConfig): RoomTransport {
  switch (config.kind) {
    case 'supabase':
      return new SupabaseTransport(config.supabaseUrl!, config.supabaseAnonKey!);
    case 'local':
      return new LocalTransport();
  }
}
