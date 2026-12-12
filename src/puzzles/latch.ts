import { box, shape } from '../core/shape';
import type { PuzzleDef } from '../core/types';

/**
 * ① 빗장 (튜토리얼)
 * 받침 위 두 기둥에 빗장이 꽂혀 있고, 빗장 홈에 끼운 멈춤쇠가 빗장을 막는다.
 * 풀이: 멈춤쇠를 뽑는다 → 빗장을 뺀다. (2수)
 */

const frame = shape(
  box(0, 0, 0, 12, 0, 3), // 받침판
  box(1, 1, 0, 2, 4, 3), // 왼쪽 기둥
  box(8, 1, 0, 9, 4, 3), // 오른쪽 기둥
)
  .sub(box(1, 2, 1, 2, 3, 2), box(8, 2, 1, 9, 3, 2)) // 빗장 구멍
  .cells();

const bolt = shape(
  box(0, 2, 1, 11, 3, 2), // 막대
  box(12, 1, 0, 13, 4, 3), // 손잡이
)
  .sub(box(5, 3, 1, 6, 3, 2)) // 멈춤쇠가 끼는 홈
  .cells();

const stopper = shape(box(5, 3, 1, 6, 6, 2)).cells();

export const latch: PuzzleDef = {
  id: 'latch',
  title: '빗장',
  goalText: '빗장을 빼내세요',
  blurb: '조작을 익히는 첫 퍼즐',
  goal: { type: 'removed', part: 'bolt' },
  view: [-0.45, 0.32],
  parts: [
    { id: 'frame', cells: frame, role: 'dark', fixed: true, grain: 0 },
    { id: 'bolt', cells: bolt, role: 'light', grain: 0 },
    { id: 'stopper', cells: stopper, role: 'red', grain: 1 },
  ],
  coach: {
    start: '조각을 누르면 움직일 수 있는 방향이 화살표로 보여요. 빈 곳을 끌면 퍼즐이 돌아가요.',
    blocked: '막혔네요. 무엇이 빗장을 붙잡고 있을까요?',
    removed: { stopper: '좋아요! 이제 빗장을 끝까지 당겨보세요.' },
  },
};
