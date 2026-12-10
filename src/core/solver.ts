import { PuzzleSim, type Snapshot } from './sim';
import type { Axis, PuzzleDef } from './types';

/**
 * 자동 풀이기: 상태 공간 너비 우선 탐색(BFS).
 * "한 번의 이동" = 한 조각을 한 방향으로 원하는 만큼 미는 것 (버 퍼즐의 표준 셈법).
 * BFS라서 처음 찾은 해가 곧 최소 이동 수 → 풀 수 있는지 검증 + 난이도 측정 + 힌트에 그대로 쓴다.
 */

export type Action =
  | { kind: 'move'; part: number; axis: Axis; delta: number }
  | { kind: 'remove'; part: number; axis: Axis; dir: 1 | -1 }
  | { kind: 'tilt'; axis: Axis; dir: 1 | -1 };

export interface SolveResult {
  actions: Action[];
  explored: number;
}

export function applyAction(sim: PuzzleSim, a: Action): boolean {
  switch (a.kind) {
    case 'move':
      sim.move(a.part, a.axis, a.delta);
      return true;
    case 'remove':
      sim.remove(a.part);
      return true;
    case 'tilt': {
      const g = [0, 0, 0];
      g[a.axis] = a.dir;
      return sim.applyGravity(g).length > 0;
    }
  }
}

/** 현재 상태에서 가능한 모든 행동 */
export function listActions(sim: PuzzleSim): Action[] {
  const out: Action[] = [];
  for (let p = 0; p < sim.n; p++) {
    if (!sim.isDraggable(p)) continue;
    for (const axis of sim.axes[p]) {
      const r = sim.freeRange(p, axis);
      for (const dir of [1, -1] as const) {
        const d = dir > 0 ? r.pos : r.neg;
        if (d === Infinity) {
          if (sim.removable[p]) out.push({ kind: 'remove', part: p, axis, dir });
          else for (let k = 1; k <= sim.escapeDistance(p, axis, dir); k++) out.push({ kind: 'move', part: p, axis, delta: dir * k });
        } else {
          for (let k = 1; k <= d; k++) out.push({ kind: 'move', part: p, axis, delta: dir * k });
        }
      }
    }
  }
  if (sim.gravityParts.length) {
    for (const axis of [0, 1, 2] as Axis[]) for (const dir of [1, -1] as const) out.push({ kind: 'tilt', axis, dir });
  }
  return out;
}

export function solve(def: PuzzleDef, start?: Snapshot, maxStates = 300_000): SolveResult | null {
  const sim = new PuzzleSim(def);
  if (start) sim.restore(start);
  if (sim.isSolved()) return { actions: [], explored: 1 };

  const startKey = sim.stateKey();
  const parent = new Map<string, { from: string; action: Action } | null>([[startKey, null]]);
  const queue: Array<[string, Snapshot]> = [[startKey, sim.snapshot()]];

  for (let head = 0; head < queue.length; head++) {
    const [key, snap] = queue[head];
    sim.restore(snap);
    const actions = listActions(sim);
    for (const action of actions) {
      sim.restore(snap);
      if (!applyAction(sim, action)) continue;
      const k = sim.stateKey();
      if (parent.has(k)) continue;
      parent.set(k, { from: key, action });
      if (sim.isSolved()) {
        const path: Action[] = [];
        let cur: string = k;
        for (let link = parent.get(cur); link; link = parent.get(cur)) {
          path.push(link.action);
          cur = link.from;
        }
        return { actions: path.reverse(), explored: parent.size };
      }
      if (parent.size > maxStates) return null;
      queue.push([k, sim.snapshot()]);
    }
  }
  return null; // 풀 수 없음
}

/** 버 퍼즐의 "레벨": 첫 조각이 빠질 때까지의 이동 수 */
export function levelOf(actions: Action[]): number {
  const i = actions.findIndex((a) => a.kind === 'remove');
  return i < 0 ? actions.length : i + 1;
}
