import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { Scene } from '@babylonjs/core/scene';

export const CLIMBER_HEIGHT = 1.8;

/** Stable colour per player id, so each climber keeps its jacket colour. */
function jacketColor(id: string): Color3 {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return Color3.FromHSV(hash % 360, 0.75, 0.9);
}

/** A placeholder climber: capsule body, a backpack showing which way it faces, and a name tag. */
export class Climber {
  readonly root: TransformNode;
  private tag: Mesh;
  private tagTexture: DynamicTexture;

  constructor(scene: Scene, id: string, name: string) {
    this.root = new TransformNode(`climber-${id}`, scene);

    const body = CreateCapsule(`body-${id}`, { height: CLIMBER_HEIGHT, radius: 0.35 }, scene);
    body.position.y = CLIMBER_HEIGHT / 2;
    const bodyMat = new StandardMaterial(`body-mat-${id}`, scene);
    bodyMat.diffuseColor = jacketColor(id);
    body.material = bodyMat;
    body.parent = this.root;

    // Backpack on the -Z side, so the climber faces +Z when heading = 0.
    const pack = CreateBox(`pack-${id}`, { width: 0.5, height: 0.6, depth: 0.25 }, scene);
    pack.position.set(0, CLIMBER_HEIGHT * 0.6, -0.35);
    const packMat = new StandardMaterial(`pack-mat-${id}`, scene);
    packMat.diffuseColor = new Color3(0.2, 0.2, 0.25);
    pack.material = packMat;
    pack.parent = this.root;

    this.tagTexture = new DynamicTexture(`tag-tex-${id}`, { width: 256, height: 64 }, scene, false);
    this.tagTexture.hasAlpha = true;
    const tagMat = new StandardMaterial(`tag-mat-${id}`, scene);
    tagMat.diffuseTexture = this.tagTexture;
    tagMat.emissiveColor = Color3.White();
    tagMat.disableLighting = true;
    tagMat.useAlphaFromDiffuseTexture = true;
    tagMat.backFaceCulling = false;
    this.tag = CreatePlane(`tag-${id}`, { width: 2, height: 0.5 }, scene);
    this.tag.material = tagMat;
    this.tag.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.tag.position.y = CLIMBER_HEIGHT + 0.5;
    this.tag.parent = this.root;
    this.setName(name);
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

  dispose(): void {
    this.tagTexture.dispose();
    this.root.dispose(false, true);
  }
}
