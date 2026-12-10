import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import {
  CAMP_ZONE_Z,
  ClimberAction,
  GearBits,
  heightAt,
  weatherAt,
  type GearId,
  type Weather,
} from '@summit/shared';
import { ClimberModel } from './ClimberModel';
import type { ExpeditionOptions, Game, GameEvent } from './Game';

// ── Mission definitions ───────────────────────────────────────────────────────

interface Point {
  x: number;
  z: number;
}

export type Objective =
  | { kind: 'reach'; at: Point; radius?: number; label: string }
  | { kind: 'collect'; points: Point[]; oxygen?: number; label: string }
  | { kind: 'anchors'; points: Point[]; label: string }
  | { kind: 'summit'; label: string }
  | { kind: 'rescue'; npc: Point; npcName: string; oxygen: number; label: string }
  | { kind: 'camp'; label: string };

/** What the run looked like, for star rules. */
export interface RunStats {
  seconds: number;
  falls: number;
  crevasseFalls: number;
  health: number;
  hour: number;
  oxygenUsed: number;
  npcHurt: boolean;
}

export interface MissionDef {
  id: string;
  title: string;
  /** One-line hook for the mission list. */
  tagline: string;
  brief: string;
  objectives: Objective[];
  start?: Point & { heading?: number };
  startHour?: number;
  weather?: 'room' | 'calm' | 'stormAfter';
  /** For 'stormAfter': seconds of calm before the storm arrives. */
  stormAt?: number;
  /** Real seconds before the mission fails. */
  timeLimit?: number;
  /** Clock hour after which the mission fails. */
  hourLimit?: number;
  /** Finish under this many seconds for the second star. */
  par: number;
  /** The third star. */
  bonus: { label: string; test: (s: RunStats) => boolean };
  required?: GearId[];
  forbidden?: GearId[];
}

const noFalls = { label: 'No falls', test: (s: RunStats) => s.falls === 0 };
const healthy = { label: 'Finish with health above 70%', test: (s: RunStats) => s.health > 70 };

