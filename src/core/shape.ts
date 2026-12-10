import type { Vec3 } from './types';

const OFF = 512;
/** 정수 좌표 → 하나의 숫자 키. 좌표 범위 ±512 안에서 충돌 없음. */
export const cellKey = (x: number, y: number, z: number): number =>
  ((x + OFF) * 1024 + (y + OFF)) * 1024 + (z + OFF);

/** 양 끝을 포함하는 직육면체 범위의 셀들 */
export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Vec3[] {
  const out: Vec3[] = [];
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) out.push([x, y, z]);
  return out;
}

/** 코드로 모양을 조립하는 작은 빌더: 더하고 빼기 (복셀판 CSG). */
export class Shape {
  private map = new Map<number, Vec3>();

  add(...groups: Vec3[][]): this {
    for (const g of groups) for (const c of g) this.map.set(cellKey(c[0], c[1], c[2]), c);
    return this;
  }

  sub(...groups: Vec3[][]): this {
    for (const g of groups) for (const c of g) this.map.delete(cellKey(c[0], c[1], c[2]));
    return this;
  }

  cells(): Vec3[] {
    return [...this.map.values()];
  }
}

export const shape = (...groups: Vec3[][]): Shape => new Shape().add(...groups);

export function bounds(cells: readonly Vec3[]): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const c of cells)
    for (let a = 0; a < 3; a++) {
      if (c[a] < min[a]) min[a] = c[a];
      if (c[a] > max[a]) max[a] = c[a];
    }
  return { min, max };
}

/** 셀 집합이 면으로 이어진 한 덩어리인지 (6방향 연결) */
export function isConnected(cells: readonly Vec3[]): boolean {
  if (cells.length === 0) return false;
  const set = new Set(cells.map((c) => cellKey(c[0], c[1], c[2])));
  const seen = new Set<number>();
  const stack: Vec3[] = [cells[0]];
  seen.add(cellKey(cells[0][0], cells[0][1], cells[0][2]));
  while (stack.length) {
    const [x, y, z] = stack.pop()!;
    const nbs: Vec3[] = [
      [x + 1, y, z], [x - 1, y, z], [x, y + 1, z], [x, y - 1, z], [x, y, z + 1], [x, y, z - 1],
    ];
    for (const n of nbs) {
      const k = cellKey(n[0], n[1], n[2]);
      if (set.has(k) && !seen.has(k)) {
        seen.add(k);
        stack.push(n);
      }
    }
  }
  return seen.size === set.size;
}
