import '@babylonjs/core/Culling/ray'; // side effect: picking support used by the camera
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Scene } from '@babylonjs/core/scene';
import {
  BASE_ALTITUDE_M,
  IDLE_SEND_RATE_HZ,
  INTERPOLATION_DELAY_MS,
  SEND_RATE_HZ,
  SPAWN_Z,
  SnapshotBuffer,
  TERRAIN_SIZE,
  TERRAIN_SUBDIVISIONS,
  clampToTerrain,
  heightAt,
  type ClimberState,
  type PlayerInfo,
} from '@summit/shared';
import type { RoomTransport } from '../net/RoomTransport';
import { Climber } from './Climber';
import { Input } from './Input';

const WALK_SPEED = 3; // m/s on flat ground
const SPRINT_MULTIPLIER = 1.8;
const TURN_RATE = 10; // how fast the climber turns to face its movement, per second

interface Remote {
  climber: Climber;
  buffer: SnapshotBuffer;
}

export class Game {
  readonly engine: Engine;
  readonly scene: Scene;
  private camera: ArcRotateCamera;
  private input = new Input();
  private local: Climber;
  private remotes = new Map<string, Remote>();
  private lastSent = { time: -Infinity, x: NaN, z: NaN, heading: NaN };

  constructor(
    canvas: HTMLCanvasElement,
    private readonly self: PlayerInfo,
    private readonly transport: RoomTransport,
  ) {
    this.engine = new Engine(canvas, true, { stencil: true, preserveDrawingBuffer: false }, true);
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.61, 0.76, 0.9, 1);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.004;
    this.scene.fogColor = new Color3(0.78, 0.86, 0.94);

    const hemi = new HemisphericLight('sky', new Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.45;
    hemi.groundColor = new Color3(0.45, 0.5, 0.6);
    const sun = new DirectionalLight('sun', new Vector3(-0.8, -0.6, 0.4), this.scene);
    sun.intensity = 0.9;

    this.buildTerrain();
    this.buildSummitFlag();
    this.scatterRocks();

    // Spawn at the bottom of the slope, spread out a little so players don't overlap.
    const spawnX = (Math.random() - 0.5) * 10;
    this.local = new Climber(this.scene, self.id, self.name);
    this.local.setPose(spawnX, heightAt(spawnX, SPAWN_Z), SPAWN_Z, 0);

    this.camera = new ArcRotateCamera(
      'camera',
      -Math.PI / 2,
      Math.PI / 2.5,
      14,
      this.local.position.clone(),
      this.scene,
    );
    this.camera.lowerRadiusLimit = 4;
    this.camera.upperRadiusLimit = 40;
    this.camera.upperBetaLimit = Math.PI / 2.05;
    this.camera.wheelDeltaPercentage = 0.01;
    this.camera.attachControl(true);
    // Arrow keys move the climber, not the camera.
    this.camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');

    transport.onState((s) => this.onRemoteState(s));
    transport.onPlayerLeft((id) => this.removeRemote(id));

    this.scene.onBeforeRenderObservable.add(() => this.update());
    window.addEventListener('resize', () => this.engine.resize());
  }

  start(): void {
    this.engine.runRenderLoop(() => this.scene.render());
  }

  /** Altitude in metres for the HUD. */
  get altitude(): number {
    return Math.round(BASE_ALTITUDE_M + this.local.position.y);
  }

  dispose(): void {
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }

  private buildTerrain(): void {
    const ground = CreateGround(
      'slope',
      {
        width: TERRAIN_SIZE,
        height: TERRAIN_SIZE,
        subdivisions: TERRAIN_SUBDIVISIONS,
        updatable: true,
      },
      this.scene,
    );
    const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < positions.length; i += 3) {
      positions[i + 1] = heightAt(positions[i]!, positions[i + 2]!);
    }
    const indices = ground.getIndices()!;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    ground.updateVerticesData(VertexBuffer.PositionKind, positions);
    ground.updateVerticesData(VertexBuffer.NormalKind, normals);
    ground.refreshBoundingInfo();