export const MISSIONS: MissionDef[] = [
  {
    id: 'first-steps',
    title: '1. First Steps',
    tagline: 'Learn to move, read your body and cross a crevasse.',
    brief:
      'Before the summit push, every climber does an acclimatization walk. Walk up to the crevasse field, cross the big crevasse on the aluminium ladder, and come back to Camp 4.',
    objectives: [
      { kind: 'reach', at: { x: 0, z: -58 }, label: 'Walk up to the crevasse field' },
      { kind: 'reach', at: { x: 0, z: -40 }, label: 'Cross the crevasse on the ladder' },
      { kind: 'camp', label: 'Return to Camp 4' },
    ],
    startHour: 9,
    weather: 'calm',
    par: 110,
    bonus: noFalls,
  },
  {
    id: 'oxygen-cache',
    title: '2. Oxygen Cache',
    tagline: 'Find three oxygen bottles hidden in the crevasse field.',
    brief:
      'Sherpas stashed oxygen bottles on the slope above camp, but the snow has buried the trail. Recover all three caches and bring them back. Hidden crevasses lurk between them: probe with Q.',
    objectives: [
      {
        kind: 'collect',
        points: [
          { x: -14, z: -60 },
          { x: 16, z: -36 },
          { x: -8, z: -27 },
        ],
        oxygen: 240,
        label: 'Recover the oxygen caches',
      },
      { kind: 'camp', label: 'Bring them back to Camp 4' },
    ],
    startHour: 8,
    weather: 'room',
    par: 200,
    bonus: { label: 'Never fall into a crevasse', test: (s) => s.crevasseFalls === 0 },
    required: ['iceAxe'],
  },
  {
    id: 'ice-face',
    title: '3. The Ice Face',
    tagline: 'Climb 50 metres of 60° blue ice.',
    brief:
      'The ice face is the first real test. Climb it from the bergschrund to the ridge. Crampons keep your feet from skating, the ice axe pulls you up, and anchors catch you if you slip.',
    objectives: [{ kind: 'reach', at: { x: 0, z: 8 }, label: 'Climb to the top of the ice face' }],
    start: { x: 0, z: -26 },
    startHour: 7,
    weather: 'calm',
    par: 120,
    bonus: noFalls,
    required: ['iceAxe'],
  },
  {
    id: 'fix-ropes',
    title: '4. Fix the Ropes',
    tagline: 'Place anchors so the climbers behind you are safe.',
    brief:
      'The rope-fixing team is short a climber. Place an anchor (E) at each marked spot on the ice face. Every other team on the mountain is counting on you.',
    objectives: [
      {
        kind: 'anchors',
        points: [
          { x: 0, z: -18 },
          { x: 0, z: -8 },
          { x: 0, z: 1 },
        ],
        label: 'Place an anchor at each marker',
      },
    ],
    start: { x: 0, z: -26 },
    startHour: 7,
    weather: 'room',
    par: 160,
    bonus: healthy,
    required: ['iceAxe', 'harness', 'rope', 'anchors'],
  },
  {
    id: 'stranded',
    title: '5. Stranded Climber',
    tagline: 'A climber is out of oxygen on the ridge. Bring him back.',
    brief:
      'Radio call: Pemba is collapsed on the snow ridge, out of oxygen. Reach him, share your oxygen (hold H) and lead him back to the top of the ice face, where the rescue team waits. Stay close or he will stop.',
    objectives: [
      {
        kind: 'rescue',
        npc: { x: 7, z: 36 },
        npcName: 'Pemba',
        oxygen: 160,
        label: 'Reach Pemba and share your oxygen (H)',
      },
      { kind: 'reach', at: { x: 0, z: 9 }, label: 'Lead Pemba to the rescue team' },
    ],
    start: { x: 0, z: 9 },
    startHour: 11,
    weather: 'room',
    timeLimit: 300,
    par: 150,
    bonus: healthy,
    required: ['oxygenMask', 'oxygenBottle'],
  },
  {
    id: 'storm',
    title: '6. Storm Warning',
    tagline: 'Grab the expedition camera and get off the ridge before the storm.',
    brief:
      'The forecast says a storm hits in about two minutes. The expedition left its camera on the ridge. Grab it and get back down below the ice face before the storm catches you on exposed ground.',
    objectives: [
      { kind: 'collect', points: [{ x: 4, z: 40 }], label: 'Grab the camera on the ridge' },
      { kind: 'reach', at: { x: 0, z: -26 }, label: 'Descend below the ice face' },
    ],
    start: { x: 0, z: 9 },
    startHour: 12,
    weather: 'stormAfter',
    stormAt: 110,
    timeLimit: 260,
    par: 170,
    bonus: noFalls,
  },
  {
    id: 'summit-push',
    title: '7. Summit Push',
    tagline: 'Camp 4 to 8,849 m and back. The real thing.',
    brief:
      'The full summit day. Leave Camp 4 by headlamp, cross the crevasses, climb the ice face, the ridge and the rock step, stand on the summit, and come back alive before nightfall (19:00).',
    objectives: [
      { kind: 'summit', label: 'Reach the summit (8,849 m)' },
      { kind: 'camp', label: 'Return to Camp 4' },
    ],
    startHour: 4,
    weather: 'room',
    hourLimit: 19,
    par: 900,
    bonus: { label: 'Back before 15:00', test: (s) => s.hour < 15 },
  },
  {
    id: 'no-oxygen',
    title: '8. Without Oxygen',
    tagline: 'Summit with no bottled oxygen, like the legends.',
    brief:
      'In 1978 Messner and Habeler climbed Everest without bottled oxygen. Your turn. No bottles, no mask. Summit, then get out of the death zone below the ice face before your brain gives up.',
    objectives: [
      { kind: 'summit', label: 'Reach the summit without oxygen' },
      { kind: 'reach', at: { x: 0, z: -26 }, label: 'Escape the death zone (below the ice face)' },
    ],
    startHour: 5,
    weather: 'room',
    hourLimit: 19,
    par: 900,
    bonus: noFalls,
    forbidden: ['oxygenBottle', 'oxygenMask'],
  },
];

// ── Progress, scores and ranks ────────────────────────────────────────────────

const PROGRESS_KEY = 'summit8000:progress';

export interface Progress {
  stars: Record<string, number>;
  best: Record<string, number>;
  coins: number;
}

export function loadProgress(): Progress {
  try {
    const raw = JSON.parse(
      localStorage.getItem(PROGRESS_KEY) ?? 'null',
    ) as Partial<Progress> | null;
    return { stars: raw?.stars ?? {}, best: raw?.best ?? {}, coins: raw?.coins ?? 0 };
  } catch {
    return { stars: {}, best: {}, coins: 0 };
  }
}

export function saveProgress(p: Progress): void {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
}

