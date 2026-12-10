import '@babylonjs/core/Particles/particleSystemComponent';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { Scene } from '@babylonjs/core/scene';
import {
  CREVASSES,
  LADDERS,
  SPAWN_Z,
  SUMMIT,
  TERRAIN_SIZE,
  TERRAIN_SUBDIVISIONS,
  heightAt,
  slopeAt,
  type Crevasse,
  type Weather,
} from '@summit/shared';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpColor = (a: Color3, b: Color3, t: number) =>
  new Color3(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t));

const SKY_NIGHT = new Color3(0.06, 0.08, 0.17);
const SKY_DAY = new Color3(0.5, 0.7, 0.92);
const SKY_STORM = new Color3(0.62, 0.66, 0.72);

/** The mountain: terrain, crevasses, camp, route markers, lights, sky and snow. */
export class World {
  readonly hemi: HemisphericLight;
  readonly sun: DirectionalLight;
  private snow: ParticleSystem;
  private crevasseMeshes = new Map<number, Mesh>();
  private crevasseMat: StandardMaterial;

  constructor(private readonly scene: Scene) {
    scene.clearColor = new Color4(SKY_DAY.r, SKY_DAY.g, SKY_DAY.b, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.004;
    scene.fogColor = SKY_DAY.clone();

    this.hemi = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
    this.hemi.intensity = 0.5;
    this.hemi.groundColor = new Color3(0.45, 0.5, 0.6);
    this.sun = new DirectionalLight('sun', new Vector3(-0.6, -0.7, 0.4), scene);
    this.sun.intensity = 0.9;

    this.crevasseMat = new StandardMaterial('crevasse', scene);
    this.crevasseMat.diffuseColor = new Color3(0.05, 0.12, 0.25);
    this.crevasseMat.emissiveColor = new Color3(0.02, 0.06, 0.14);
    this.crevasseMat.specularColor = Color3.Black();

    this.buildTerrain();
    for (const c of CREVASSES) if (!c.hidden) this.showCrevasse(c);
    this.buildLadders();
    this.buildCamp();
    this.buildSummit();
    this.buildWands();
    this.scatterRocks();
    this.snow = this.buildSnow();
  }

  private buildTerrain(): void {
    const ground = CreateGround(
      'mountain',
      {
        width: TERRAIN_SIZE,
        height: TERRAIN_SIZE,
        subdivisions: TERRAIN_SUBDIVISIONS,
        updatable: true,
      },
      this.scene,
    );
    const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
    const colors: number[] = [];
    const snow = new Color3(0.94, 0.96, 1);
    const wind = new Color3(0.82, 0.87, 0.96);
    const ice = new Color3(0.55, 0.76, 0.93);
    const rock = new Color3(0.3, 0.28, 0.3);
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i]!;
      const z = positions[i + 2]!;
      positions[i + 1] = heightAt(x, z);
      const s = slopeAt(x, z);
      let c: Color3;
      if (s < 22) c = snow;
      else if (s < 40) c = lerpColor(snow, wind, (s - 22) / 18);
      else c = lerpColor(wind, z > 40 ? rock : ice, Math.min(1, (s - 40) / 10));
      // A little noise so large snowfields don't look like plastic.
      const n = 0.96 + 0.04 * Math.sin(x * 1.7 + z * 2.3) * Math.cos(x * 0.6 - z * 1.1);
      colors.push(c.r * n, c.g * n, c.b * n, 1);
    }
    const indices = ground.getIndices()!;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    ground.updateVerticesData(VertexBuffer.PositionKind, positions);
    ground.updateVerticesData(VertexBuffer.NormalKind, normals);
    ground.setVerticesData(VertexBuffer.ColorKind, colors);
    ground.refreshBoundingInfo();
    ground.isPickable = false;

