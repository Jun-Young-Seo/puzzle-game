import * as THREE from 'three';
import type { Axis, PuzzleDef, Vec3 } from '../core/types';
import { createMaterial } from './materials';
import { buildVoxelGeometry } from './mesher';

/**
 * 퍼즐 정의 → 화면에 놓일 메시들.
 * 로직의 "정수 오프셋"과 달리 여기의 위치는 실수(셀 단위)라서 드래그 중엔 칸 사이에도 있을 수 있다.
 */
export class PuzzleView {
  readonly group = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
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
      const geo = buildVoxelGeometry(p.cells, 0.13, 3);
      const mat = createMaterial(p.role, p.grain ?? longestAxis(p.cells), seed + i * 977);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.part = i;
      this.group.add(mesh);
      this.meshes.push(mesh);
    });
  }

  setOffset(i: number, x: number, y: number, z: number): void {
    this.meshes[i].position.set(x, y, z);
  }

  getOffset(i: number): THREE.Vector3 {
    return this.meshes[i].position;
  }

  setOpacity(i: number, o: number): void {
    const m = this.meshes[i];
    const mat = m.material as THREE.MeshStandardMaterial;
    const transparent = o < 0.999;
    if (mat.transparent !== transparent) {
      mat.transparent = transparent;
      mat.needsUpdate = true;
    }
    mat.opacity = o;
    m.castShadow = o > 0.5;
    m.visible = o > 0.01;
  }

  /** 부품의 로컬 축 방향을 월드 방향으로 (퍼즐 회전 반영) */
  axisWorld(axis: Axis, out = new THREE.Vector3()): THREE.Vector3 {
    out.set(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
    return out.transformDirection(this.group.matrixWorld);
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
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
