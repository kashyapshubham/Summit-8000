import { describe, expect, it } from 'vitest';
import { resolveTransportConfig } from './createTransport';

describe('resolveTransportConfig', () => {
  const keys = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'pk' };

  it('falls back to local when no keys are set', () => {
    expect(resolveTransportConfig({}).kind).toBe('local');
  });

  it('uses supabase when keys are set', () => {
    expect(resolveTransportConfig(keys)).toEqual({
      kind: 'supabase',
      supabaseUrl: 'https://x.supabase.co',
      supabaseAnonKey: 'pk',
    });
  });

  it('honours an explicit local override', () => {
    expect(resolveTransportConfig({ ...keys, VITE_REALTIME_PROVIDER: 'local' }).kind).toBe('local');
  });

  it('errors when supabase is requested without keys', () => {
    expect(() => resolveTransportConfig({ VITE_REALTIME_PROVIDER: 'supabase' })).toThrow();
  });

  it('errors on an unknown provider', () => {
    expect(() => resolveTransportConfig({ VITE_REALTIME_PROVIDER: 'colyseus' })).toThrow();
  });
});