export function totalStars(p: Progress): number {
  return Object.values(p.stars).reduce((a, b) => a + b, 0);
}

export function isUnlocked(p: Progress, index: number): boolean {
  return index === 0 || (p.stars[MISSIONS[index - 1]!.id] ?? 0) > 0;
}

const RANKS = [
  [0, 'Trekker'],
  [3, 'Mountaineer'],
  [7, 'Alpinist'],
  [11, 'Expedition Climber'],
  [16, 'High-Altitude Guide'],
  [21, 'Snow Leopard'],
  [24, 'Eight-Thousander'],
] as const;

export function rankFor(stars: number): { name: string; next: number | null } {
  let name: string = RANKS[0][1];
  let next: number | null = null;
  for (const [need, n] of RANKS) {
    if (stars >= need) name = n;
    else if (next === null) next = need;
  }
  return { name, next };
}

export interface MissionResult {
  mission: MissionDef;
  success: boolean;
  reason: string;
  stars: number;
  starLines: { label: string; got: boolean }[];
  score: number;
  coins: number;
  best: boolean;
  stats: RunStats;
}

export function scoreRun(
  m: MissionDef,
  s: RunStats,
): { stars: number; starLines: MissionResult['starLines']; score: number } {
  const underPar = s.seconds <= m.par;
  const bonus = m.bonus.test(s);
  const starLines = [
    { label: 'Complete the mission', got: true },
    { label: `Finish in under ${formatSeconds(m.par)}`, got: underPar },
    { label: m.bonus.label, got: bonus },
  ];
  const stars = 1 + (underPar ? 1 : 0) + (bonus ? 1 : 0);
  const timeBonus = Math.max(0, Math.round((m.par * 1.5 - s.seconds) * 6));
  const score = Math.max(
    100,
    1000 + timeBonus + Math.round(s.health) * 5 - s.falls * 150 + (bonus ? 500 : 0),
  );
  return { stars, starLines, score };
}

export function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ── Running a mission ────────────────────────────────────────────────────────

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function calmWeather(seed: number) {
  return (elapsed: number): Weather => {
    const w = weatherAt(seed, 1_000_000 + elapsed);
    return { ...w, windKmh: 8 + w.windKmh * 0.25, gust: 1, snow: 0.05, storm: 0, visibility: 450 };
  };
}

function stormAfter(seed: number, at: number) {
  const calm = calmWeather(seed);
  return (elapsed: number): Weather => {
    const t = Math.min(1, Math.max(0, (elapsed - at) / 40));
    const w = calm(elapsed);
    const gust =
      1 + Math.max(0, Math.sin(elapsed * 1.3) * Math.sin(elapsed * 0.37)) * (0.3 + 0.6 * t);
    return {
      ...w,
      windKmh: lerp(w.windKmh, 95, t),
      gust,
      storm: t,
      snow: lerp(0.05, 1, t),
      visibility: lerp(450, 25, t),
    };
  };
}

interface Marker {
  meshes: Mesh[];
  point: Point;
  done: boolean;
}

export interface TrackerState {
  title: string;
  objective: string;
  progress: string;
  step: number;
  steps: number;
  /** Bearing relative to the camera (radians) and distance, when the objective has a place. */
  bearing: number | null;
  distance: number | null;
  timeLeft: number | null;
  elapsed: number;
}

/** Runs one mission: markers in the world, objective checks, failure rules and scoring. */
export class MissionRunner {
  private step = 0;
  private markers: Marker[] = [];
  private stats = { falls: 0, crevasseFalls: 0 };
  private npc: ClimberModel | null = null;
  private npcState: 'down' | 'following' | 'waiting' = 'down';
  private npcHurt = false;
  private sharing = 0;
  private finished = false;
  private stormWarned = false;
  private markerMat: StandardMaterial;
  private doneMat: StandardMaterial;
  private oxygenAtStart = 0;
  onMessage: (text: string, kind?: 'info' | 'warn' | 'danger' | 'good') => void = () => {};
  onObjective: () => void = () => {};
  onEnd: (r: MissionResult) => void = () => {};

