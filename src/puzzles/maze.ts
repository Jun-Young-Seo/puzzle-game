import { box, shape } from '../core/shape';
import type { PuzzleDef, Vec3 } from '../core/types';

/**
 * 기울이기 미로: 쟁반을 기울이면 쇠구슬이 벽이나 기둥에 닿을 때까지 굴러간다 (중간에 멈출 수 없다).
 * 테두리의 출구(빨간 바닥)로 구슬을 내보내면 성공.
 *
 * 배치는 scripts/gen-maze.ts 가 찾은 것: 최소 10번 기울이기, 어디로 굴러도 다시 길이 있는(함정 없는) 미로.
 * '#' = 기둥, 'o' = 구슬. 윗줄이 먼 쪽.
 */

const N = 7;
const LAYOUT = ['...#...', '.......', '#......', '....#..', '......#', '.#.o...', '..#....'];
const EXIT_ROW = 3; // 왼쪽 테두리, 4번째 줄

const pillars: Vec3[] = [];
let ball: Vec3 = [0, 1, 0];
LAYOUT.forEach((row, r) =>
  [...row].forEach((ch, c) => {
    if (ch === '#') pillars.push([c + 1, 1, r + 1]);
    if (ch === 'o') ball = [c + 1, 1, r + 1];
  }),
);
const ez = EXIT_ROW + 1;

// 밝은 바닥 위에 진한 벽·기둥: 미로 구조가 한눈에 들어오도록 색 대비를 크게
const floor = shape(box(0, 0, 0, N + 1, 0, N + 1)).sub(box(0, 0, ez, 0, 0, ez)).cells();
const walls = shape(
  box(0, 1, 0, N + 1, 1, 0),
  box(0, 1, N + 1, N + 1, 1, N + 1),
  box(0, 1, 1, 0, 1, N),
  box(N + 1, 1, 1, N + 1, 1, N),
  pillars,
)
  .sub(box(0, 1, ez, 0, 1, ez))
  .cells();
const exit = shape(box(0, 0, ez, 0, 0, ez)).cells(); // 벽 틈의 빨간 바닥 = 출구

export const maze: PuzzleDef = {
  id: 'maze',
  title: '기울이기 미로',
  goalText: '구슬을 왼쪽 출구로 굴려 내보내세요',
  blurb: '쟁반을 기울여 구슬 굴리기',
  goal: { type: 'removed', part: 'ball' },
  control: 'tilt',
  view: [0, 0],
  elevation: 1.0,
  zoom: 0.84,
  parts: [
    { id: 'floor', cells: floor, role: 'pale', fixed: true, grain: 0 },
    // 벽과 기둥은 바닥에 붙어 있는 고정 부품 하나 (떨어져 있어도 한 메시로 그리면 그리기 호출이 적다)
    { id: 'walls', cells: walls, role: 'dark', fixed: true, grain: 0 },
    { id: 'exit', cells: exit, role: 'red', fixed: true, grain: 0 },
    { id: 'ball', cells: [ball], role: 'steel', look: 'ball', gravity: true, axes: [0, 2], removable: true },
  ],
  coach: {
    start: '빈 곳을 끌면 쟁반이 기울어요. 구슬은 무언가에 닿을 때까지 굴러가요.',
  },
};
