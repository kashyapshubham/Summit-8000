import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { ClimberAction, GearBits } from '@summit/shared';

export const CLIMBER_HEIGHT = 1.8;

/** Stable colour per player id, so each climber keeps its suit colour. */
export function suitColor(id: string): Color3 {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // Expedition suits are loud on purpose: red, orange, yellow, blue, green, purple.
  const hues = [2, 18, 45, 205, 150, 275, 330];
  return Color3.FromHSV(hues[hash % hues.length]!, 0.85, 0.85);
}

type Mats = Record<
  'skin' | 'dark' | 'boot' | 'metal' | 'pack' | 'o2' | 'rope' | 'helmet' | 'lens' | 'lamp',
  StandardMaterial
>;

const matCache = new WeakMap<Scene, Mats>();

function sharedMaterials(scene: Scene): Mats {
  let m = matCache.get(scene);
  if (m) return m;
  const make = (name: string, c: Color3, spec = 0.08) => {
    const mat = new StandardMaterial(`climber-${name}`, scene);
    mat.diffuseColor = c;
    mat.specularColor = new Color3(spec, spec, spec);
    return mat;
  };
  m = {
    skin: make('skin', new Color3(0.78, 0.58, 0.45)),
    dark: make('dark', new Color3(0.08, 0.08, 0.1)),
    boot: make('boot', new Color3(0.95, 0.75, 0.1)),
    metal: make('metal', new Color3(0.7, 0.72, 0.76), 0.6),
    pack: make('pack', new Color3(0.16, 0.2, 0.28)),
    o2: make('o2', new Color3(0.95, 0.45, 0.1), 0.3),
    rope: make('rope', new Color3(0.2, 0.55, 0.95)),
    helmet: make('helmet', new Color3(0.95, 0.95, 0.95), 0.3),
    lens: make('lens', new Color3(0.9, 0.55, 0.1), 0.9),
    lamp: make('lamp', new Color3(1, 1, 0.8)),
  };
  m.lamp.emissiveColor = new Color3(1, 1, 0.7);
  matCache.set(scene, m);
  return m;
}

/** Joint angles in radians. Positive X on a limb swings it backwards. */
interface Pose {
  bodyPitch: number; // positive leans forward
  bodyDrop: number; // metres the hips sink (sitting, lying)
  torso: number;
  head: number;
  shL: number;
  shR: number;
  shLz: number;
  shRz: number;
  elL: number;
  elR: number;
  hipL: number;
  hipR: number;
  knL: number;
  knR: number;
}

const ZERO_POSE: Pose = {
  bodyPitch: 0,
  bodyDrop: 0,
  torso: 0,
  head: 0,
  shL: 0,
  shR: 0,
  shLz: -0.12,
  shRz: 0.12,
  elL: -0.2,
  elR: -0.2,
  hipL: 0,
  hipR: 0,
  knL: 0.05,
  knR: 0.05,
};

/**
 * A low-poly mountaineer built from primitives: down suit, helmet, goggles,
 * oxygen mask, pack with an oxygen bottle and a rope coil, harness, big boots
 * with crampons, and an ice axe. Joints are animated procedurally.
 */
export class ClimberModel {
  readonly root: TransformNode;
  private body: TransformNode;
  private torso: TransformNode;
  private head: TransformNode;
  private shoulderL: TransformNode;
  private shoulderR: TransformNode;
  private elbowL: TransformNode;
  private elbowR: TransformNode;
  private hipL: TransformNode;
  private hipR: TransformNode;
  private kneeL: TransformNode;
  private kneeR: TransformNode;
  private parts: Record<
    'axe' | 'cramponL' | 'cramponR' | 'bottle' | 'mask' | 'hose' | 'rope' | 'helmet' | 'lamp',
    Mesh
  >;
  private suitMeshes: Mesh[] = [];
  private suitMat: StandardMaterial;
  private tag: Mesh;
  private tagTexture: DynamicTexture;
  private pose: Pose = { ...ZERO_POSE };
  private phase = Math.random() * 10;
  private time = 0;

