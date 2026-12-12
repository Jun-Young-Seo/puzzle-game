import { box, shape } from '../core/shape';
import type { Axis, PartDef, PuzzleDef, Vec3 } from '../core/types';

/**
 * 블록 탈출: 쟁반 위 나무 블록들이 각자 "길쭉한 방향"으로만 미끄러진다.
 * 빨간 블록을 오른쪽 벽의 출구(빨간 바닥)로 빼내면 성공.
 *
 * 배치는 scripts/gen-slide.ts 가 찾은 것. 글자 하나 = 블록 하나, X = 빨간 블록.
 * 윗줄이 화면 안쪽(먼 쪽), 아랫줄이 내 쪽.
 *
 * 한눈에 읽히도록
 *  - 블록은 벽보다 높게(2칸) 세워서 윤곽이 또렷하게
 *  - 가로 블록 = 밝은 단풍나무, 세로 블록 = 진한 참나무 (색만 봐도 움직이는 방향을 안다)
 *  - 나뭇결도 움직이는 방향으로 나 있다
 */

const N = 6;

export function slideDef(id: string, title: string, blurb: string, rows: string[], coach?: PuzzleDef['coach']): PuzzleDef {
  const cells = new Map<string, Vec3[]>();
  rows.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === '.') return;
      if (!cells.has(ch)) cells.set(ch, []);
      cells.get(ch)!.push([c + 1, 0, r + 1]);
    }),
  );
  const exitZ = cells.get('X')![0][2];

  const tray = shape(
    box(0, 0, 0, N + 1, 0, N + 1),
    box(0, 1, 0, N + 1, 1, 0),
    box(0, 1, N + 1, N + 1, 1, N + 1),
    box(0, 1, 1, 0, 1, N),
    box(N + 1, 1, 1, N + 1, 1, N),
  )
    .sub(box(N + 1, 0, exitZ, N + 1, 1, exitZ))
    .cells();
  const exit = shape(box(N + 1, 0, exitZ, N + 1, 0, exitZ)).cells(); // 벽 틈의 빨간 바닥 = 출구

  const blocks: PartDef[] = [];
  for (const [ch, cs] of [...cells].sort(([a], [b]) => (a === 'X' ? -1 : b === 'X' ? 1 : a.localeCompare(b)))) {
    const horiz = cs.every((c) => c[2] === cs[0][2]);
    const axis: Axis = horiz ? 0 : 2;
    const vox = cs.flatMap((c): Vec3[] => [
      [c[0], 1, c[2]],
      [c[0], 2, c[2]],
    ]);
    blocks.push(
      ch === 'X'
        ? { id: 'key', cells: vox, role: 'red', axes: [0], grain: 0 }
        : { id: `b${ch}`, cells: vox, role: horiz ? 'light' : 'mid', axes: [axis], removable: false, grain: axis },
    );
  }

  return {
    id,
    title,
    goalText: '빨간 블록을 오른쪽 출구로 빼내세요',
    blurb,
    goal: { type: 'removed', part: 'key' },
    view: [0, 0],
    elevation: 1.05,
    zoom: 0.84,
    parts: [
      { id: 'tray', cells: tray, role: 'dark', fixed: true, grain: 0 },
      { id: 'exit', cells: exit, role: 'red', fixed: true, grain: 0 },
      ...blocks,
    ],
    coach,
  };
}

// 9수 + 빼내기 (블록 7개)
export const slideEasy = slideDef(
  'slide',
  '블록 탈출',
  '몇 수 앞을 내다보는 연습',
  ['GFDDBC', 'GF..BC', 'XX..B.', '..E.AA', '..E...', '..E...'],
  {
    start: '블록은 길쭉한 방향으로만 미끄러져요. 빨간 블록을 오른쪽 출구로!',
    blocked: '빨갛게 빛난 블록이 막고 있어요. 그 블록은 어디로 비킬 수 있을까요?',
  },
);

// 20수 + 빼내기 (블록 9개)
export const slideHard = slideDef('slide-hard', '블록 탈출 2', '도전 · 최소 21수', [
  '..HDDD',
  '..HB.I',
  '.XXBGI',
  'AF.BGE',
  'AFCCGE',
  '......',
]);