  constructor(
    private readonly game: Game,
    readonly mission: MissionDef,
  ) {
    const scene = game.babylonScene;
    this.markerMat = new StandardMaterial('marker', scene);
    this.markerMat.diffuseColor = new Color3(1, 0.8, 0.1);
    this.markerMat.emissiveColor = new Color3(1, 0.7, 0.05);
    this.markerMat.alpha = 0.45;
    this.markerMat.disableLighting = true;
    this.doneMat = new StandardMaterial('marker-done', scene);
    this.doneMat.emissiveColor = new Color3(0.2, 0.9, 0.3);
    this.doneMat.alpha = 0.3;
    this.doneMat.disableLighting = true;
  }

  /** Expedition options for Game.beginExpedition. */
  options(): ExpeditionOptions {
    const m = this.mission;
    const seed = Math.floor(Math.random() * 1e9);
    let weather: ExpeditionOptions['weather'];
    if (m.weather === 'calm') weather = calmWeather(seed);
    else if (m.weather === 'stormAfter') weather = stormAfter(seed, m.stormAt ?? 120);
    return {
      start: m.start,
      startHour: m.startHour,
      weather,
      freeClimb: false,
      intro: `${m.title.replace(/^\d+\.\s*/, '')}: ${this.objective()?.label ?? ''}`,
    };
  }

  start(): void {
    this.oxygenAtStart = this.game.vitalsNow.o2Gas;
    this.setupStep();
  }

  dispose(): void {
    this.clearMarkers();
    this.npc?.dispose();
    this.npc = null;
    this.markerMat.dispose();
    this.doneMat.dispose();
  }

  private objective(): Objective | undefined {
    return this.mission.objectives[this.step];
  }

  private clearMarkers(): void {
    for (const m of this.markers) for (const mesh of m.meshes) mesh.dispose();
    this.markers = [];
  }

  private addMarker(p: Point, kind: 'beacon' | 'pickup' | 'anchor'): void {
    const scene = this.game.babylonScene;
    const y = heightAt(p.x, p.z);
    const meshes: Mesh[] = [];
    const beam = CreateCylinder(
      'beacon',
      { height: 40, diameter: kind === 'beacon' ? 2.5 : 1.2, tessellation: 16 },
      scene,
    );
    beam.position.set(p.x, y + 20, p.z);
    beam.material = this.markerMat;
    beam.isPickable = false;
    meshes.push(beam);
    if (kind === 'pickup') {
      const bottle = CreateCylinder('pickup', { height: 0.6, diameter: 0.2 }, scene);
      bottle.position.set(p.x, y + 0.6, p.z);
      const mat = new StandardMaterial('pickup-mat', scene);
      mat.diffuseColor = new Color3(1, 0.45, 0.05);
      mat.emissiveColor = new Color3(0.6, 0.25, 0);
      bottle.material = mat;
      meshes.push(bottle);
    } else {
      const ring = CreateTorus(
        'ring',
        { diameter: kind === 'beacon' ? 5 : 3, thickness: 0.15, tessellation: 32 },
        scene,
      );
      ring.position.set(p.x, y + 0.3, p.z);
      ring.material = this.markerMat;
      meshes.push(ring);
    }
    this.markers.push({ meshes, point: p, done: false });
  }

  private setupStep(): void {
    this.clearMarkers();
    const o = this.objective();
    if (!o) return;
    switch (o.kind) {
      case 'reach':
        this.addMarker(o.at, 'beacon');
        break;
      case 'collect':
        for (const p of o.points) this.addMarker(p, 'pickup');
        break;
      case 'anchors':
        for (const p of o.points) this.addMarker(p, 'anchor');
        break;
      case 'summit':
        this.addMarker({ x: 0, z: 98 }, 'beacon');
        break;
      case 'camp':
        this.addMarker({ x: 0, z: -100 }, 'beacon');
        break;
      case 'rescue': {
        this.addMarker(o.npc, 'beacon');
        if (!this.npc) {
          this.npc = new ClimberModel(
            this.game.babylonScene,
            'npc-pemba',
            `${o.npcName} (needs O₂)`,
          );
          this.npc.setGear(
            GearBits.iceAxe |
              GearBits.crampons |
              GearBits.downSuit |
              GearBits.helmet |
              GearBits.oxygen,
          );
          this.npc.setPose(o.npc.x, heightAt(o.npc.x, o.npc.z), o.npc.z, Math.PI);
        }
        break;
      }
    }
    this.onObjective();
  }

  private advance(): void {
    this.step++;
    if (this.step >= this.mission.objectives.length) {
      this.finish(true, 'Mission complete');
      return;
    }
    this.game.onEvent({ type: 'objective' });
    this.onMessage(`New objective: ${this.objective()!.label}`, 'good');
    this.setupStep();
  }

