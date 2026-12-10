import '@babylonjs/core/Culling/ray'; // side effect: picking support used by the camera
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateLines } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { Scene } from '@babylonjs/core/scene';
import {
  ANCHORS_PER_SET,
  CAMP_ZONE_Z,
  CREVASSES,
  ClimberAction,
  DRINKS_PER_THERMOS,
  GearBits,
  IDLE_SEND_RATE_HZ,
  INTERPOLATION_DELAY_MS,
  LADDERS,
  O2_PER_BOTTLE,
  SEND_RATE_HZ,
  SPAWN_Z,
  STEEP_SNOW_DEG,
  SUMMIT,
  SUMMIT_RADIUS,
  SnapshotBuffer,
  TECHNICAL_SLOPE_DEG,
  TURNAROUND_HOUR,
  airTemperature,
  altitudeAt,
  changeFlow,
  clampToTerrain,
  count,
  crevasseAt,
  daylight,
  downhillAt,
  drink,
  eat,
  gameHour,
  has,
  heightAt,
  initialVitals,
  injure,
  insulation,
  onLadder,
  slopeAt,
  stepVitals,
  surfaceAt,
  takeMedicine,
  totalWeight,
  weatherAt,
  weatherSeed,
  type Activity,
  type ClimberState,
  type Crevasse,
  type DamageCause,
  type Loadout,
  type PlayerInfo,
  type Surface,
  type Vitals,
  type Weather,
} from '@summit/shared';
import type { RoomTransport } from '../net/RoomTransport';
import { ClimberModel } from './ClimberModel';
import { Input } from './Input';
import { World } from './World';

const WALK_SPEED = 2.6; // m/s along the ground on gentle snow
const STEEP_SPEED = 1.5;
const CLIMB_SPEED = 0.95;
const SPRINT_MULTIPLIER = 1.6;
const TURN_RATE = 10;
const ROPE_LENGTH = 30;
const GRAVITY = 9.81;

export type Outcome = 'summit' | 'retreat' | 'rescued' | 'died' | 'complete' | 'failed';

export interface ExpeditionResult {
  outcome: Outcome;
  health: number;
  summited: boolean;
  cause: DamageCause | null;
  realSeconds: number;
  clock: string;
  maxAltitude: number;
  falls: number;
  anchorsPlaced: number;
  oxygenUsedL: number;
}

/** How a mission changes the start of an expedition. */
export interface ExpeditionOptions {
  /** Start position (defaults to Camp 4). */
  start?: { x: number; z: number; heading?: number };
  /** Clock at the start, in hours (default 4). */
  startHour?: number;
  /** Replace the room's weather, from seconds since the start. */
  weather?: (elapsed: number) => Weather;
  /** Opening message. */
  intro?: string;
  /** Free climb ends automatically back in camp after the summit; missions decide for themselves. */
  freeClimb?: boolean;
}

export type GameEvent =
  | { type: 'anchor'; x: number; y: number; z: number }
  | { type: 'fall' }
  | { type: 'crevasse' }
  | { type: 'summit' }
  | { type: 'step' }
  | { type: 'hit' }
  | { type: 'pickup' }
  | { type: 'objective' };

/** Live numbers the HUD shows each frame. */
export interface HudState {
  vitals: Vitals;
  altitude: number;
  hour: number;
  tempC: number;
  windKmh: number;
  weather: Weather;
  surface: Surface | 'crevasse' | 'ladder';
  slope: number;
  mode: Mode;
  busy: { label: string; progress: number } | null;
  inventory: { food: number; drinks: number; anchors: number; medkits: number; bottles: number };
  hasMask: boolean;
  clipped: boolean;
  ropeLeft: number;
  summited: boolean;
  hint: string;
  crevasseProgress: number;
  canCallRescue: boolean;
}

type Mode =
  'camp' | 'move' | 'rest' | 'fall' | 'hanging' | 'crevasse' | 'tent' | 'busy' | 'dead' | 'summit';

interface Busy {
  label: string;
  total: number;
  left: number;
  then: () => void;
  /** Mode to return to when done. */
  after: Mode;
}

interface Anchor {
  pos: Vector3;
  mesh: Mesh;
}

interface Rock {
  mesh: Mesh;
  x: number;
  z: number;
  y: number;
  speed: number;
  hit: boolean;
}

interface Remote {
  climber: ClimberModel;
  buffer: SnapshotBuffer;
  act: ClimberAction;
  last: Vector3;
  speed: number;
  rope: LinesMesh | null;
  anchor: [number, number, number] | null;
  name: string;
}

export class Game {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly input = new Input();
  private camera: ArcRotateCamera;
  private world: World;
  private local: ClimberModel;
  private headlamp: SpotLight;
  private remotes = new Map<string, Remote>();
  private lastSent = { time: -Infinity, x: NaN, z: NaN, heading: NaN, act: -1 };
  private seed: number;

  // Expedition state.
  private loadout: Loadout = {};
  private vitals: Vitals = initialVitals(0);
  private mode: Mode = 'camp';
  private elapsed = 0;
  private startHour = 4;
  private weatherOverride: ((elapsed: number) => Weather) | null = null;
  private freeClimb = true;
  private stepPhase = 0;
  /** Paused: the world keeps drawing but nothing on the mountain moves. */
  paused = false;
  /** Called every frame during an expedition, before key presses are cleared. */
  onFrame: (dt: number) => void = () => {};
  /** Gameplay events, for missions and sound. */
  onEvent: (e: GameEvent) => void = () => {};
  private food = 0;
  private drinks = 0;
  private anchorsLeft = 0;
  private medkits = 0;
  private summited = false;
  private summitTimer = 0;
  private maxAltitude = 0;
  private falls = 0;
  private anchorsPlaced = 0;
  private oxygenStart = 0;
  private turnaroundWarned = false;
  private darkWarned = false;
  private busy: Busy | null = null;
  private anchors: Anchor[] = [];
  private clipped: Anchor | null = null;
  private ropeLine: LinesMesh | null = null;
  private fall = { speed: 0, startY: 0, dir: new Vector3() };
  private crevasse: { c: Crevasse; floorY: number; progress: number; exit: Vector3 } | null = null;
  private revealed = new Set<number>();
  private tentMesh: Mesh | null = null;
  private lastSafe = new Vector3();
  private smoothedAxes = { forward: 0, right: 0 };
  private speedNow = 0;
  private lean = 0;
  private rocks: Rock[] = [];
  private nextRockfall = 30;
  private ended = false;
  private hint = '';

  /** Called with short messages for the event log. */
  onMessage: (text: string, kind?: 'info' | 'warn' | 'danger' | 'good') => void = () => {};
  /** Called once when the expedition ends. */
  onEnd: (result: ExpeditionResult) => void = () => {};