  constructor(scene: Scene, id: string, name: string) {
    const m = sharedMaterials(scene);
    const n = (s: string) => `${s}-${id}`;
    this.root = new TransformNode(n('climber'), scene);

    this.suitMat = new StandardMaterial(n('suit'), scene);
    this.suitMat.diffuseColor = suitColor(id);
    this.suitMat.specularColor = new Color3(0.15, 0.15, 0.15);

    const node = (name: string, parent: TransformNode, x: number, y: number, z: number) => {
      const t = new TransformNode(n(name), scene);
      t.parent = parent;
      t.position.set(x, y, z);
      return t;
    };
    const mesh = <M extends Mesh>(
      mesh: M,
      parent: TransformNode,
      mat: StandardMaterial,
      x = 0,
      y = 0,
      z = 0,
    ) => {
      mesh.parent = parent;
      mesh.position.set(x, y, z);
      mesh.material = mat;
      mesh.isPickable = false;
      if (mat === this.suitMat) this.suitMeshes.push(mesh);
      return mesh;
    };
    /** A limb segment hanging down from its joint. */
    const limb = (
      name: string,
      parent: TransformNode,
      len: number,
      r: number,
      mat: StandardMaterial,
    ) =>
      mesh(
        CreateCapsule(
          n(name),
          { height: len + r * 2, radius: r, tessellation: 10, subdivisions: 1 },
          scene,
        ),
        parent,
        mat,
        0,
        -len / 2,
        0,
      );

    const HIP_Y = 0.98;
    this.body = node('body', this.root, 0, HIP_Y, 0);

    // Pelvis and harness.
    mesh(
      CreateBox(n('pelvis'), { width: 0.36, height: 0.2, depth: 0.24 }, scene),
      this.body,
      this.suitMat,
      0,
      0.02,
      0,
    );
    const harness = mesh(
      CreateTorus(n('harness'), { diameter: 0.4, thickness: 0.035, tessellation: 16 }, scene),
      this.body,
      m.dark,
      0,
      0.08,
      0,
    );
    harness.scaling.z = 0.75;

    // Torso: a puffy down suit.
    this.torso = node('torso', this.body, 0, 0.08, 0);
    const chest = mesh(
      CreateCapsule(n('chest'), { height: 0.62, radius: 0.21, tessellation: 12 }, scene),
      this.torso,
      this.suitMat,
      0,
      0.27,
      0,
    );
    chest.scaling.z = 0.8;
    // Baffles: darker rings make it read as a down suit.
    for (const y of [0.14, 0.3]) {
      const ring = mesh(
        CreateTorus(n(`baffle${y}`), { diameter: 0.4, thickness: 0.03, tessellation: 16 }, scene),
        this.torso,
        m.dark,
        0,
        y,
        0,
      );
      ring.scaling.z = 0.82;
    }

    // Backpack, oxygen bottle and rope coil.
    mesh(
      CreateBox(n('pack'), { width: 0.4, height: 0.5, depth: 0.22 }, scene),
      this.torso,
      m.pack,
      0,
      0.3,
      -0.26,
    );
    mesh(
      CreateBox(n('pack-lid'), { width: 0.38, height: 0.1, depth: 0.24 }, scene),
      this.torso,
      m.dark,
      0,
      0.58,
      -0.26,
    );
    const bottle = mesh(
      CreateCylinder(n('o2'), { height: 0.5, diameter: 0.12, tessellation: 12 }, scene),
      this.torso,
      m.o2,
      0.17,
      0.4,
      -0.4,
    );
    bottle.rotation.z = 0.1;
    const rope = mesh(
      CreateTorus(n('rope'), { diameter: 0.34, thickness: 0.06, tessellation: 18 }, scene),
      this.torso,
      m.rope,
      0,
      0.68,
      -0.26,
    );
    rope.scaling.y = 0.6;

    // Head: balaclava, helmet, goggles, oxygen mask.
    this.head = node('head', this.torso, 0, 0.66, 0.02);
    mesh(
      CreateSphere(n('skull'), { diameter: 0.26, segments: 10 }, scene),
      this.head,
      this.suitMat,
      0,
      0.1,
      0,
    );
    const face = mesh(
      CreateSphere(n('face'), { diameter: 0.2, segments: 8 }, scene),
      this.head,
      m.skin,
      0,
      0.08,
      0.05,
    );
    face.scaling.set(1, 0.9, 0.7);
    const helmet = mesh(
      CreateSphere(n('helmet'), { diameter: 0.3, segments: 10, slice: 0.55 }, scene),
      this.head,
      m.helmet,
      0,
      0.12,
      -0.01,
    );
    const lamp = mesh(
      CreateBox(n('lamp'), { width: 0.07, height: 0.05, depth: 0.04 }, scene),
      this.head,
      m.lamp,
      0,
      0.2,
      0.14,
    );
    mesh(
      CreateBox(n('goggles'), { width: 0.22, height: 0.07, depth: 0.06 }, scene),
      this.head,
      m.lens,
      0,
      0.13,
      0.12,
    );
    const mask = mesh(
      CreateSphere(n('mask'), { diameter: 0.12, segments: 8 }, scene),
      this.head,
      m.dark,
      0,
      0.03,
      0.13,
    );
    mask.scaling.z = 0.8;
    const hose = mesh(
      CreateCylinder(n('hose'), { height: 0.35, diameter: 0.025 }, scene),
      this.head,
      m.dark,
      0.08,
      -0.1,
      0.04,
    );
    hose.rotation.z = 0.6;

    // Arms.
    const arm = (side: 1 | -1) => {
      const sh = node(`sh${side}`, this.torso, 0.27 * side, 0.5, 0);
      limb(`upper${side}`, sh, 0.28, 0.075, this.suitMat);
      const el = node(`el${side}`, sh, 0, -0.3, 0);
      limb(`fore${side}`, el, 0.25, 0.065, this.suitMat);
      mesh(
        CreateSphere(n(`mitt${side}`), { diameter: 0.14, segments: 8 }, scene),
        el,
        m.dark,
        0,
        -0.3,
        0.01,
      );
      return { sh, el };
    };
    const l = arm(-1);
    const r = arm(1);
    this.shoulderL = l.sh;
    this.elbowL = l.el;
    this.shoulderR = r.sh;
    this.elbowR = r.el;

    // Ice axe in the right hand, pointing forward.
    const axe = mesh(
      CreateCylinder(n('axe'), { height: 0.6, diameter: 0.03 }, scene),
      this.elbowR,
      m.dark,
      0,
      -0.32,
      0.18,
    );
    axe.rotation.x = Math.PI / 2;
    mesh(
      CreateBox(n('pick'), { width: 0.03, height: 0.05, depth: 0.32 }, scene),
      axe,
      m.metal,
      0,
      0.3,
      0,
    );

    // Legs with big expedition boots.
    const leg = (side: 1 | -1) => {
      const hip = node(`hip${side}`, this.body, 0.11 * side, -0.02, 0);
      limb(`thigh${side}`, hip, 0.42, 0.1, this.suitMat);
      const kn = node(`kn${side}`, hip, 0, -0.45, 0);
      limb(`shin${side}`, kn, 0.38, 0.085, this.suitMat);
      mesh(
        CreateBox(n(`boot${side}`), { width: 0.15, height: 0.16, depth: 0.3 }, scene),
        kn,
        m.boot,
        0,
        -0.44,
        0.04,
      );
      const cr = mesh(
        CreateBox(n(`cramp${side}`), { width: 0.14, height: 0.04, depth: 0.3 }, scene),
        kn,
        m.metal,
        0,
        -0.53,
        0.04,
      );
      return { hip, kn, cr };
    };
    const ll = leg(-1);
    const rl = leg(1);
    this.hipL = ll.hip;
    this.kneeL = ll.kn;
    this.hipR = rl.hip;
    this.kneeR = rl.kn;

    this.parts = { axe, cramponL: ll.cr, cramponR: rl.cr, bottle, mask, hose, rope, helmet, lamp };

    // Name tag.
    this.tagTexture = new DynamicTexture(n('tag-tex'), { width: 256, height: 64 }, scene, false);
    this.tagTexture.hasAlpha = true;
    const tagMat = new StandardMaterial(n('tag-mat'), scene);
    tagMat.diffuseTexture = this.tagTexture;
    tagMat.emissiveColor = Color3.White();
    tagMat.disableLighting = true;
    tagMat.useAlphaFromDiffuseTexture = true;
    tagMat.backFaceCulling = false;
    this.tag = CreatePlane(n('tag'), { width: 1.6, height: 0.4 }, scene);
    this.tag.material = tagMat;
    this.tag.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.tag.position.y = CLIMBER_HEIGHT + 0.45;
    this.tag.parent = this.root;
    this.tag.isPickable = false;
    this.setName(name);
    this.setGear(0xff);
  }