    const snow = new StandardMaterial('snow', this.scene);
    snow.diffuseColor = new Color3(0.84, 0.88, 0.96);
    snow.specularColor = new Color3(0.15, 0.15, 0.2);
    ground.material = snow;
  }

  private buildSummitFlag(): void {
    const z = TERRAIN_SIZE / 2 - 8;
    const y = heightAt(0, z);
    const pole = CreateCylinder('flag-pole', { height: 4, diameter: 0.1 }, this.scene);
    pole.position.set(0, y + 2, z);
    const flag = CreatePlane('flag', { width: 1.4, height: 0.9 }, this.scene);
    flag.position.set(0.7, y + 3.5, z);
    const mat = new StandardMaterial('flag-mat', this.scene);
    mat.diffuseColor = new Color3(0.9, 0.2, 0.2);
    mat.backFaceCulling = false;
    flag.material = mat;
  }

  /** Dark rocks poking out of the snow give a sense of scale and slope. */
  private scatterRocks(): void {
    const rockMat = new StandardMaterial('rock', this.scene);
    rockMat.diffuseColor = new Color3(0.28, 0.27, 0.3);
    rockMat.specularColor = Color3.Black();
    // Deterministic layout so every player sees the same rocks.
    let seed = 8849;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const half = TERRAIN_SIZE / 2 - 4;
    for (let i = 0; i < 70; i++) {
      const x = (rand() * 2 - 1) * half;
      const z = (rand() * 2 - 1) * half;
      if (Math.abs(x) < 6 && z < SPAWN_Z + 10) continue; // keep the spawn clear
      const size = 0.6 + rand() * 2.4;
      const rock = CreateBox(`rock-${i}`, { size }, this.scene);
      rock.scaling.set(1 + rand(), 0.5 + rand() * 0.6, 1 + rand());
      rock.rotation.set(rand(), rand() * Math.PI, rand() * 0.5);
      rock.position.set(x, heightAt(x, z) + size * 0.15, z);
      rock.material = rockMat;
      rock.freezeWorldMatrix();
    }
  }

  private update(): void {
    const dt = Math.min(this.engine.getDeltaTime() / 1000, 0.1);
    this.moveLocal(dt);
    this.camera.target.copyFrom(this.local.position).addInPlaceFromFloats(0, 1.2, 0);
    this.maybeSend();
    this.drawRemotes();
  }

  private moveLocal(dt: number): void {
    const { forward, right } = this.input.axes();
    if (forward === 0 && right === 0) return;

    // Move relative to where the camera looks, flattened onto the ground plane.
    const camForward = this.local.position.subtract(this.camera.position);
    camForward.y = 0;
    camForward.normalize();
    const camRight = new Vector3(camForward.z, 0, -camForward.x);
    const dir = camForward.scale(forward).addInPlace(camRight.scale(right)).normalize();

    const p = this.local.position;
    // Uphill is slower, downhill a bit faster. A taste of M2's stamina rules.
    const ahead = heightAt(p.x + dir.x, p.z + dir.z) - heightAt(p.x, p.z);
    const slopeFactor = Math.min(1.3, Math.max(0.35, 1 - ahead * 0.6));
    const speed = WALK_SPEED * slopeFactor * (this.input.sprint ? SPRINT_MULTIPLIER : 1);

    const next = clampToTerrain(p.x + dir.x * speed * dt, p.z + dir.z * speed * dt);
    const targetHeading = Math.atan2(dir.x, dir.z);
    let dh = targetHeading - this.local.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const heading = this.local.heading + dh * Math.min(1, TURN_RATE * dt);

    this.local.setPose(next.x, heightAt(next.x, next.z), next.z, heading);
  }

  private maybeSend(): void {
    const now = performance.now();
    const p = this.local.position;
    const moved =
      p.x !== this.lastSent.x ||
      p.z !== this.lastSent.z ||
      this.local.heading !== this.lastSent.heading;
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
    };
    this.transport.sendState(state);
    this.lastSent = { time: now, x: p.x, z: p.z, heading: this.local.heading };
  }

  private onRemoteState(state: ClimberState): void {
    let remote = this.remotes.get(state.id);
    if (!remote) {
      remote = {
        climber: new Climber(this.scene, state.id, state.name),
        buffer: new SnapshotBuffer(),
      };
      this.remotes.set(state.id, remote);
    }
    remote.buffer.push(state, performance.now());
  }

  private drawRemotes(): void {
    const renderTime = performance.now() - INTERPOLATION_DELAY_MS;
    for (const { climber, buffer } of this.remotes.values()) {
      const pose = buffer.sample(renderTime);
      if (pose) climber.setPose(pose.x, pose.y, pose.z, pose.heading);
    }
  }

  private removeRemote(id: string): void {
    this.remotes.get(id)?.climber.dispose();
    this.remotes.delete(id);
  }
}

const round = (v: number) => Math.round(v * 1000) / 1000;