  constructor(
    canvas: HTMLCanvasElement,
    private readonly self: PlayerInfo,
    private readonly transport: RoomTransport,
    roomId: string,
  ) {
    this.seed = weatherSeed(roomId);
    this.engine = new Engine(canvas, true, { stencil: true, preserveDrawingBuffer: false }, true);
    this.scene = new Scene(this.engine);
    this.world = new World(this.scene);

    this.local = new ClimberModel(this.scene, self.id, self.name);
    this.local.showTag(false);
    this.placeAtCamp();

    this.headlamp = new SpotLight(
      'headlamp',
      Vector3.Zero(),
      new Vector3(0, -0.4, 1),
      Math.PI / 4,
      8,
      this.scene,
    );
    this.headlamp.diffuse = new Color3(1, 0.97, 0.85);
    this.headlamp.intensity = 0;
    this.headlamp.range = 40;

    this.camera = new ArcRotateCamera(
      'camera',
      -Math.PI / 2,
      Math.PI / 2.6,
      9,
      this.local.position.clone(),
      this.scene,
    );
    this.camera.lowerRadiusLimit = 3;
    this.camera.upperRadiusLimit = 45;
    this.camera.upperBetaLimit = Math.PI / 1.9;
    this.camera.wheelDeltaPercentage = 0.01;
    this.camera.minZ = 0.1;
    this.camera.attachControl(true);
    this.camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');

    transport.onState((s) => this.onRemoteState(s));
    transport.onPlayerLeft((id) => this.removeRemote(id));

    this.scene.onBeforeRenderObservable.add(() => this.update());
    window.addEventListener('resize', () => this.engine.resize());
  }

  start(): void {
    this.engine.runRenderLoop(() => this.scene.render());
  }

  dispose(): void {
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }

  /** Weather right now, the same for everyone in the room. */
  weatherNow(): Weather {
    if (this.weatherOverride && this.inExpedition) return this.weatherOverride(this.elapsed);
    return weatherAt(this.seed, Date.now() / 1000);
  }

  /** Clock on the mountain, in hours. */
  hourNow(): number {
    return gameHour(this.elapsed) - gameHour(0) + this.startHour;
  }

  get secondsElapsed(): number {
    return this.elapsed;
  }

  get player(): { x: number; y: number; z: number } {
    const p = this.local.position;
    return { x: p.x, y: p.y, z: p.z };
  }

  get playerMode(): string {
    return this.mode;
  }

  get vitalsNow(): Vitals {
    return this.vitals;
  }

