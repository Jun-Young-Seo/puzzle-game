import { box, shape } from '../core/shape';
import type { PuzzleDef } from '../core/types';

/**
 * ③ 비밀 상자
 * 좌표: x 0..11 (왼→오), y 0..7 (아래→위), z 0..9 (뒤→앞). 앞면 = +z.
 *
 * 구조 (윗면 앞쪽의 "엿보기 틈"으로 전부 보인다):
 *  - 뚜껑은 +x 로 밀어서 연다. 쇠핀(앞뒤로만 움직임)이 뚜껑의 홈에 걸려 있다.
 *    (홈이 2칸이라 뚜껑은 1칸만 덜컥 움직이고 멈춘다 → "무언가 걸려 있다"는 단서)
 *  - 핀 바로 앞자리는 앞판의 빨간 "이빨"이 막고 있다. 앞판을 옆으로 밀면 그 자리가 빈다.
 *  - 핀은 손으로 못 만진다. 앞면이 바닥을 향하게 상자를 기울이면 핀이 빈자리로 굴러 내려간다.
 * 틈으로 핀·뚜껑 홈·이빨이 한 번에 보이므로, 소리에 의존하지 않고 눈으로 추론할 수 있다.
 * 풀이: 앞판 밀기 → 앞면이 아래로 기울이기 → 뚜껑 빼기 → 안의 보물 꺼내기.
 */

const body = shape(
  box(0, 0, 0, 11, 1, 9), // 바닥
  box(0, 2, 0, 11, 5, 1), // 뒷벽
  box(0, 2, 8, 11, 5, 9), // 앞벽
  box(0, 2, 2, 1, 5, 7), // 왼벽
  box(10, 2, 2, 11, 5, 7), // 오른벽
  // 뚜껑 높이(y=6): 앞뒤 벽과 왼쪽 마개
  box(0, 6, 0, 11, 6, 1),
  box(0, 6, 8, 11, 6, 9),
  box(0, 6, 2, 1, 6, 7),
  // 맨 위(y=7): 뚜껑을 붙잡는 앞뒤 턱(레일)과 왼쪽 마개
  box(0, 7, 0, 11, 7, 2),
  box(0, 7, 7, 11, 7, 9),
  box(0, 7, 3, 1, 7, 6),
  box(4, 2, 3, 7, 3, 6), // 보물 받침대 (뚜껑을 열면 바로 보이도록 높이 올림)
)
  .sub(
    box(4, 3, 9, 7, 6, 9), // 앞판이 들어가는 오목한 자리 (앞판 3칸 + 여유 1칸)
    box(6, 6, 8, 7, 6, 8), // 핀 통로 + 이빨이 미끄러지는 홈
    box(5, 7, 7, 7, 7, 8), // 엿보기 틈: 위에서 핀·뚜껑 홈·이빨이 내려다보인다
  )
  .cells();

const lid = shape(box(2, 6, 2, 11, 6, 7), box(2, 7, 3, 11, 7, 6))
  .sub(box(5, 6, 7, 6, 6, 7)) // 핀이 걸리는 홈 (2칸)
  .cells();

const panel = shape(box(4, 3, 9, 6, 6, 9), [[6, 6, 8]]).cells(); // 앞판 + 안쪽 이빨
const pin = shape([[6, 6, 7]]).cells();
const treasure = shape(box(4, 4, 3, 7, 4, 6), box(5, 5, 4, 6, 5, 5)).cells(); // 계단식 금괴

export const secretBox: PuzzleDef = {
  id: 'box',
  title: '비밀 상자',
  goalText: '상자를 열고 안의 것을 꺼내세요',
  blurb: '작은 틈으로 안을 들여다보세요',
  goal: { type: 'removed', part: 'treasure' },
  view: [-0.5, 0.35],
  faceNames: ['오른쪽 면', '왼쪽 면', '뚜껑', '바닥', '앞면', '뒷면'],
  parts: [
    { id: 'body', cells: body, role: 'dark', fixed: true, grain: 0 },
    { id: 'lid', cells: lid, role: 'light', axes: [0], grain: 0 },
    { id: 'panel', cells: panel, role: 'red', axes: [0], removable: false, grain: 1 },
    { id: 'pin', cells: pin, role: 'metal', gravity: true, axes: [2] },
    { id: 'treasure', cells: treasure, role: 'gold', axes: [1] },
  ],
  coach: {
    start: '윗면 앞쪽의 작은 틈을 들여다보세요. 무엇이 뚜껑을 붙잡고 있나요?',
    blocked: '빨갛게 빛난 곳이 막고 있어요. 틈 안을 잘 보세요.',
    gravity: '딸깍! 핀이 빈자리로 굴러 내려갔어요.',
    removed: { lid: '열렸다! 안에 뭔가 있어요.' },
  },
};
