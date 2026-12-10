import { isConnected } from './shape';
import type { Vec3 } from './types';

/**
 * 6조각 버(burr) 퍼즐 생성기.
 *
 * 2×2×8 막대 6개가 x/y/z 축마다 2개씩 서로 엇갈려 꽂힌 고전 구조.
 * 막대 바깥쪽 끝은 항상 채워져 있고, 가운데 4×4×4 "코어" 영역의 64칸만
 * 어느 막대가 차지할지(또는 비울지) 정하면 퍼즐 하나가 결정된다.
 * → 64글자 문자열 하나가 곧 퍼즐 하나. ('0'~'5' = 막대 번호, '.' = 빈칸)
 */

export const STICKS = ['X1', 'X2', 'Y1', 'Y2', 'Z1', 'Z2'] as const;
export const STICK_AXIS = [0, 0, 1, 1, 2, 2] as const;

/** 코어 셀 순서: x, y, z 각각 -2..1 */
export const CORE: Vec3[] = [];
for (let x = -2; x <= 1; x++) for (let y = -2; y <= 1; y++) for (let z = -2; z <= 1; z++) CORE.push([x, y, z]);

const mid = (v: number) => v === -1 || v === 0;

/** 이 코어 셀을 차지할 수 있는 막대들 */
export function claimants(c: Vec3): number[] {
  const [x, y, z] = c;
  const r: number[] = [];
  if (mid(y)) r.push(z < 0 ? 0 : 1);
  if (mid(z)) r.push(x < 0 ? 2 : 3);
  if (mid(x)) r.push(y < 0 ? 4 : 5);
  return r;
}

/** 막대 i가 코어 밖에서 항상 가지는 셀들 (양 끝 2칸씩) */
export function outerCells(i: number): Vec3[] {
  const out: Vec3[] = [];
  const side = i % 2 === 0 ? [-2, -1] : [0, 1];
  for (const t of [-4, -3, 2, 3])
    for (const u of [-1, 0])
      for (const v of side) {
        // 막대 축 좌표 t, 짝을 가르는 좌표 v, 나머지 u
        if (i < 2) out.push([t, u, v]); // X: y∈{-1,0}, z = side
        else if (i < 4) out.push([v, t, u]); // Y: z∈{-1,0}, x = side
        else out.push([u, v, t]); // Z: x∈{-1,0}, y = side
      }
  return out;
}

export function burrPieces(assign: string): Vec3[][] {
  if (assign.length !== 64) throw new Error('assignment must be 64 chars');
  const pieces: Vec3[][] = STICKS.map((_, i) => outerCells(i));
  CORE.forEach((c, k) => {
    const ch = assign[k];
    if (ch === '.') return;
    const i = Number(ch);
    if (!claimants(c).includes(i)) throw new Error(`cell ${c} cannot belong to stick ${i}`);
    pieces[i].push(c);
  });
  return pieces;
}

export function piecesValid(pieces: Vec3[][]): boolean {
  return pieces.every((p) => isConnected(p));
}

/** 모든 코어 셀을 가능한 막대 중 하나로 채운 "가득 찬" 배정 (모양 확인용) */
export function randomAssignment(rand: () => number, emptyBias = 0.15): string {
  return CORE.map((c) => {
    const cl = claimants(c);
    if (cl.length === 0) return '.';
    if (rand() < emptyBias) return '.';
    return String(cl[Math.floor(rand() * cl.length)]);
  }).join('');
}

/**
 * 막대마다 코어를 관통하는 직선 "척추"를 먼저 확보한 뒤 나머지를 무작위로 채운다.
 * 척추가 있으면 막대가 절대 두 동강 나지 않는다 (무작위 배정은 대부분 끊어짐).
 */
export function spinedAssignment(rand: () => number, emptyBias = 0.15): string | null {
  const owner = new Array<number>(64).fill(-2); // -2 = 미정
  const idx = (c: Vec3) => (c[0] + 2) * 16 + (c[1] + 2) * 4 + (c[2] + 2);
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? [-2, -1] : [0, 1];
    const u = [-1, 0][Math.floor(rand() * 2)];
    const v = side[Math.floor(rand() * 2)];
    for (let t = -2; t <= 1; t++) {
      const c: Vec3 = i < 2 ? [t, u, v] : i < 4 ? [v, t, u] : [u, v, t];
      const k = idx(c);
      if (owner[k] !== -2 && owner[k] !== i) return null; // 척추끼리 충돌
      owner[k] = i;
    }
  }
  return CORE.map((c, k) => {
    if (owner[k] >= 0) return String(owner[k]);
    const cl = claimants(c);
    if (cl.length === 0 || rand() < emptyBias) return '.';
    return String(cl[Math.floor(rand() * cl.length)]);
  }).join('');
}
