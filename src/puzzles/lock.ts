import { box, shape } from '../core/shape';
import type { PuzzleDef } from '../core/types';

/**
 * 자물쇠 (빗장 사슬) — 앞에서 보면 구조가 전부 보이는 평면 자물쇠.
 *
 *   ┌──────────────┐
 *   │ ████▄███▄███ │ ← 위 빗장 (가로로 움직임, 아랫면에 홈)
 *   │    ▮     ▮   │ ← 쇠핀 (위아래로 움직임)
 *   │ █▄▄▄██       ═ ← 빨간 빗장 (가로, 오른쪽 출구로 빼내야 함, 윗면에 홈)
 *   └──────────────┘
 * 핀 길이 = 두 빗장 사이 틈 + 1. 그래서 핀은 언제나 아래 빗장 아니면 위 빗장, 둘 중 하나를 잠근다
 * (실제 실린더 자물쇠의 핀과 같은 원리). 한쪽을 풀면 다른 쪽이 잠기므로 "순서"를 계획해야 한다.
 *
 * 좌표: y 0 테두리, 1-2 빨간 빗장, 3-5 틈, 6-7 위 빗장, 8 여유, 9 테두리.
 *       z 0 뒤판, 1-2 조각 층, 테두리는 1-3 (조각보다 한 칸 도드라져 액자처럼 보이게).
 * 설계값은 scripts/gen-lock.ts 가 무작위 탐색으로 찾은 것 (최소 9수, 방향 바꾸기 3번).
 */

export interface LockSpec {
  W: number;
  /** 빨간 빗장 윗줄 홈 (왼쪽 끝 기준 칸 번호) */
  kNotch: number[];
  kLen: number;
  bLen: number;
  bX: number;
  /** 위 빗장 아랫줄 홈 / 윗줄까지 뚫린 홈 (왼쪽 끝 기준) */
  bNotch: number[];
  bSlot: number[];
  pegs: { x: number; y: number; len: number }[];
}

export function lockDef(s: LockSpec): PuzzleDef {
  const W = s.W;
  const frame = shape(
    box(0, 0, 0, W + 1, 9, 0),
    box(0, 0, 1, W + 1, 0, 3),
    box(0, 9, 1, W + 1, 9, 3),
    box(0, 1, 1, 0, 8, 3),
    box(W + 1, 3, 1, W + 1, 8, 3),
  ).cells();
  const key = shape(box(1, 1, 1, s.kLen, 2, 2))
    .sub(...s.kNotch.map((i) => box(1 + i, 2, 1, 1 + i, 2, 2)))
    .cells();
  const bar = shape(box(s.bX, 6, 1, s.bX + s.bLen - 1, 7, 2))
    .sub(
      ...s.bNotch.map((i) => box(s.bX + i, 6, 1, s.bX + i, 6, 2)),
      ...s.bSlot.map((i) => box(s.bX + i, 6, 1, s.bX + i, 7, 2)),
    )
    .cells();
  const pins = s.pegs.map((p) => shape(box(p.x, p.y, 1, p.x, p.y + p.len - 1, 2)).cells());
  return {
    id: 'lock',
    title: '빗장 사슬',
    goalText: '빨간 빗장을 오른쪽으로 빼내세요',
    blurb: '쇠핀은 위아래 중 한쪽만 잠근다',
    goal: { type: 'removed', part: 'key' },
    view: [-0.22, 0.12],
    parts: [
      { id: 'frame', cells: frame, role: 'dark', fixed: true, grain: 0 },
      { id: 'key', cells: key, role: 'red', axes: [0], grain: 0 },
      { id: 'bar', cells: bar, role: 'light', axes: [0], removable: false, grain: 0 },
      ...pins.map((cells, i) => ({ id: `pin${i}`, cells, role: 'metal' as const, axes: [1 as const], removable: false })),
    ],
    coach: {
      start: '쇠핀은 아래 빗장 홈이나 위 빗장 홈, 한쪽에만 들어갈 수 있어요.',
    },
  };
}

export const lock = lockDef({
  W: 9,
  kNotch: [1, 2, 3],
  kLen: 6,
  bLen: 8,
  bX: 1,
  bNotch: [0, 1, 4],
  bSlot: [],
  pegs: [
    { x: 3, y: 2, len: 4 },
    { x: 5, y: 3, len: 4 },
  ],
});