  /** Bearing to a point relative to where the camera looks, radians (0 = straight ahead). */
  bearingTo(x: number, z: number): number {
    const p = this.local.position;
    const f = p.subtract(this.camera.position);
    const a = Math.atan2(x - p.x, z - p.z) - Math.atan2(f.x, f.z);
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  addOxygen(litres: number): void {
    this.vitals = { ...this.vitals, o2Gas: this.vitals.o2Gas + litres };
  }

  /** Give some of your oxygen away (e.g. to a stranded climber). Returns false when you have too little. */
  giveOxygen(litres: number): boolean {
    if (this.vitals.o2Gas < litres) return false;
    this.vitals = { ...this.vitals, o2Gas: this.vitals.o2Gas - litres };
    return true;
  }

  /** End the expedition from outside, e.g. a mission was won or lost. */
  endMission(outcome: 'complete' | 'failed'): void {
    if (this.mode === 'camp' || this.ended) return;
    this.finish(outcome);
  }

  /** The scene's camera, for missions that place markers. */
  get babylonScene(): Scene {
    return this.scene;
  }

  get weatherSeed(): number {
    return this.seed;
  }

  // ── Expedition lifecycle ───────────────────────────────────────────────────

  /** Leave Camp 4 with this loadout. */
  beginExpedition(loadout: Loadout, opts: ExpeditionOptions = {}): void {
    this.loadout = { ...loadout };
    this.startHour = opts.startHour ?? 4;
    this.weatherOverride = opts.weather ?? null;
    this.freeClimb = opts.freeClimb ?? true;
    this.paused = false;
    this.vitals = initialVitals(count(loadout, 'oxygenBottle'));
    if (!has(loadout, 'oxygenMask')) this.vitals.o2Flow = 0;
    this.oxygenStart = this.vitals.o2Gas;
    this.food = count(loadout, 'food');
    this.drinks = count(loadout, 'water') * DRINKS_PER_THERMOS;
    this.anchorsLeft = count(loadout, 'anchors') * ANCHORS_PER_SET;
    this.medkits = count(loadout, 'medkit');
    this.elapsed = 0;
    this.summited = false;
    this.summitTimer = 0;
    this.maxAltitude = 0;
    this.falls = 0;
    this.anchorsPlaced = 0;
    this.turnaroundWarned = false;
    this.darkWarned = false;
    this.busy = null;
    this.crevasse = null;
    this.ended = false;
    this.nextRockfall = 30;
    for (const a of this.anchors) a.mesh.dispose();
    this.anchors = [];
    this.clipped = null;
    this.tentMesh?.dispose();
    this.tentMesh = null;
    if (opts.start) {
      const { x, z } = opts.start;
      this.local.setPose(x, heightAt(x, z), z, opts.start.heading ?? 0);
      this.lastSafe.copyFrom(this.local.position);
      this.camera.alpha = -Math.PI / 2 - (opts.start.heading ?? 0);
    } else {
      this.placeAtCamp();
      this.camera.alpha = -Math.PI / 2;
    }
    this.local.setGear(this.gearBits());
    this.local.setVisible(true);
    this.mode = 'move';
    this.input.clear();
    this.onMessage(
      opts.intro ??
        'You leave Camp 4 at 04:00 by headlamp. Head for the summit, then come back down.',
      'info',
    );
  }

  /** Stop the climb from the HUD (only allowed back in camp, or by calling a rescue). */
  endByChoice(kind: 'retreat' | 'rescued'): void {
    if (this.mode === 'camp' || this.ended) return;
    this.finish(kind);
  }

  get inExpedition(): boolean {
    return this.mode !== 'camp' && !this.ended;
  }

  get inCamp(): boolean {
    return this.local.position.z < CAMP_ZONE_Z;
  }

  private placeAtCamp(): void {
    const x = (Math.random() - 0.5) * 8;
    const z = SPAWN_Z + (Math.random() - 0.5) * 4;
    this.local.setPose(x, heightAt(x, z), z, 0);
    this.lastSafe.copyFrom(this.local.position);
  }

  private finish(outcome: Outcome): void {
    if (this.ended) return;
    this.ended = true;
    const result: ExpeditionResult = {
      outcome,
      health: Math.round(this.vitals.health),
      summited: this.summited,
      cause: outcome === 'died' ? this.vitals.lastDamage : null,
      realSeconds: this.elapsed,
      clock: formatHour(this.hourNow()),
      maxAltitude: Math.round(this.maxAltitude),
      falls: this.falls,
      anchorsPlaced: this.anchorsPlaced,
      oxygenUsedL: Math.round(this.oxygenStart - this.vitals.o2Gas),
    };
    window.setTimeout(
      () => {
        this.mode = 'camp';
        this.clipped = null;
        this.tentMesh?.dispose();
        this.tentMesh = null;
        this.local.setVisible(true);
        this.placeAtCamp();
        this.onEnd(result);
      },
      outcome === 'died' ? 2500 : 600,
    );
  }

  // ── Per-frame update ───────────────────────────────────────────────────────

  private update(): void {
    const dt = Math.min(this.engine.getDeltaTime() / 1000, 0.1);
    const weather = this.weatherNow();

    if (this.inExpedition && !this.paused) {
      this.updateExpedition(dt, weather);
      if (this.inExpedition) this.onFrame(dt);
    } else if (!this.inExpedition) this.local.animate(dt, ClimberAction.Idle, 0);

    this.updateRocks(dt);
    this.updateRope();
    const p = this.local.position;
    // In a crevasse the camera stays at the lip: the climber is drawn on top of the snow.
    const camY = this.mode === 'crevasse' ? heightAt(p.x, p.z) + 1.2 : p.y + 1.2;
    this.camera.target.copyFromFloats(p.x, camY, p.z);

    const hour = this.inExpedition ? this.hourNow() : 10;
    const light = daylight(hour);
    const lampOn = this.inExpedition && has(this.loadout, 'headlamp') && light < 0.6;
    this.headlamp.intensity = lampOn ? 1.6 * (1 - light) : 0;
    const fwd = new Vector3(Math.sin(this.local.heading), -0.35, Math.cos(this.local.heading));
    this.headlamp.position.copyFrom(p).addInPlaceFromFloats(0, 1.7, 0).addInPlace(fwd.scale(0.2));
    this.headlamp.direction.copyFrom(fwd);
    this.world.updateAtmosphere(p, weather, light, this.seeingDistance(weather, light, lampOn));

    this.maybeSend();
    this.drawRemotes(dt);
    this.input.consumePresses();
  }

  /** How far the climber can see: weather, darkness, headlamp and goggles. */
  private seeingDistance(w: Weather, light: number, lampOn: boolean): number {
    let vis = w.visibility * (has(this.loadout, 'goggles') || !this.inExpedition ? 1 : 0.6);
    const night = lampOn ? 80 : 30;
    vis = Math.min(vis, night + (450 - night) * light);
    // Hypoxia narrows vision too.
    if (this.vitals.spo2 < 60 && this.inExpedition) vis *= 0.7;
    return vis;
  }

  private updateExpedition(dt: number, weather: Weather): void {
    this.elapsed += dt;
    const p = this.local.position;
    const hour = this.hourNow();
    const altitude = altitudeAt(p.y);
    this.maxAltitude = Math.max(this.maxAltitude, altitude);

    // Timed actions: eating, placing anchors, pitching the tent...
    if (this.busy && this.mode === 'busy') {
      this.busy.left -= dt;
      if (this.busy.left <= 0) {
        const b = this.busy;
        this.busy = null;
        this.mode = b.after;
        b.then();
      }
    }

    if (this.mode !== 'dead') this.handleActions();

    let activity: Activity = 'idle';
    switch (this.mode) {
      case 'move':
        activity = this.moveLocal(dt, weather);
        break;
      case 'fall':
        this.updateFall(dt);
        activity = 'hanging';
        break;
      case 'crevasse':
        activity = this.updateCrevasse(dt);
        break;
      case 'hanging':
        activity = 'hanging';
        this.hint = 'Hanging on your rope. Move to climb on, or C to rest here.';
        if (this.wantsToMove()) {
          this.mode = 'move';
          this.onMessage('Back on the face.', 'info');
        }
        break;
      case 'rest':
        activity = 'rest';
        if (this.wantsToMove()) this.mode = 'move';
        break;
      case 'tent':
        activity = 'tent';
        break;
      case 'summit':
        this.summitTimer -= dt;
        if (this.summitTimer <= 0) this.mode = 'move';
        break;
      case 'busy':
        activity = this.busy?.label.startsWith('Climbing') ? 'climb' : 'idle';
        break;
      default:
        break;
    }

    // Body.
    const inTent = this.mode === 'tent';
    const ridge = p.z > 8 ? 1.25 : p.z > -20 ? 1 : 0.8; // exposed ground catches more wind
    const sheltered = inTent || this.mode === 'crevasse';
    const wind = sheltered ? 0 : weather.windKmh * weather.gust * ridge;
    const tempC = airTemperature(altitude, hour, weather.storm);
    const prevO2 = this.vitals.o2Gas;
    const { vitals, events } = stepVitals(this.vitals, {
      dt,
      altitude,
      activity,
      sprint: this.mode === 'move' && this.input.sprint && this.speedNow > 0.1,
      loadKg: this.carriedWeight(),
      insulation: insulation(this.loadout),
      hasMask: has(this.loadout, 'oxygenMask'),
      hasMittens: has(this.loadout, 'mittens'),
      hasBoots: has(this.loadout, 'boots'),
      hasSleepingBag: has(this.loadout, 'sleepingBag'),
      airTempC: tempC,
      windKmh: wind,
    });
    this.vitals = vitals;
    if (Math.ceil(vitals.o2Gas / O2_PER_BOTTLE) < Math.ceil(prevO2 / O2_PER_BOTTLE)) {
      this.local.setGear(this.gearBits());
    }
    for (const e of events) this.onBodyEvent(e);

    // Wind gusts can knock a tired climber off exposed technical ground.
    if (this.mode === 'move' && !sheltered && this.speedNow > 0) {
      const gustKmh = weather.windKmh * weather.gust * ridge;
      const technical = slopeAt(p.x, p.z) >= STEEP_SNOW_DEG;
      if (
        technical &&
        gustKmh > 75 &&
        Math.random() < dt * 0.06 * (1 + (40 - Math.min(40, this.vitals.stamina)) / 20)
      ) {
        this.onMessage('A violent gust rips you off balance!', 'danger');
        this.slip('gust');
      }
    }

    this.updateRockfall(dt, hour);
    this.updateMilestones(hour);
    // Footstep sounds follow the walk cycle.
    if (this.speedNow > 0.1 && this.mode === 'move') {
      this.stepPhase += dt * (1.5 + this.speedNow * 2.4);
      if (this.stepPhase > Math.PI) {
        this.stepPhase -= Math.PI;
        this.onEvent({ type: 'step' });
      }
    }

    this.local.setGear(this.gearBits());
    const act = this.currentAction();
    this.local.animate(dt, act, this.speedNow, this.lean);
    const inHole = this.mode === 'crevasse';
    for (const m of this.local.root.getChildMeshes()) m.renderingGroupId = inHole ? 1 : 0;
  }

  private onBodyEvent(e: string): void {
    switch (e) {
      case 'exhausted':
        this.onMessage('Exhausted. You collapse onto your axe, gasping.', 'warn');
        if (
          this.mode === 'move' &&
          slopeAt(this.local.position.x, this.local.position.z) >= TECHNICAL_SLOPE_DEG
        ) {
          this.slip('exhaustion');
        }
        break;
      case 'bottleEmpty':
        this.onMessage('Oxygen bottle empty. You swap in a fresh one and drop the empty.', 'info');
        break;
      case 'oxygenOut':
        this.onMessage(
          'Your last oxygen bottle is empty. The air suddenly feels like nothing.',
          'danger',
        );
        break;
      case 'frostbiteStarted':
        this.onMessage('You can no longer feel your fingertips. Frostbite is setting in.', 'warn');
        break;
      case 'died':
        this.mode = 'dead';
        this.clipped = null;
        this.onMessage(deathMessage(this.vitals.lastDamage), 'danger');
        this.finish('died');
        break;
    }
  }

  private updateMilestones(hour: number): void {
    const p = this.local.position;
    if (
      !this.summited &&
      Math.hypot(p.x - SUMMIT.x, p.z - SUMMIT.z) < SUMMIT_RADIUS &&
      this.mode === 'move'
    ) {
      this.summited = true;
      this.mode = 'summit';
      this.summitTimer = 4;
      this.onEvent({ type: 'summit' });
      this.onMessage(`Summit! 8,849 m at ${formatHour(hour)}. Now get down alive.`, 'good');
    }
    if (!this.turnaroundWarned && hour >= TURNAROUND_HOUR) {
      this.turnaroundWarned = true;
      this.onMessage(
        this.summited
          ? 'Turnaround time. Keep descending.'
          : 'Turnaround time (13:00). Climbing on means descending tired, cold and in the dark.',
        'warn',
      );
    }
    if (!this.darkWarned && hour >= 18.5) {
      this.darkWarned = true;
      this.onMessage('Night is falling. The cold deepens.', 'warn');
    }
    if (this.freeClimb && this.summited && p.z < CAMP_ZONE_Z && this.mode === 'move') {
      this.onMessage('Back in Camp 4. You did it.', 'good');
      this.finish('summit');
    }
  }

  // ── Input actions ──────────────────────────────────────────────────────────

  private wantsToMove(): boolean {
    const a = this.input.axes();
    return a.forward !== 0 || a.right !== 0;
  }

  private startBusy(label: string, seconds: number, then: () => void, after: Mode = 'move'): void {
    // Frozen fingers make every task slower.
    const slow = 1 + (this.vitals.frostbite / 100) * 0.8;
    this.busy = { label, total: seconds * slow, left: seconds * slow, then, after };
    this.mode = 'busy';
  }

  private handleActions(): void {
    const i = this.input;
    const canAct =
      this.mode === 'move' ||
      this.mode === 'rest' ||
      this.mode === 'tent' ||
      this.mode === 'hanging';
    if (i.justPressed('BracketRight') || i.justPressed('Equal')) this.setFlow(1);
    if (i.justPressed('BracketLeft') || i.justPressed('Minus')) this.setFlow(-1);
    if (!canAct) return;
    const back: Mode = this.mode === 'tent' ? 'tent' : this.mode === 'hanging' ? 'hanging' : 'move';

    if (i.justPressed('KeyF')) {
      if (this.food <= 0) this.onMessage('No food left.', 'warn');
      else
        this.startBusy(
          'Eating',
          1.5,
          () => {
            this.food--;
            this.vitals = eat(this.vitals);
            this.onMessage(`You force down a ration. ${this.food} left.`, 'info');
          },
          back,
        );
    } else if (i.justPressed('KeyG')) {
      if (this.mode === 'tent' && has(this.loadout, 'stove')) {
        const full = count(this.loadout, 'water') * DRINKS_PER_THERMOS;
        if (full === 0) this.onMessage('No thermos to fill.', 'warn');
        else
          this.startBusy(
            'Melting snow',
            5,
            () => {
              this.drinks = full;
              this.vitals = drink(this.vitals);
              this.onMessage('You melt snow, drink, and refill your thermoses.', 'good');
            },
            'tent',
          );
      } else if (this.drinks <= 0) this.onMessage('Your thermoses are empty.', 'warn');
      else
        this.startBusy(
          'Drinking',
          1,
          () => {
            this.drinks--;
            this.vitals = drink(this.vitals);
            this.onMessage(`Warm tea. ${this.drinks} drinks left.`, 'info');
          },
          back,
        );
    } else if (i.justPressed('KeyR')) {
      if (this.medkits <= 0) this.onMessage('No medical kit.', 'warn');
      else
        this.startBusy(
          'Taking dexamethasone',
          2,
          () => {
            this.medkits--;
            this.vitals = takeMedicine(this.vitals);
            this.onMessage(
              'Dexamethasone kicks in. It buys you time, not a cure: go down.',
              'good',
            );
          },
          back,
        );
    } else if (i.justPressed('KeyE') && this.mode !== 'tent') {
      this.placeAnchor();
    } else if (i.justPressed('KeyQ') && this.mode === 'move') {
      this.probe();
    } else if (i.justPressed('KeyT')) {
      this.toggleTent();
    } else if (
      i.justPressed('KeyC') &&
      (this.mode === 'move' || this.mode === 'rest' || this.mode === 'hanging')
    ) {
      const p = this.local.position;
      if (this.mode === 'rest') this.mode = 'move';
      else if (this.mode === 'hanging') {
        this.mode = 'rest';
        this.onMessage('You hang in your harness and rest.', 'info');
      } else if (slopeAt(p.x, p.z) >= TECHNICAL_SLOPE_DEG && !this.clipped) {
        this.onMessage('Too steep to sit here. Place an anchor (E) to hang and rest.', 'warn');
      } else {
        this.mode = 'rest';
        this.onMessage('You sit and catch your breath.', 'info');
      }
    }
  }

  private setFlow(dir: 1 | -1): void {
    if (!has(this.loadout, 'oxygenMask') || !has(this.loadout, 'oxygenBottle')) {
      this.onMessage('No oxygen system.', 'warn');
      return;
    }
    this.vitals = changeFlow(this.vitals, dir);
    this.onMessage(`Oxygen flow ${this.vitals.o2Flow} L/min.`, 'info');
  }

  private placeAnchor(): void {
    if (!has(this.loadout, 'harness') || !has(this.loadout, 'rope')) {
      this.onMessage('You need a harness and a rope to protect yourself with anchors.', 'warn');
      return;
    }
    if (this.anchorsLeft <= 0) {
      this.onMessage('No anchors left.', 'warn');
      return;
    }
    const after = this.mode === 'hanging' ? 'hanging' : 'move';
    this.startBusy(
      'Placing ice screw',
      2.5,
      () => {
        this.anchorsLeft--;
        this.anchorsPlaced++;
        const pos = this.local.position.clone().addInPlaceFromFloats(0, 1, 0);
        const mesh = CreateCylinder('anchor', { height: 0.35, diameter: 0.06 }, this.scene);
        mesh.position.copyFrom(pos);
        mesh.rotation.x = Math.PI / 2.5;
        const mat = new StandardMaterial('anchor-mat', this.scene);
        mat.diffuseColor = new Color3(0.95, 0.5, 0.1);
        mat.emissiveColor = new Color3(0.3, 0.12, 0);
        mesh.material = mat;
        const anchor = { pos, mesh };
        this.onEvent({ type: 'anchor', x: pos.x, y: pos.y, z: pos.z });
        this.anchors.push(anchor);
        this.clipped = anchor;
        this.onMessage(
          `Anchor placed and clipped. ${this.anchorsLeft} left. Your rope reaches ${ROPE_LENGTH} m.`,
          'good',
        );
      },
      after,
    );
  }

  private probe(): void {
    if (!has(this.loadout, 'iceAxe')) {
      this.onMessage('You need an ice axe to probe the snow.', 'warn');
      return;
    }
    this.startBusy('Probing', 1, () => {
      const p = this.local.position;
      let found = 0;
      for (const c of CREVASSES) {
        if (!c.hidden || this.revealed.has(c.id)) continue;
        if (Math.hypot(c.x - p.x, c.z - p.z) < c.length / 2 + 8) {
          this.revealed.add(c.id);
          this.world.showCrevasse(c);
          found++;
        }
      }
      this.onMessage(
        found ? 'Your axe plunges through! A hidden crevasse.' : 'The snow feels solid here.',
        found ? 'warn' : 'info',
      );
    });
  }

  private toggleTent(): void {
    if (this.mode === 'tent') {
      this.startBusy('Packing the tent', 3, () => {
        this.tentMesh?.dispose();
        this.tentMesh = null;
        this.local.setVisible(true);
        this.onMessage('Tent packed. Back out into the wind.', 'info');
      });
      return;
    }
    if (!has(this.loadout, 'tent')) {
      this.onMessage('You did not bring a tent.', 'warn');
      return;
    }
    const p = this.local.position;
    if (this.mode !== 'move' || slopeAt(p.x, p.z) > 18 || crevasseAt(p.x, p.z, 2)) {
      this.onMessage('Find flatter, safer ground to pitch the tent.', 'warn');
      return;
    }
    this.startBusy(
      'Pitching the tent',
      5,
      () => {
        this.tentMesh = this.world.makeTent('my-tent', new Color3(0.95, 0.6, 0.1));
        this.tentMesh.position.copyFrom(this.local.position);
        this.tentMesh.rotation.y = this.local.heading + Math.PI / 2;
        this.onMessage('Inside the tent, out of the wind. T to pack up, G to melt snow.', 'good');
      },
      'tent',
    );
  }

  // ── Movement ───────────────────────────────────────────────────────────────

  private carriedWeight(): number {
    // Food, water and oxygen get lighter as you use them.
    let kg = totalWeight(this.loadout);
    kg -= (count(this.loadout, 'food') - this.food) * 0.5;
    kg -= (count(this.loadout, 'water') * DRINKS_PER_THERMOS - this.drinks) * 0.5;
    kg -=
      (count(this.loadout, 'oxygenBottle') - Math.ceil(this.vitals.o2Gas / O2_PER_BOTTLE)) * 3.3;
    return Math.max(0, kg);
  }

  private moveLocal(dt: number, weather: Weather): Activity {
    const p = this.local.position;
    const raw = this.input.axes();
    // Hypoxia slows reactions: the controls lag behind your fingers.
    const response = this.vitals.spo2 > 68 ? 14 : 2 + (this.vitals.spo2 - 50) * 0.6;
    const k = Math.min(1, dt * Math.max(1.5, response));
    this.smoothedAxes.forward += (raw.forward - this.smoothedAxes.forward) * k;
    this.smoothedAxes.right += (raw.right - this.smoothedAxes.right) * k;
    const { forward, right } = this.smoothedAxes;
    const slopeHere = slopeAt(p.x, p.z);
    this.lean = Math.min(1, slopeHere / 60);
    this.hint = this.contextHint(slopeHere);

    if (this.vitals.exhausted > 0 || Math.hypot(forward, right) < 0.05) {
      this.speedNow = 0;
      return 'idle';
    }

    const camForward = p.subtract(this.camera.position);
    camForward.y = 0;
    camForward.normalize();
    const camRight = new Vector3(camForward.z, 0, -camForward.x);
    const dir = camForward.scale(forward).addInPlace(camRight.scale(right));
    const mag = Math.min(1, dir.length());
    dir.normalize();

    const step = 0.4;
    const grade = (heightAt(p.x + dir.x * step, p.z + dir.z * step) - heightAt(p.x, p.z)) / step;
    const moveSlope = (Math.atan(Math.abs(grade)) * 180) / Math.PI;
    const uphill = grade > 0;
    const surface = surfaceAt(p.x, p.z);
    const technical = Math.max(slopeHere, moveSlope) >= TECHNICAL_SLOPE_DEG;
    const hasAxe = has(this.loadout, 'iceAxe');
    const hasCrampons = has(this.loadout, 'crampons');

    if (technical && uphill && !hasAxe) {
      this.speedNow = 0;
      this.hint = 'Too steep to climb without an ice axe.';
      return 'idle';
    }

    let speed: number;
    let activity: Activity;
    if (technical) {
      speed = CLIMB_SPEED;
      activity = 'climb';
    } else if (Math.max(slopeHere, moveSlope) >= STEEP_SNOW_DEG) {
      speed = STEEP_SPEED;
      activity = 'steep';
    } else {
      speed = WALK_SPEED;
      activity = 'walk';
    }
    if (!hasCrampons && (surface === 'ice' || surface === 'steepSnow')) speed *= 0.55;
    if (this.input.sprint && activity === 'walk') speed *= SPRINT_MULTIPLIER;
    speed *= 1 - (this.vitals.frostbite / 100) * 0.4;
    speed *= Math.max(0.6, 1 - Math.max(0, this.carriedWeight() - 16) * 0.02);
    if (this.vitals.stamina < 10) speed *= 0.5;
    // Walking straight into a gale.
    const headwind = -(Math.sin(weather.windDir) * dir.x + Math.cos(weather.windDir) * dir.z);
    speed *= 1 - Math.max(0, headwind) * Math.min(0.35, weather.windKmh / 250);
    speed *= mag;

    // Speed is along the slope; convert to ground distance.
    const horizontal = speed / Math.sqrt(1 + grade * grade);
    const next = clampToTerrain(p.x + dir.x * horizontal * dt, p.z + dir.z * horizontal * dt);
    let heading = this.local.heading;
    if (technical) {
      // Face into the slope while climbing, whichever way you move.
      const down = downhillAt(p.x, p.z);
      heading = turnTowards(heading, Math.atan2(-down.x, -down.z), dt);
    } else {
      heading = turnTowards(heading, Math.atan2(dir.x, dir.z), dt);
    }
    this.local.setPose(next.x, heightAt(next.x, next.z), next.z, heading);
    this.speedNow = speed;

    // Keep the climber's last safe spot for crevasse rescues.
    if (!crevasseAt(next.x, next.z, 1.5)) this.lastSafe.copyFrom(this.local.position);

    // Out of rope: unclip.
    if (this.clipped && Vector3.Distance(this.clipped.pos, this.local.position) > ROPE_LENGTH) {
      this.clipped = null;
      this.onMessage(
        'Out of rope. You unclip. Place another anchor (E) to stay protected.',
        'warn',
      );
    }

    // Crevasses.
    if (!onLadder(next.x, next.z)) {
      const c = crevasseAt(next.x, next.z);
      if (c) {
        this.fallIntoCrevasse(c);
        return 'idle';
      }
    }

    // Slips: ice without crampons, tired legs, thin air.
    let slipRate = 0;
    const s = surfaceAt(next.x, next.z);
    if (s === 'ice' && !hasCrampons) slipRate += 0.35;
    if (s === 'steepSnow' && !hasCrampons) slipRate += 0.05;
    if (technical && this.vitals.stamina < 15) slipRate += 0.15;
    if (technical && this.vitals.spo2 < 58) slipRate += 0.05;
    if (technical && this.vitals.warmth < 35) slipRate += 0.05;
    if (slipRate > 0 && Math.random() < slipRate * dt)
      this.slip(s === 'ice' && !hasCrampons ? 'ice' : 'tired');

    return activity;
  }

  private contextHint(slope: number): string {
    const p = this.local.position;
    if (slope >= TECHNICAL_SLOPE_DEG) {
      if (!has(this.loadout, 'iceAxe'))
        return 'Steep ground. Without an ice axe you cannot climb up.';
      if (!this.clipped && has(this.loadout, 'rope') && this.anchorsLeft > 0)
        return 'Technical ground. E: place an anchor so a fall is caught.';
      return 'Technical ground: climbing.';
    }
    const near = this.nearCrevasseHint();
    if (near) return near;
    if (p.z > -66 && p.z < -26 && !this.revealed.size)
      return 'Crevasse field. Q: probe ahead with your axe. Use the ladder.';
    if (this.vitals.o2Gas > 0 && this.vitals.o2Flow === 0 && has(this.loadout, 'oxygenMask'))
      return 'Oxygen off. ] to turn it on.';
    if (this.vitals.energy < 30 && this.food > 0) return 'Hungry. F: eat.';
    if (this.vitals.hydration < 30 && this.drinks > 0) return 'Thirsty. G: drink.';
    if (this.vitals.stamina < 25) return 'C: sit and rest.';
    return '';
  }

  /** When standing at the lip of a visible crevasse, point the way to the ladder. */
  private nearCrevasseHint(): string {
    const p = this.local.position;
    if (onLadder(p.x, p.z)) return 'On the ladder. Keep walking straight across.';
    const c = crevasseAt(p.x, p.z, 4);
    if (!c || (c.hidden && !this.revealed.has(c.id))) return '';
    const ladder = LADDERS.find((l) => l.crevasseId === c.id);
    if (!ladder) {
      return 'Crevasse ahead. It is short: walk around one end (it is too wide to jump).';
    }
    const dx = ladder.x - p.x;
    if (Math.abs(dx) < ladder.width / 2) {
      return 'Ladder ahead. Walk straight across it (W).';
    }
    // Left or right as the player sees it, from the camera.
    const camF = p.subtract(this.camera.position);
    const camRightX = camF.z / (Math.hypot(camF.x, camF.z) || 1);
    const side = dx * camRightX > 0 ? 'right' : 'left';
    return `Crevasse! You can't jump it. The ladder is ${Math.round(Math.abs(dx))} m to your ${side} (orange glowing posts). Walk along the edge to it.`;
  }

  /** Lose footing. Clipped to an anchor: a short fall onto the rope. Otherwise: a slide. */
  private slip(reason: 'ice' | 'tired' | 'gust' | 'exhaustion' | 'rock'): void {
    const p = this.local.position;
    this.falls++;
    this.onEvent({ type: 'fall' });
    const messages = {
      ice: 'Your boots skate on bare ice. You fall!',
      tired: 'Your legs give way. You fall!',
      gust: 'You are blown off your feet!',
      exhaustion: 'Too exhausted to hold on. You fall!',
      rock: 'The rock knocks you off the face!',
    };
    this.onMessage(messages[reason], 'danger');
    const down = downhillAt(p.x, p.z);
    this.fall = { speed: 1, startY: p.y, dir: new Vector3(down.x, 0, down.z) };
    this.mode = 'fall';
    this.busy = null;
  }

  private updateFall(dt: number): void {
    const p = this.local.position;
    const slope = slopeAt(p.x, p.z);
    const rad = (slope * Math.PI) / 180;
    const arresting = this.input.held('Space') && has(this.loadout, 'iceAxe') && slope < 55;
    const mu = arresting ? 1.6 : 0.22;
    const accel = GRAVITY * (Math.sin(rad) - mu * Math.cos(rad));
    this.fall.speed = Math.max(0, Math.min(18, this.fall.speed + accel * dt));
    this.hint = has(this.loadout, 'iceAxe')
      ? 'HOLD SPACE to self-arrest with your ice axe!'
      : 'Falling!';
    const down = downhillAt(p.x, p.z);
    this.fall.dir.set(down.x, 0, down.z);
    const horizontal = this.fall.speed / Math.sqrt(1 + Math.tan(rad) ** 2);
    const next = clampToTerrain(p.x + down.x * horizontal * dt, p.z + down.z * horizontal * dt);
    this.local.setPose(next.x, heightAt(next.x, next.z), next.z, Math.atan2(-down.x, -down.z));
    this.speedNow = this.fall.speed;

    // Caught by the rope.
    if (this.clipped && this.local.position.y < this.clipped.pos.y - 2.5) {
      const dropped = this.fall.startY - this.local.position.y;
      this.vitals = injure(
        this.vitals,
        Math.max(0, dropped - 3) * 0.8,
        'fall',
        has(this.loadout, 'helmet'),
      );
      this.mode = 'hanging';
      this.onMessage('The rope comes tight. Your anchor holds! Move to climb again.', 'good');
      this.checkDeath();
      return;
    }
    const c = crevasseAt(next.x, next.z);
    if (c && !onLadder(next.x, next.z)) {
      this.fallIntoCrevasse(c);
      return;
    }
    if (this.fall.speed < 0.3 && slope < TECHNICAL_SLOPE_DEG) {
      const dropped = this.fall.startY - this.local.position.y;
      const damage = Math.max(0, dropped - 2) * 1.6;
      this.vitals = injure(this.vitals, damage, 'fall', has(this.loadout, 'helmet'));
      this.mode = 'move';
      this.onMessage(
        arresting
          ? `Self-arrest! You stop after ${Math.round(dropped)} m.`
          : `You come to a stop ${Math.round(dropped)} m lower.`,
        damage > 20 ? 'danger' : 'warn',
      );
      this.checkDeath();
    }
  }

  private fallIntoCrevasse(c: Crevasse): void {
    if (!this.revealed.has(c.id)) {
      this.revealed.add(c.id);
      this.world.showCrevasse(c);
    }
    // A slide that ends in a crevasse hurts twice.
    if (this.mode === 'fall') {
      const dropped = this.fall.startY - this.local.position.y;
      this.vitals = injure(
        this.vitals,
        Math.max(0, dropped - 2) * 1.6,
        'fall',
        has(this.loadout, 'helmet'),
      );
    } else {
      this.falls++;
    }
    this.onEvent({ type: 'crevasse' });
    const p = this.local.position;
    const surface = heightAt(p.x, p.z);
    const caught = this.clipped && Vector3.Distance(this.clipped.pos, p) < ROPE_LENGTH;
    const floorY = surface - (caught ? 2 : c.depth);
    this.crevasse = { c, floorY, progress: 0, exit: this.lastSafe.clone() };
    this.local.setPose(p.x, floorY, p.z, this.local.heading);
    this.mode = 'crevasse';
    this.busy = null;
    if (caught) {
      this.onMessage(
        'The snow bridge collapses! Your rope catches you just below the lip.',
        'warn',
      );
    } else {
      this.vitals = injure(this.vitals, 22, 'crevasse', has(this.loadout, 'helmet'));
      this.onMessage(
        `The snow gives way! You fall ${Math.round(c.depth)} m into a crevasse.`,
        'danger',
      );
      this.checkDeath();
    }
  }

  /** Climb out of a crevasse: hold W with an ice axe. A teammate at the lip makes it faster. */
  private updateCrevasse(dt: number): Activity {
    const cr = this.crevasse;
    if (!cr) return 'idle';
    const p = this.local.position;
    const helper = [...this.remotes.values()].some(
      (r) =>
        Math.hypot(r.climber.position.x - p.x, r.climber.position.z - p.z) < 6 &&
        r.act !== ClimberAction.Crevasse,
    );
    const hasAxe = has(this.loadout, 'iceAxe');
    const shallow = p.y > heightAt(p.x, p.z) - 3;
    this.hint = helper
      ? 'A teammate throws you a rope! Hold W to climb out.'
      : hasAxe
        ? 'Hold W to climb out with your ice axe.'
        : 'No ice axe: you cannot climb out alone. Wait for a teammate or call a rescue.';
    if (
      this.input.axes().forward > 0 &&
      this.vitals.exhausted <= 0 &&
      (hasAxe || helper || shallow) &&
      this.vitals.stamina > 1
    ) {
      const rate = (shallow ? 0.35 : 0.08) * (helper ? 3 : 1);
      cr.progress += rate * dt;
      const surface = heightAt(p.x, p.z);
      this.local.setPose(
        p.x,
        cr.floorY + (surface - cr.floorY) * Math.min(1, cr.progress),
        p.z,
        this.local.heading,
      );
      this.speedNow = 0.5;
      if (cr.progress >= 1) {
        const e = cr.exit;
        this.local.setPose(e.x, heightAt(e.x, e.z), e.z, this.local.heading);
        this.crevasse = null;
        this.mode = 'move';
        this.onMessage('You haul yourself over the lip and roll onto solid snow.', 'good');
      }
      return 'climb';
    }
    this.speedNow = 0;
    return 'hanging';
  }

  private checkDeath(): void {
    if (this.vitals.health <= 0) this.onBodyEvent('died');
  }

  // ── Rockfall ───────────────────────────────────────────────────────────────

  private updateRockfall(dt: number, hour: number): void {
    const p = this.local.position;
    if (p.z < 30 || p.z > 72) return;
    // The sun loosens the rock in the afternoon.
    this.nextRockfall -= dt * (hour > 11 ? 2 : 1);
    if (this.nextRockfall > 0) return;
    this.nextRockfall = 25 + Math.random() * 30;
    this.onMessage('ROCKFALL! Stones whistle down the face!', 'danger');
    const mat = new StandardMaterial('falling-rock', this.scene);
    mat.diffuseColor = new Color3(0.25, 0.22, 0.22);
    for (let k = 0; k < 4; k++) {
      const mesh = CreatePolyhedron(
        'falling-rock',
        { type: 1, size: 0.25 + Math.random() * 0.25 },
        this.scene,
      );
      mesh.material = mat;
      const x = p.x + (Math.random() - 0.5) * 10;
      const z = 72 + Math.random() * 4;
      this.rocks.push({
        mesh,
        x,
        z,
        y: heightAt(x, z) + 1,
        speed: 8 + Math.random() * 6,
        hit: false,
      });
    }
  }

  private updateRocks(dt: number): void {
    const p = this.local.position;
    for (const r of this.rocks) {
      const down = downhillAt(r.x, r.z);
      r.x += down.x * r.speed * dt;
      r.z += down.z * r.speed * dt;
      r.y = heightAt(r.x, r.z) + 0.3 + Math.abs(Math.sin(r.z * 0.8)) * 0.8;
      r.mesh.position.set(r.x, r.y, r.z);
      r.mesh.rotation.x += dt * 8;
      if (
        !r.hit &&
        this.inExpedition &&
        Math.hypot(r.x - p.x, r.z - p.z) < 1.1 &&
        Math.abs(r.y - p.y - 1) < 1.5
      ) {
        r.hit = true;
        this.onEvent({ type: 'hit' });
        this.vitals = injure(this.vitals, 18, 'rockfall', has(this.loadout, 'helmet'));
        this.onMessage(
          has(this.loadout, 'helmet') ? 'A rock cracks off your helmet!' : 'A rock hits you!',
          'danger',
        );
        if (this.mode === 'move' && !this.clipped && Math.random() < 0.5) this.slip('rock');
        this.checkDeath();
      }
    }
    this.rocks = this.rocks.filter((r) => {
      if (r.z < 20) {
        r.mesh.dispose();
        return false;
      }
      return true;
    });
  }

  private updateRope(): void {
    if (this.clipped && this.inExpedition) {
      const points = [this.clipped.pos, this.local.harnessPoint()];
      this.ropeLine = CreateLines(
        'rope',
        { points, updatable: true, instance: this.ropeLine ?? undefined },
        this.scene,
      );
      this.ropeLine.color = new Color3(0.2, 0.55, 0.95);
      this.ropeLine.setEnabled(true);
    } else {
      this.ropeLine?.setEnabled(false);
    }
  }

  // ── Animation state and HUD ────────────────────────────────────────────────

  private currentAction(): ClimberAction {
    const p = this.local.position;
    switch (this.mode) {
      case 'fall':
        return ClimberAction.Fall;
      case 'crevasse':
        return ClimberAction.Crevasse;
      case 'hanging':
        return ClimberAction.Hanging;
      case 'rest':
        return slopeAt(p.x, p.z) >= TECHNICAL_SLOPE_DEG
          ? ClimberAction.Hanging
          : ClimberAction.Rest;
      case 'tent':
        return ClimberAction.Tent;
      case 'dead':
        return ClimberAction.Collapsed;
      case 'summit':
        return ClimberAction.Summit;
      case 'busy':
        return slopeAt(p.x, p.z) >= TECHNICAL_SLOPE_DEG
          ? ClimberAction.Hanging
          : ClimberAction.Idle;
      default:
        if (this.vitals.exhausted > 0) return ClimberAction.Rest;
        if (this.speedNow < 0.05) return ClimberAction.Idle;
        return slopeAt(p.x, p.z) >= TECHNICAL_SLOPE_DEG ? ClimberAction.Climb : ClimberAction.Walk;
    }
  }

  private gearBits(): number {
    const l = this.loadout;
    let bits = 0;
    if (has(l, 'iceAxe')) bits |= GearBits.iceAxe;
    if (has(l, 'crampons')) bits |= GearBits.crampons;
    if (has(l, 'oxygenMask') && this.vitals.o2Gas > 0) bits |= GearBits.oxygen;
    if (has(l, 'rope')) bits |= GearBits.rope;
    if (has(l, 'helmet')) bits |= GearBits.helmet;
    if (has(l, 'downSuit')) bits |= GearBits.downSuit;
    if (has(l, 'headlamp') && this.inExpedition && daylight(this.hourNow()) < 0.6)
      bits |= GearBits.headlampOn;
    return bits;
  }

  hudState(): HudState {
    const p = this.local.position;
    const weather = this.weatherNow();
    const altitude = altitudeAt(p.y);
    const hour = this.inExpedition ? this.hourNow() : 10;
    let surface: HudState['surface'] = surfaceAt(p.x, p.z);
    if (this.mode === 'crevasse') surface = 'crevasse';
    else if (onLadder(p.x, p.z) && crevasseAt(p.x, p.z)) surface = 'ladder';
    return {
      vitals: this.vitals,
      altitude,
      hour,
      tempC: airTemperature(altitude, hour, weather.storm),
      windKmh: this.mode === 'tent' ? 0 : weather.windKmh * weather.gust,
      weather,
      surface,
      slope: slopeAt(p.x, p.z),
      mode: this.mode,
      busy: this.busy
        ? { label: this.busy.label, progress: 1 - this.busy.left / this.busy.total }
        : null,
      inventory: {
        food: this.food,
        drinks: this.drinks,
        anchors: this.anchorsLeft,
        medkits: this.medkits,
        bottles: Math.ceil(this.vitals.o2Gas / O2_PER_BOTTLE),
      },
      hasMask: has(this.loadout, 'oxygenMask'),
      clipped: !!this.clipped,
      ropeLeft: this.clipped ? Math.max(0, ROPE_LENGTH - Vector3.Distance(this.clipped.pos, p)) : 0,
      summited: this.summited,
      hint: this.hint,
      crevasseProgress: this.crevasse?.progress ?? 0,
      canCallRescue: this.inExpedition && this.mode !== 'dead',
    };
  }

  // ── Networking ─────────────────────────────────────────────────────────────

  private maybeSend(): void {
    const now = performance.now();
    const p = this.local.position;
    const act = this.inExpedition ? this.currentAction() : ClimberAction.Idle;
    const moved =
      p.x !== this.lastSent.x ||
      p.z !== this.lastSent.z ||
      this.local.heading !== this.lastSent.heading ||
      act !== this.lastSent.act;
    const interval = 1000 / (moved ? SEND_RATE_HZ : IDLE_SEND_RATE_HZ);
    if (now - this.lastSent.time < interval) return;

    const state: ClimberState = {
      id: this.self.id,
      name: this.self.name,
      x: round(p.x),
      y: round(p.y),
      z: round(p.z),
      heading: round(this.local.heading),
      t: Math.round(now),
      act,
      gear: this.gearBits(),
    };
    if (this.clipped)
      state.anchor = [
        round(this.clipped.pos.x),
        round(this.clipped.pos.y),
        round(this.clipped.pos.z),
      ];
    this.transport.sendState(state);
    this.lastSent = { time: now, x: p.x, z: p.z, heading: this.local.heading, act };
  }

  private onRemoteState(state: ClimberState): void {
    let remote = this.remotes.get(state.id);
    if (!remote) {
      remote = {
        climber: new ClimberModel(this.scene, state.id, state.name),
        buffer: new SnapshotBuffer(),
        act: ClimberAction.Idle,
        last: new Vector3(state.x, state.y, state.z),
        speed: 0,
        rope: null,
        anchor: null,
        name: state.name,
      };
      this.remotes.set(state.id, remote);
    }
    remote.buffer.push(state, performance.now());
    remote.act = state.act ?? ClimberAction.Walk;
    remote.anchor = state.anchor ?? null;
    if (state.gear !== undefined) remote.climber.setGear(state.gear);
  }

  private drawRemotes(dt: number): void {
    const renderTime = performance.now() - INTERPOLATION_DELAY_MS;
    for (const r of this.remotes.values()) {
      const pose = r.buffer.sample(renderTime);
      if (!pose) continue;
      r.climber.setPose(pose.x, pose.y, pose.z, pose.heading);
      const moved = Math.hypot(pose.x - r.last.x, pose.z - r.last.z, pose.y - r.last.y);
      r.speed += ((dt > 0 ? moved / dt : 0) - r.speed) * Math.min(1, dt * 6);
      r.last.set(pose.x, pose.y, pose.z);
      let act = r.act;
      // Older clients don't send an action: infer walking from movement.
      if ((act === ClimberAction.Walk || act === ClimberAction.Climb) && r.speed < 0.05)
        act = ClimberAction.Idle;
      r.climber.animate(dt, act, r.speed, Math.min(1, slopeAt(pose.x, pose.z) / 60));
      r.climber.setVisible(act !== ClimberAction.Tent);
      const inHole = act === ClimberAction.Crevasse;
      for (const m of r.climber.root.getChildMeshes()) m.renderingGroupId = inHole ? 1 : 0;
      if (r.anchor) {
        const points = [new Vector3(...r.anchor), r.climber.harnessPoint()];
        r.rope = CreateLines(
          `rope-${r.climber.root.name}`,
          { points, updatable: true, instance: r.rope ?? undefined },
          this.scene,
        );
        r.rope.color = new Color3(0.95, 0.3, 0.2);
        r.rope.setEnabled(true);
      } else {
        r.rope?.setEnabled(false);
      }
    }
  }

  private removeRemote(id: string): void {
    const r = this.remotes.get(id);
    r?.climber.dispose();
    r?.rope?.dispose();
    this.remotes.delete(id);
  }

  /** Remote climbers for the HUD's team list: name, altitude and what they're doing. */
  teamStatus(): { name: string; altitude: number; act: ClimberAction }[] {
    return [...this.remotes.values()].map((r) => ({
      name: r.name,
      altitude: Math.round(altitudeAt(r.climber.position.y)),
      act: r.act,
    }));
  }
}

function turnTowards(heading: number, target: number, dt: number): number {
  let dh = target - heading;
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  return heading + dh * Math.min(1, TURN_RATE * dt);
}

export function formatHour(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function deathMessage(cause: DamageCause | null): string {
  switch (cause) {
    case 'hypoxia':
      return 'Starved of oxygen, your brain swells (HACE). You sit down in the snow and do not get up.';
    case 'cold':
      return 'Hypothermia. You stop shivering, and then you stop.';
    case 'fall':
      return 'The fall was too long.';
    case 'crevasse':
      return 'The crevasse was too deep.';
    case 'rockfall':
      return 'Struck by rockfall.';
    case 'starvation':
    case 'dehydration':
      return 'Your body ran out of fuel and water.';
    case 'frostbite':
      return 'Frostbite and cold overwhelm you.';
    default:
      return 'You collapse on the mountain.';
  }
}

const round = (v: number) => Math.round(v * 1000) / 1000;
