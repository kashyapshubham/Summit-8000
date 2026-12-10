/**
 * Mountain weather. It is a pure function of the room and the real-world clock,
 * so every player in a room sees the same wind and the same storms without a
 * server, and the forecast is simply the same function a few minutes ahead.
 */

export interface Weather {
  /** Sustained wind speed in km/h. */
  windKmh: number;
  /** Direction the wind blows towards, radians around Y (0 = +Z). */
  windDir: number;
  /** Current gust multiplier, 1 when calm. */
  gust: number;
  /** Snowfall / blowing snow, 0 to 1. */
  snow: number;
  /** How far you can see, in metres, before darkness is applied. */
  visibility: number;
  /** 0 calm, 1 full storm. */
  storm: number;
}

export type WeatherKind = 'clear' | 'windy' | 'storm';

/** Stable numeric seed from a room id, so each room has its own weather. */
export function weatherSeed(roomId: string): number {
  let h = 2166136261;
  for (const ch of roomId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

const TAU = Math.PI * 2;
const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Weather at a moment, from the room's seed and a time in seconds (e.g. Date.now() / 1000). */
export function weatherAt(seed: number, timeSec: number): Weather {
  const p1 = (seed % 1000) / 1000;
  const p2 = ((seed >>> 10) % 1000) / 1000;
  const p3 = ((seed >>> 20) % 1000) / 1000;
  const t = timeSec;

  // Storms build and pass over roughly a 15 minute cycle; about a quarter of the time is stormy.
  const stormWave =
    0.65 * Math.sin(TAU * (t / 900 + p3)) + 0.35 * Math.sin(TAU * (t / 371 + p1 * 0.7));
  const storm = smoothstep(0.35, 0.75, stormWave);

  const base = 22 + 14 * Math.sin(TAU * (t / 420 + p1)) + 8 * Math.sin(TAU * (t / 163 + p2));
  const windKmh = Math.max(4, base + storm * 50);
  const windDir = Math.PI + 0.9 * Math.sin(TAU * (t / 1300 + p2)); // mostly blowing down the route

  const g = Math.sin(t * 1.3 + p1 * 10) * Math.sin(t * 0.37 + p2 * 10);
  const gust = 1 + Math.max(0, g) * (0.35 + 0.5 * storm);

  const snow = Math.min(1, storm * 1.1 + Math.max(0, windKmh - 45) / 80);
  const visibility = 450 - 420 * Math.max(storm, snow * 0.8);

  return { windKmh, windDir, gust, snow, visibility, storm };
}

export function weatherKind(w: Weather): WeatherKind {
  if (w.storm > 0.45) return 'storm';
  if (w.windKmh > 40) return 'windy';
  return 'clear';
}

/** Forecast in blocks of `stepSec`, starting now. */
export function forecast(
  seed: number,
  nowSec: number,
  blocks = 6,
  stepSec = 120,
): { at: number; kind: WeatherKind; windKmh: number }[] {
  const out: { at: number; kind: WeatherKind; windKmh: number }[] = [];
  for (let i = 0; i < blocks; i++) {
    // Take the worst of a few samples in each block, like a cautious forecaster.
    let worst = weatherAt(seed, nowSec + i * stepSec);
    for (let k = 1; k < 4; k++) {
      const w = weatherAt(seed, nowSec + i * stepSec + (k * stepSec) / 4);
      if (w.storm + w.windKmh / 100 > worst.storm + worst.windKmh / 100) worst = w;
    }
    out.push({ at: nowSec + i * stepSec, kind: weatherKind(worst), windKmh: worst.windKmh });
  }
  return out;
}
