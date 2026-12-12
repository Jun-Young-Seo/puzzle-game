import { burrPieces, STICK_AXIS } from '../core/burr';
import type { Axis, PuzzleDef, Role } from '../core/types';

/**
 * ② 엇갈린 막대 — 6조각 버 퍼즐.
 * 64글자 배정 문자열은 scripts/gen-burr.ts 가 자동 탐색해서 찾은 것.
 * (풀 수 있음, 한 번에 한 조각씩만 움직여서 분해 가능 — 테스트에서 검증)
 */

const ROLES: Role[] = ['light', 'dark', 'red', 'mid', 'pale', 'dark'];

function burrDef(id: string, title: string, blurb: string, assign: string, view: [number, number]): PuzzleDef {
  const pieces = burrPieces(assign);
  return {
    id,
    title,
    goalText: '막대를 모두 분리하세요',
    blurb,
    goal: { type: 'disassembled' },
    view,
    coach: {
      start: '막대를 꾹 누르고 있으면 나머지가 투명해져서 그 막대의 홈이 보여요.',
    },
    parts: pieces.map((cells, i) => ({
      id: `stick${i}`,
      cells,
      role: ROLES[i],
      grain: STICK_AXIS[i] as Axis,
    })),
  };
}

// 레벨 5 (첫 조각까지 5수, 완전 분해 14수)
export const burr = burrDef(
  'burr',
  '엇갈린 막대',
  '여섯 막대가 서로를 붙잡고 있다',
  '.22.02210021.22.4.2444210.5155554..4444403115555.33.03310331.33.',
  [-0.6, 0.5],
);