  setName(name: string): void {
    const ctx = this.tagTexture.getContext();
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.fillRect(0, 8, 256, 48);
    this.tagTexture.drawText(
      name,
      null,
      44,
      'bold 30px system-ui, sans-serif',
      'white',
      null,
      true,
    );
  }

  showTag(visible: boolean): void {
    this.tag.setEnabled(visible);
  }

  /** Show or hide gear from a GearBits mask. */
  setGear(bits: number): void {
    const on = (b: number) => (bits & b) !== 0;
    this.parts.axe.setEnabled(on(GearBits.iceAxe));
    this.parts.cramponL.setEnabled(on(GearBits.crampons));
    this.parts.cramponR.setEnabled(on(GearBits.crampons));
    this.parts.bottle.setEnabled(on(GearBits.oxygen));
    this.parts.mask.setEnabled(on(GearBits.oxygen));
    this.parts.hose.setEnabled(on(GearBits.oxygen));
    this.parts.rope.setEnabled(on(GearBits.rope));
    this.parts.helmet.setEnabled(on(GearBits.helmet));
    this.parts.lamp.setEnabled(on(GearBits.headlampOn));
    // A softshell is thinner than a down suit.
    const puff = on(GearBits.downSuit) ? 1 : 0.85;
    for (const mesh of this.suitMeshes) {
      if (mesh.name.startsWith('chest')) mesh.scaling.x = puff;
    }
  }