  handleEvent(e: GameEvent): void {
    if (this.finished) return;
    if (e.type === 'fall') this.stats.falls++;
    if (e.type === 'crevasse') {
      this.stats.crevasseFalls++;
      this.stats.falls++;
    }
    const o = this.objective();
    if (e.type === 'anchor' && o?.kind === 'anchors') {
      const m = this.markers.find(
        (mk) => !mk.done && Math.hypot(mk.point.x - e.x, mk.point.z - e.z) < 4,
      );
      if (m) {
        m.done = true;
        for (const mesh of m.meshes) mesh.material = this.doneMat;
        const left = this.markers.filter((mk) => !mk.done).length;
        this.onMessage(left ? `Anchor fixed. ${left} to go.` : 'All anchors fixed!', 'good');
        this.onObjective();
        if (!left) this.advance();
      } else {
        this.onMessage('That anchor is not at a marker. Place it inside a yellow ring.', 'warn');
      }
    }
    if (e.type === 'summit' && o?.kind === 'summit') this.advance();
  }

  /** Called every frame while the expedition runs. */
  update(dt: number): void {
    if (this.finished) return;
    const g = this.game;
    const p = g.player;
    const m = this.mission;
    const hour = g.hourNow();

    if (m.timeLimit && g.secondsElapsed > m.timeLimit) return this.finish(false, 'Out of time.');
    if (m.hourLimit && hour >= m.hourLimit)
      return this.finish(false, 'Night caught you on the mountain.');
    if (
      m.weather === 'stormAfter' &&
      !this.stormWarned &&
      g.secondsElapsed > (m.stormAt ?? 120) - 20
    ) {
      this.stormWarned = true;
      this.onMessage('Radio: "The storm is coming in early! Get down NOW!"', 'danger');
    }

    for (const mk of this.markers) {
      const ring = mk.meshes[1];
      if (ring) ring.rotation.y += dt * 1.5;
    }

    const o = this.objective();
    if (!o) return;
    switch (o.kind) {
      case 'reach':
        if (Math.hypot(p.x - o.at.x, p.z - o.at.z) < (o.radius ?? 4) && g.playerMode === 'move') {
          if (this.npc && this.npcState !== 'down' && this.npcDistance() > 10) {
            break; // wait for the climber you're escorting
          }
          this.advance();
        }
        break;
      case 'camp':
        if (p.z < CAMP_ZONE_Z && g.playerMode === 'move') this.advance();
        break;
      case 'collect':
        for (const mk of this.markers) {
          if (mk.done) continue;
          const bottle = mk.meshes[1];
          if (bottle) bottle.rotation.y += dt * 2;
          if (Math.hypot(p.x - mk.point.x, p.z - mk.point.z) < 2 && g.playerMode === 'move') {
            mk.done = true;
            for (const mesh of mk.meshes) mesh.dispose();
            if (o.oxygen) g.addOxygen(o.oxygen);
            const left = this.markers.filter((x) => !x.done).length;
            this.onMessage(
              o.oxygen
                ? `Oxygen cache recovered (+${o.oxygen} L). ${left} left.`
                : `Got it! ${left ? `${left} left.` : ''}`,
              'good',
            );
            this.game.onEvent({ type: 'pickup' });
            this.onObjective();
            if (!left) this.advance();
          }
        }
        break;
      case 'rescue':
        this.updateRescue(dt, o);
        break;
      default:
        break;
    }
    this.updateNpc(dt);
  }

  private npcDistance(): number {
    if (!this.npc) return Infinity;
    const p = this.game.player;
    return Math.hypot(this.npc.position.x - p.x, this.npc.position.z - p.z);
  }

  private updateRescue(dt: number, o: Extract<Objective, { kind: 'rescue' }>): void {
    const g = this.game;
    const near = this.npcDistance() < 3;
    if (!near) {
      this.sharing = 0;
      return;
    }
    if (g.input.held('KeyH')) {
      this.sharing += dt;
      if (this.sharing >= 3) {
        if (!g.giveOxygen(o.oxygen)) {
          this.onMessage(
            `You need ${o.oxygen} L of oxygen to share. You don't have enough.`,
            'danger',
          );
          this.sharing = 0;
          return;
        }
        this.npcState = 'following';
        this.npc!.setName(o.npcName);
        this.onMessage(`${o.npcName} breathes again and gets to his feet. "Thank you!"`, 'good');
        this.advance();
      }
    } else {
      this.sharing = 0;
    }
  }