    const mat = new StandardMaterial('snow', this.scene);
    mat.diffuseColor = Color3.White();
    mat.specularColor = new Color3(0.12, 0.12, 0.16);
    ground.material = mat;
    ground.freezeWorldMatrix();
  }

  /** Draw a crevasse as a dark slit that follows the snow. Hidden ones appear once found. */
  showCrevasse(c: Crevasse): void {
    if (this.crevasseMeshes.has(c.id)) return;
    const segments = Math.max(4, Math.ceil(c.length / 1.5));
    const cos = Math.cos(c.angle);
    const sin = Math.sin(c.angle);
    const positions: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const along = -c.length / 2 + (c.length * i) / segments;
      // Taper the ends so it reads as a crack, not a box.
      const taper = Math.sin((Math.PI * i) / segments) ** 0.5;
      for (const side of [-1, 1]) {
        const across = (side * c.width * Math.max(0.15, taper)) / 2;
        const x = c.x + along * cos - across * sin;
        const z = c.z + along * sin + across * cos;
        positions.push(x, heightAt(x, z) + 0.06, z);
      }
      if (i < segments) {
        const a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const mesh = new Mesh(`crevasse-${c.id}`, this.scene);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    data.normals = normals;
    data.applyToMesh(mesh);
    mesh.material = this.crevasseMat;
    mesh.isPickable = false;
    this.crevasseMeshes.set(c.id, mesh);
  }

  private buildLadders(): void {
    const mat = new StandardMaterial('ladder', this.scene);
    mat.diffuseColor = new Color3(0.75, 0.77, 0.8);
    mat.specularColor = new Color3(0.5, 0.5, 0.5);
    const postMat = new StandardMaterial('ladder-post', this.scene);
    postMat.diffuseColor = new Color3(1, 0.45, 0.05);
    postMat.emissiveColor = new Color3(0.9, 0.35, 0.02); // glows through storms and darkness
    const lineMat = new StandardMaterial('handline', this.scene);
    lineMat.diffuseColor = new Color3(0.95, 0.3, 0.2);
    lineMat.emissiveColor = new Color3(0.5, 0.1, 0.05);
    for (const l of LADDERS) {
      // The ladder spans the slope, so tilt it to rest on both lips.
      const z0 = l.z - 2.4;
      const z1 = l.z + 2.4;
      const y0 = heightAt(l.x, z0) + 0.12;
      const y1 = heightAt(l.x, z1) + 0.12;
      const tilt = -Math.atan2(y1 - y0, z1 - z0);
      const len = Math.hypot(z1 - z0, y1 - y0);
      const midY = (y0 + y1) / 2;
      for (const side of [-1, 1]) {
        const rail = CreateBox(
          'ladder-rail',
          { width: 0.07, height: 0.07, depth: len },
          this.scene,
        );
        rail.position.set(l.x + (side * l.width) / 2, midY, l.z);
        rail.rotation.x = tilt;
        rail.material = mat;
      }
      for (let t = 0; t <= 1.0001; t += 0.1) {
        const rung = CreateBox(
          'ladder-rung',
          { width: l.width, height: 0.05, depth: 0.05 },
          this.scene,
        );
        rung.position.set(l.x, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t);
        rung.material = mat;
      }
      // Tall glowing posts at both ends with hand lines between them.
      for (const side of [-1, 1]) {
        for (const [z, y] of [
          [z0, y0],
          [z1, y1],
        ] as const) {
          const post = CreateCylinder('ladder-post', { height: 2.4, diameter: 0.1 }, this.scene);
          post.position.set(l.x + side * (l.width / 2 + 0.15), y + 1.1, z);
          post.material = postMat;
        }
        const line = CreateCylinder('handline', { height: len, diameter: 0.03 }, this.scene);
        line.rotation.x = Math.PI / 2 + tilt;
        line.position.set(l.x + side * (l.width / 2 + 0.15), midY + 1, l.z);
        line.material = lineMat;
      }
    }
    this.label('Ladder: cross here', LADDERS[0]!.x, LADDERS[0]!.z - 4, 3.2);
  }

  /** Camp 4: a few expedition tents on the flat. */
  private buildCamp(): void {
    const colors = [
      new Color3(0.95, 0.75, 0.1),
      new Color3(0.9, 0.3, 0.15),
      new Color3(0.2, 0.55, 0.3),
      new Color3(0.95, 0.75, 0.1),
    ];
    const spots = [
      [-12, -106],
      [-6, -110],
      [9, -108],
      [15, -103],
      [-17, -98],
    ];
    spots.forEach(([x, z], i) => {
      const tent = this.makeTent(`camp-tent-${i}`, colors[i % colors.length]!);
      tent.position.set(x!, heightAt(x!, z!), z!);
      tent.rotation.y = i * 0.7;
      tent.freezeWorldMatrix();
    });
    // A sign so new players know where they are.
    this.label('Camp 4 · 7,950 m', 0, SPAWN_Z + 6, 2.2);
  }

  /** A dome-ish expedition tent: a low triangular prism with a fly sheet. */
  makeTent(name: string, color: Color3): Mesh {
    const tent = CreateCylinder(name, { height: 2.2, diameter: 2.2, tessellation: 3 }, this.scene);
    tent.rotation.z = Math.PI / 2;
    tent.scaling.set(1, 1, 0.75);
    const mat = new StandardMaterial(`${name}-mat`, this.scene);
    mat.diffuseColor = color;
    mat.specularColor = new Color3(0.1, 0.1, 0.1);
    tent.material = mat;
    tent.bakeCurrentTransformIntoVertices();
    tent.position.y = 0;
    // Lift so the flat face sits on the snow.
    const verts = tent.getVerticesData(VertexBuffer.PositionKind)!;
    let minY = Infinity;
    for (let i = 1; i < verts.length; i += 3) minY = Math.min(minY, verts[i]!);
    for (let i = 1; i < verts.length; i += 3) verts[i] = verts[i]! - minY;
    tent.updateVerticesData(VertexBuffer.PositionKind, verts);
    tent.refreshBoundingInfo();
    tent.isPickable = false;
    return tent;
  }

  private buildSummit(): void {
    const y = heightAt(SUMMIT.x, SUMMIT.z);
    const pole = CreateCylinder('summit-pole', { height: 2.2, diameter: 0.08 }, this.scene);
    pole.position.set(SUMMIT.x, y + 1.1, SUMMIT.z);
    // Prayer flags strung down from the summit: blue, white, red, green, yellow.
    const flagColors = [
      new Color3(0.15, 0.35, 0.85),
      new Color3(0.95, 0.95, 0.95),
      new Color3(0.85, 0.15, 0.15),
      new Color3(0.15, 0.6, 0.25),
      new Color3(0.95, 0.8, 0.1),
    ];
    const mats = flagColors.map((c, i) => {
      const m = new StandardMaterial(`prayer-${i}`, this.scene);
      m.diffuseColor = c;
      m.backFaceCulling = false;
      return m;
    });
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const t = (i + 1) / 13;
        const x = SUMMIT.x + dir * t * 7;
        const z = SUMMIT.z - t * 3;
        const sag = Math.sin(t * Math.PI) * 0.4;
        const flag = CreatePlane('prayer-flag', { width: 0.35, height: 0.35 }, this.scene);
        flag.position.set(x, lerp(y + 2.1, heightAt(x, z) + 0.6, t) - sag, z);
        flag.rotation.y = Math.PI / 2;
        flag.material = mats[i % mats.length]!;
        flag.freezeWorldMatrix();
      }
    }
    this.label('Summit · 8,849 m', SUMMIT.x, SUMMIT.z, 3);
  }

  /** Bamboo wands with little flags mark the route, the way expeditions do in whiteouts. */
  private buildWands(): void {
    const pole = new StandardMaterial('wand', this.scene);
    pole.diffuseColor = new Color3(0.75, 0.6, 0.3);
    const flag = new StandardMaterial('wand-flag', this.scene);
    flag.diffuseColor = new Color3(0.95, 0.2, 0.15);
    flag.emissiveColor = new Color3(0.4, 0.05, 0.02);
    flag.backFaceCulling = false;
    for (let z = SPAWN_Z + 12; z < SUMMIT.z - 4; z += 9) {
      if (slopeAt(0, z) > 40) continue; // no wands on the steep sections
      if (Math.abs(z + 48) < 3) continue; // nor in the crevasse
      const x = 2.5 * Math.sin(z * 0.07);
      const y = heightAt(x, z);
      const w = CreateCylinder('wand', { height: 1.4, diameter: 0.03 }, this.scene);
      w.position.set(x, y + 0.7, z);
      w.material = pole;
      const f = CreatePlane('wand-flag', { width: 0.3, height: 0.2 }, this.scene);
      f.position.set(x + 0.15, y + 1.3, z);
      f.material = flag;
    }
  }

  private scatterRocks(): void {
    const rockMat = new StandardMaterial('rock', this.scene);
    rockMat.diffuseColor = new Color3(0.28, 0.26, 0.28);
    rockMat.specularColor = Color3.Black();
    let seed = 8849;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const half = TERRAIN_SIZE / 2 - 4;
    for (let i = 0; i < 90; i++) {
      const x = (rand() * 2 - 1) * half;
      const z = (rand() * 2 - 1) * half;
      if (Math.abs(x) < 10 && z < SPAWN_Z + 14) continue; // keep camp clear
      if (Math.abs(x) < 4) continue; // keep the route line clear
      const size = 0.6 + rand() * 2.6;
      const rock = CreatePolyhedron(`rock-${i}`, { type: 2, size: size * 0.6 }, this.scene);
      rock.scaling.set(1 + rand() * 0.6, 0.5 + rand() * 0.5, 1 + rand() * 0.6);
      rock.rotation.set(rand(), rand() * Math.PI, rand() * 0.5);
      rock.position.set(x, heightAt(x, z) + size * 0.12, z);
      rock.material = rockMat;
      rock.isPickable = false;
      rock.freezeWorldMatrix();
    }
  }

  private label(text: string, x: number, z: number, height: number): void {
    const tex = new DynamicTexture(`label-${text}`, { width: 512, height: 96 }, this.scene, false);
    tex.hasAlpha = true;
    const ctx = tex.getContext();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.fillRect(0, 10, 512, 76);
    tex.drawText(text, null, 64, 'bold 40px system-ui, sans-serif', 'white', null, true);
    const mat = new StandardMaterial(`label-mat-${text}`, this.scene);
    mat.diffuseTexture = tex;
    mat.emissiveColor = Color3.White();
    mat.disableLighting = true;
    mat.useAlphaFromDiffuseTexture = true;
    const plane = CreatePlane(`label-${text}`, { width: 4, height: 0.75 }, this.scene);
    plane.material = mat;
    plane.billboardMode = Mesh.BILLBOARDMODE_Y;
    plane.position.set(x, heightAt(x, z) + height, z);
  }

  private buildSnow(): ParticleSystem {
    const tex = new DynamicTexture('flake', { width: 32, height: 32 }, this.scene, false);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    tex.update();
    tex.hasAlpha = true;

    const ps = new ParticleSystem('snow', 4000, this.scene);
    ps.particleTexture = tex;
    ps.emitter = Vector3.Zero();
    ps.minEmitBox = new Vector3(-25, 8, -25);
    ps.maxEmitBox = new Vector3(25, 14, 25);
    ps.color1 = new Color4(1, 1, 1, 0.9);
    ps.color2 = new Color4(0.9, 0.95, 1, 0.7);
    ps.colorDead = new Color4(1, 1, 1, 0);
    ps.minSize = 0.04;
    ps.maxSize = 0.12;
    ps.minLifeTime = 2;
    ps.maxLifeTime = 3.5;
    ps.emitRate = 0;
    ps.gravity = new Vector3(0, -3, 0);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    return ps;
  }

  /**
   * Update lights, sky, fog and snow for the time of day and the weather.
   * @param daylight 0 night, 1 day
   * @param seeing metres the climber can see (after darkness and headlamp)
   */
  updateAtmosphere(at: Vector3, weather: Weather, daylight: number, seeing: number): void {
    const sky = lerpColor(
      lerpColor(SKY_NIGHT, SKY_DAY, daylight),
      SKY_STORM.scale(0.3 + 0.7 * daylight),
      weather.storm * 0.85,
    );
    this.scene.clearColor.set(sky.r, sky.g, sky.b, 1);
    this.scene.fogColor = sky;
    this.scene.fogDensity = 1.7 / Math.max(15, seeing);
    this.hemi.intensity = 0.3 + 0.3 * daylight;
    this.sun.intensity = (0.25 + 0.75 * daylight) * (1 - weather.storm * 0.5);
    // Moonlight is blue, sunrise warm, midday white.
    this.sun.diffuse =
      daylight < 0.5
        ? lerpColor(new Color3(0.5, 0.6, 1), new Color3(1, 0.7, 0.5), daylight * 2)
        : lerpColor(new Color3(1, 0.7, 0.5), Color3.White(), (daylight - 0.5) * 2);

    const ps = this.snow;
    (ps.emitter as Vector3).copyFrom(at);
    ps.emitRate = 60 + weather.snow * 2400;
    const wind = (weather.windKmh / 3.6) * weather.gust; // m/s
    const dx = Math.sin(weather.windDir) * wind * 0.5;
    const dz = Math.cos(weather.windDir) * wind * 0.5;
    ps.direction1 = new Vector3(dx - 0.5, -1, dz - 0.5);
    ps.direction2 = new Vector3(dx + 0.5, -2, dz + 0.5);
    ps.minEmitPower = 1;
    ps.maxEmitPower = 1.6;
  }
}