  setVisible(visible: boolean): void {
    this.root.setEnabled(visible);
  }

  setPose(x: number, y: number, z: number, heading: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = heading;
  }

  get position(): Vector3 {
    return this.root.position;
  }

  get heading(): number {
    return this.root.rotation.y;
  }

  /** World position of the harness, where a rope attaches. */
  harnessPoint(): Vector3 {
    return this.body.getAbsolutePosition().add(new Vector3(0, 0.08, 0));
  }

  /**
   * Animate one frame.
   * @param speed ground speed in m/s, drives the walk cycle
   * @param slopeLean how far to lean into a steep face, radians
   */
  animate(dt: number, action: ClimberAction, speed: number, slopeLean = 0): void {
    this.time += dt;
    const p: Pose = { ...ZERO_POSE };
    const breathe = Math.sin(this.time * 2.2) * 0.03;
    p.torso = breathe;

    switch (action) {
      case ClimberAction.Walk: {
        this.phase += dt * (1.5 + speed * 2.4);
        const s = Math.sin(this.phase);
        const amp = Math.min(0.55, 0.2 + speed * 0.18);
        p.bodyPitch = 0.12 + slopeLean * 0.35;
        p.hipL = -s * amp;
        p.hipR = s * amp;
        p.knL = Math.max(0, s) * amp * 1.6 + 0.1;
        p.knR = Math.max(0, -s) * amp * 1.6 + 0.1;
        p.shL = s * amp * 0.7;
        p.shR = -0.5 - s * amp * 0.3; // the axe hand stays forward, like using it as a cane
        p.elL = -0.3;
        p.elR = -0.6;
        p.bodyDrop = Math.abs(Math.cos(this.phase)) * 0.03;
        break;
      }
      case ClimberAction.Climb: {
        this.phase += dt * (1.2 + speed * 3);
        const s = Math.sin(this.phase);
        const c = Math.cos(this.phase);
        p.bodyPitch = 0.25 + slopeLean * 0.4;
        p.head = -0.4; // look up the face
        p.shL = -2.4 - s * 0.45;
        p.shR = -2.4 + s * 0.45;
        p.elL = -0.5 + Math.max(0, s) * -0.6;
        p.elR = -0.5 + Math.max(0, -s) * -0.6;
        p.hipL = -0.6 + s * 0.45;
        p.hipR = -0.6 - s * 0.45;
        p.knL = 0.9 - s * 0.5;
        p.knR = 0.9 + s * 0.5;
        p.bodyDrop = 0.06 + c * 0.03;
        break;
      }
      case ClimberAction.Rest:
      case ClimberAction.Tent:
        p.bodyDrop = 0.5;
        p.bodyPitch = -0.15;
        p.hipL = -1.45;
        p.hipR = -1.35;
        p.knL = 1.5;
        p.knR = 1.4;
        p.shL = -0.5;
        p.shR = -0.5;
        p.elL = -0.9;
        p.elR = -0.9;
        p.head = 0.3 + breathe * 3;
        break;
      case ClimberAction.Fall: {
        this.phase += dt * 9;
        const s = Math.sin(this.phase);
        p.bodyPitch = -1.25;
        p.bodyDrop = 0.7;
        p.shL = -2 + s * 0.8;
        p.shR = -2.6 - s * 0.6;
        p.shLz = -0.8;
        p.shRz = 0.8;
        p.hipL = -0.5 + s * 0.4;
        p.hipR = -0.3 - s * 0.4;
        p.knL = 0.6;
        p.knR = 0.4;
        break;
      }
      case ClimberAction.Collapsed:
        p.bodyPitch = -1.5;
        p.bodyDrop = 0.82;
        p.shLz = -1.2;
        p.shRz = 1.0;
        p.hipL = -0.3;
        p.knL = 0.5;
        p.head = -0.4;
        break;
      case ClimberAction.Hanging: {
        const s = Math.sin(this.time * 1.5);
        p.bodyPitch = 0.1 + s * 0.05;
        p.shL = -2.8;
        p.shR = -2.6;
        p.elL = -0.3;
        p.elR = -0.3;
        p.hipL = -0.3 + s * 0.1;
        p.hipR = -0.1 - s * 0.1;
        p.knL = 0.6;
        p.knR = 0.4;
        p.head = -0.5;
        break;
      }
      case ClimberAction.Crevasse: {
        this.phase += dt * 4;
        const s = Math.sin(this.phase);
        p.shL = -2.9 + s * 0.2;
        p.shR = -2.9 - s * 0.2;
        p.head = -0.6;
        p.hipL = -0.4 + s * 0.3;
        p.hipR = -0.4 - s * 0.3;
        p.knL = 0.8;
        p.knR = 0.8;
        break;
      }
      case ClimberAction.Summit: {
        const s = Math.sin(this.time * 5);
        p.shLz = -2.6 + s * 0.15;
        p.shRz = 2.6 - s * 0.15;
        p.elL = -0.2;
        p.elR = -0.2;
        p.head = -0.3;
        p.bodyDrop = Math.max(0, s) * 0.05;
        break;
      }
      default: {
        // Idle: slow heavy breathing, hands on the axe.
        p.bodyPitch = 0.08 + breathe;
        p.shR = -0.5;
        p.elR = -0.7;
        p.shL = -0.3;
        p.elL = -0.6;
        p.head = breathe * 2;
      }
    }

    // Ease towards the target pose so switching actions doesn't snap.
    const k = Math.min(1, dt * 12);
    for (const key of Object.keys(p) as (keyof Pose)[]) {
      this.pose[key] += (p[key] - this.pose[key]) * k;
    }
    const q = this.pose;
    this.body.position.y = 0.98 - q.bodyDrop;
    this.body.rotation.x = q.bodyPitch;
    this.torso.rotation.x = q.torso;
    this.head.rotation.x = q.head;
    this.shoulderL.rotation.set(q.shL, 0, q.shLz);
    this.shoulderR.rotation.set(q.shR, 0, q.shRz);
    this.elbowL.rotation.x = q.elL;
    this.elbowR.rotation.x = q.elR;
    this.hipL.rotation.x = q.hipL;
    this.hipR.rotation.x = q.hipR;
    this.kneeL.rotation.x = q.knL;
    this.kneeR.rotation.x = q.knR;
  }

  dispose(): void {
    this.tagTexture.dispose();
    this.suitMat.dispose();
    this.root.dispose(false, false);
  }
}
