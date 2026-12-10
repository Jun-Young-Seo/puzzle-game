// 퍼즐을 "데이터"로 표현하기 위한 타입들. 렌더링(Three.js)과 완전히 무관하다.

export type Vec3 = readonly [number, number, number];
export type Axis = 0 | 1 | 2; // x, y, z

/** 재질 역할. 스킨이 역할 → 실제 재질을 정한다 (모양과 외형의 분리). */
export type Role = 'light' | 'dark' | 'red' | 'mid' | 'pale' | 'metal' | 'gold';

export interface PartDef {
  id: string;
  /** 부품의 로컬 복셀 좌표 (오프셋 0일 때의 위치). */
  cells: Vec3[];
  role: Role;
  /** 고정 부품(몸체, 틀). 손가락으로 잡으면 퍼즐 전체가 돈다. */
  fixed?: boolean;
  /** 움직일 수 있는 축. 기본값은 x, y, z 전부. 충돌이 실제 가능한 방향을 정한다. */
  axes?: Axis[];
  /** 중력 부품: 손가락이 아니라 "퍼즐을 기울이는 것"으로만 움직인다. axes[0] 축을 따라 미끄러진다. */
  gravity?: boolean;
  /** 완전히 빼낼 수 있는지. 기본값: 고정·중력 부품이 아니면 true. */
  removable?: boolean;
  /** 나뭇결 방향. 기본값은 가장 긴 축. */
  grain?: Axis;
}

export type Goal =
  | { type: 'removed'; part: string }
  /** 움직일 수 있는 조각이 하나 이하로 남을 때까지 분해 */
  | { type: 'disassembled' };

export interface CoachScript {
  start?: string;
  /** 처음으로 막혔을 때 */
  blocked?: string;
  /** 특정 부품이 빠졌을 때 */
  removed?: Record<string, string>;
  /** 중력 부품이 처음 움직였을 때 */
  gravity?: string;
}

export interface PuzzleDef {
  id: string;
  title: string;
  /** 목표 설명 (HUD에 표시) */
  goalText: string;
  /** 목록 화면의 한 줄 소개 */
  blurb: string;
  parts: PartDef[];
  goal: Goal;
  coach?: CoachScript;
  /** 처음 보여줄 퍼즐 방향 (라디안, [yaw, pitch]) */
  view?: [number, number];
  /** 로컬 축 방향(+x,-x,+y,-y,+z,-z)의 이름. "기울이기" 힌트 문구에 쓴다. */
  faceNames?: [string, string, string, string, string, string];
}