  private updateNpc(dt: number): void {
    const npc = this.npc;
    if (!npc) return;
    if (this.npcState === 'down') {
      npc.animate(dt, ClimberAction.Collapsed, 0);
      return;
    }
    const p = this.game.player;
    const dx = p.x - npc.position.x;
    const dz = p.z - npc.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 25) {
      if (this.npcState === 'following')
        this.onMessage('Pemba lost sight of you and stopped. Go back for him.', 'warn');
      this.npcState = 'waiting';
    } else if (this.npcState === 'waiting' && d < 12) {
      this.npcState = 'following';
    }
    if (this.npcState === 'following' && d > 2.5) {
      const speed = Math.min(2.2, d * 0.8);
      const x = npc.position.x + (dx / d) * speed * dt;
      const z = npc.position.z + (dz / d) * speed * dt;
      npc.setPose(x, heightAt(x, z), z, Math.atan2(dx, dz));
      npc.animate(dt, ClimberAction.Walk, speed);
    } else {
      npc.animate(dt, ClimberAction.Idle, 0);
    }
  }

  /** The player died, called a rescue or gave up. */
  fail(reason: string): void {
    this.finish(false, reason);
  }

  private finish(success: boolean, reason: string): void {
    if (this.finished) return;
    this.finished = true;
    const g = this.game;
    const v = g.vitalsNow;
    const stats: RunStats = {
      seconds: g.secondsElapsed,
      falls: this.stats.falls,
      crevasseFalls: this.stats.crevasseFalls,
      health: v.health,
      hour: g.hourNow(),
      oxygenUsed: Math.max(0, this.oxygenAtStart - v.o2Gas),
      npcHurt: this.npcHurt,
    };
    let stars = 0;
    let starLines: MissionResult['starLines'] = [];
    let score = 0;
    if (success) ({ stars, starLines, score } = scoreRun(this.mission, stats));
    const coins = Math.round(score / 20);
    const progress = loadProgress();
    const id = this.mission.id;
    const best = success && score > (progress.best[id] ?? 0);
    if (success) {
      progress.stars[id] = Math.max(progress.stars[id] ?? 0, stars);
      if (best) progress.best[id] = score;
      progress.coins += coins;
      saveProgress(progress);
    }
    this.clearMarkers();
    const result: MissionResult = {
      mission: this.mission,
      success,
      reason,
      stars,
      starLines,
      score,
      coins,
      best,
      stats,
    };
    if (success) g.endMission('complete');
    else g.endMission('failed');
    this.onEnd(result);
  }

  tracker(): TrackerState {
    const g = this.game;
    const o = this.objective();
    const m = this.mission;
    let target: Point | null = null;
    let progress = '';
    if (o) {
      switch (o.kind) {
        case 'reach':
          target = o.at;
          break;
        case 'summit':
          target = { x: 0, z: 98 };
          break;
        case 'camp':
          target = { x: 0, z: -100 };
          break;
        case 'rescue':
          target = o.npc;
          if (this.npcDistance() < 3)
            progress =
              this.sharing > 0
                ? `Sharing oxygen… ${Math.round((this.sharing / 3) * 100)}%`
                : 'Hold H to share oxygen';
          break;
        case 'collect':
        case 'anchors': {
          const left = this.markers.filter((mk) => !mk.done);
          progress = `${o.points.length - left.length} / ${o.points.length}`;
          const p = g.player;
          left.sort(
            (a, b) =>
              Math.hypot(a.point.x - p.x, a.point.z - p.z) -
              Math.hypot(b.point.x - p.x, b.point.z - p.z),
          );
          target = left[0]?.point ?? null;
          break;
        }
      }
    }
    if (this.npc && this.npcState === 'waiting') progress = 'Pemba stopped: go back to him';
    const p = g.player;
    return {
      title: m.title,
      objective: o?.label ?? '',
      progress,
      step: Math.min(this.step + 1, m.objectives.length),
      steps: m.objectives.length,
      bearing: target ? g.bearingTo(target.x, target.z) : null,
      distance: target ? Math.hypot(target.x - p.x, target.z - p.z) : null,
      timeLeft: m.timeLimit ? Math.max(0, m.timeLimit - g.secondsElapsed) : null,
      elapsed: g.secondsElapsed,
    };
  }
}
