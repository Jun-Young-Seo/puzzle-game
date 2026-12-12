import * as THREE from 'three';
import type { Axis, PuzzleDef, Vec3 } from '../core/types';
import { createMaterial, createOutlineMaterial } from './materials';
import { buildVoxelGeometry } from './mesher';

/**
 * 퍼즐 정의 → 화면에 놓일 메시들.
 * 로직의 "정수 오프셋"과 달리 여기의 위치는 실수(셀 단위)라서 드래그 중엔 칸 사이에도 있을 수 있다.
 *
 * 조각마다: 본체 메시 + 자식으로 붙은 윤곽선 메시(같은 지오메트리, 뒷면만 부풀려 그림).
 */
export class PuzzleView {
  readonly group = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  private outlines: THREE.Mesh[] = [];
  /** 조각별 기준 위치 (구슬은 셀 중심에 놓이므로 0이 아님) */
  private base: THREE.Vector3[] = [];
  private offsets: THREE.Vector3[] = [];
  private opacity: number[] = [];
  private ghostOf: number | null = null;
  private ghostHalf = new Set<number>();
  /** 1셀의 월드 크기 */
  readonly cellWorld: number;

  constructor(readonly def: PuzzleDef, parent: THREE.Object3D) {
    const all = def.parts.flatMap((p) => p.cells);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const c of all)
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], c[a]);
        max[a] = Math.max(max[a], c[a] + 1);
      }
    const center = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    // 퍼즐이 반지름 1 구 안에 들어오게: 중심에서 가장 먼 셀 꼭짓점까지 거리
    let radius = 0;
    const v = new THREE.Vector3();
    for (const c of all)
      for (let k = 0; k < 8; k++) {
        v.set(c[0] + (k & 1), c[1] + ((k >> 1) & 1), c[2] + ((k >> 2) & 1)).sub(center);
        radius = Math.max(radius, v.length());
      }
    const scale = 1 / radius;
    this.cellWorld = scale;

    // group: 셀 좌표계. 스케일 후 중심이 원점에 오도록 이동.
    this.group.scale.setScalar(scale);
    this.group.position.copy(center).multiplyScalar(-scale);
    parent.add(this.group);

    const seed = hash(def.id);
    def.parts.forEach((p, i) => {
      let geo: THREE.BufferGeometry;
      const base = new THREE.Vector3();
      if (p.look === 'ball') {
        const R = 0.43;
        geo = new THREE.SphereGeometry(R, 40, 24);
        const n = geo.getAttribute('position').count;
        geo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
        const c = p.cells[0];
        base.set(c[0] + 0.5, c[1] + R + 0.01, c[2] + 0.5);
      } else geo = buildVoxelGeometry(p.cells, 0.13, 3);
      const mat = createMaterial(p.role, p.grain ?? longestAxis(p.cells), seed + i * 977);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.part = i;
      mesh.position.copy(base);
      const outline = new THREE.Mesh(geo, createOutlineMaterial());
      outline.raycast = () => {};
      mesh.add(outline);
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.outlines.push(outline);
      this.base.push(base);
      this.offsets.push(new THREE.Vector3());
      this.opacity.push(1);
    });
  }

  setOffset(i: number, x: number, y: number, z: number): void {
    this.offsets[i].set(x, y, z);
    this.meshes[i].position.copy(this.base[i]).add(this.offsets[i]);
  }

  getOffset(i: number): THREE.Vector3 {
    return this.offsets[i];
  }

  /** 조각의 현재 중심 (셀 좌표계, 오프셋 반영) */
  centerOf(i: number, out = new THREE.Vector3()): THREE.Vector3 {
    const g = this.meshes[i].geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    return g.boundingBox!.getCenter(out).add(this.meshes[i].position);
  }

  /** 서서히 사라지기/나타나기 (빠진 조각) */
  setOpacity(i: number, o: number): void {
    this.opacity[i] = o;
    this.applyLook(i);
  }

  getOpacity(i: number): number {
    return this.meshes[i].visible ? this.opacity[i] : 0;
  }

  /**
   * 투시: 조각 하나만 또렷하게 두고 나머지를 반투명하게.
   * 다른 조각에 가려진 홈·돌기까지 전부 보이게 해서 "보이는 정보만으로 추론"할 수 있게 한다.
   */
  setGhost(keep: number | null, half: number[] = []): void {
    this.ghostOf = keep;
    this.ghostHalf = new Set(half);
    for (let i = 0; i < this.meshes.length; i++) this.applyLook(i);
  }

  get ghosted(): number | null {
    return this.ghostOf;
  }

  private applyLook(i: number): void {
    const m = this.meshes[i];
    const mat = m.material as THREE.MeshStandardMaterial;
    const ghost = this.ghostOf !== null && this.ghostOf !== i;
    // 투시 중에도 "막고 있는 조각"은 반쯤 보이게 남긴다
    const o = this.opacity[i] * (ghost ? (this.ghostHalf.has(i) ? 0.62 : 0.2) : 1);
    const transparent = o < 0.999;
    if (mat.transparent !== transparent) {
      mat.transparent = transparent;
      mat.depthWrite = !transparent;
      mat.needsUpdate = true;
    }
    mat.opacity = o;
    m.castShadow = o > 0.5;
    m.visible = o > 0.01;
    this.outlines[i].visible = !transparent;
  }

  /** 조각을 은은하게 빛나게 (선택, 막힘, 힌트 표시용). rgb 0이면 끔. */
  setGlow(i: number, r: number, g: number, b: number): void {
    (this.meshes[i].material as THREE.MeshStandardMaterial).emissive.setRGB(r, g, b);
  }

  /** 부품의 로컬 축 방향을 월드 방향으로 (퍼즐 회전 반영) */
  axisWorld(axis: Axis, out = new THREE.Vector3()): THREE.Vector3 {
    out.set(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
    return out.transformDirection(this.group.matrixWorld);
  }

  dispose(): void {
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].geometry.dispose();
      (this.meshes[i].material as THREE.Material).dispose();
      (this.outlines[i].material as THREE.Material).dispose();
    }
    this.group.removeFromParent();
  }
}

function longestAxis(cells: readonly Vec3[]): Axis {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const c of cells)
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], c[a]);
      max[a] = Math.max(max[a], c[a]);
    }
  const ext = [0, 1, 2].map((a) => max[a] - min[a]);
  return (ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2) as Axis;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
