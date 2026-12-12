import { describe, expect, it } from 'vitest';
import { cellKey, isConnected } from '../src/core/shape';
import { PuzzleSim } from '../src/core/sim';
import { applyAction, levelOf, listActions, solve } from '../src/core/solver';
import { PUZZLES } from '../src/puzzles';
import { secretBox } from '../src/puzzles/box';
import { burr } from '../src/puzzles/burr';
import { latch } from '../src/puzzles/latch';
import { lock } from '../src/puzzles/lock';
import { maze } from '../src/puzzles/maze';
import { slideEasy, slideHard } from '../src/puzzles/slide';

describe('모든 퍼즐 공통', () => {
  for (const def of PUZZLES) {
    it(`${def.id}: 부품끼리 겹치지 않고, 움직이는 부품은 한 덩어리`, () => {
      const seen = new Set<number>();
      for (const p of def.parts) {
        // 고정 부품(바닥에 붙은 기둥 등)은 떨어져 있어도 된다
        if (!p.fixed) expect(isConnected(p.cells), p.id).toBe(true);
        for (const c of p.cells) {
          const k = cellKey(c[0], c[1], c[2]);
          expect(seen.has(k), `${p.id} overlaps at ${c}`).toBe(false);
          seen.add(k);
        }
      }
    });

    it(`${def.id}: 풀 수 있다`, () => {
      expect(solve(def)).not.toBeNull();
    });

    it(`${def.id}: 처음부터 목표 조각이 바로 빠지지는 않는다`, () => {
      const res = solve(def)!;
      expect(res.actions.length).toBeGreaterThan(1);
    });
  }
});

describe('PuzzleSim', () => {
  it('restore 는 바뀐 부품만 다시 놓아도 처음부터 만든 것과 똑같다', () => {
    const a = new PuzzleSim(slideHard);
    const snaps = [a.snapshot()];
    // 무작위로 몇 수 진행하며 스냅샷 수집
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 40; i++) {
      const acts = listActions(a).filter((x) => x.kind === 'move');
      applyAction(a, acts[Math.floor(rnd() * acts.length)]);
      snaps.push(a.snapshot());
    }
    for (let i = 0; i < 30; i++) {
      const s = snaps[Math.floor(rnd() * snaps.length)];
      a.restore(s);
      const b = new PuzzleSim(slideHard);
      b.restore(s);
      for (let p = 0; p < a.n; p++)
        for (const ax of [0, 2] as const) expect(a.freeRange(p, ax)).toEqual(b.freeRange(p, ax));
    }
  });

  it('blockers: 무엇이 막고 있는지 알려준다', () => {
    const sim = new PuzzleSim(latch);
    expect(sim.blockers(sim.index('bolt'), 0, 1)).toEqual([sim.index('stopper')]);
    expect(sim.blockers(sim.index('stopper'), 1, 1)).toEqual([]); // 위로는 막힌 게 없다
  });
});

describe('빗장', () => {
  it('처음엔 빗장이 꼼짝 못 하고, 멈춤쇠를 빼면 빠진다', () => {
    const sim = new PuzzleSim(latch);
    const bolt = sim.index('bolt');
    expect(sim.freeRange(bolt, 0)).toEqual({ neg: 0, pos: 0 });
    const stopper = sim.index('stopper');
    expect(sim.freeRange(stopper, 1).pos).toBe(Infinity);
    sim.remove(stopper);
    expect(sim.freeRange(bolt, 0).pos).toBe(Infinity);
    expect(solve(latch)!.actions.length).toBe(2);
  });
});

describe('블록 탈출', () => {
  it('최소 수: 쉬움 9+1, 어려움 20+1', () => {
    expect(solve(slideEasy)!.actions.length).toBe(10);
    expect(solve(slideHard)!.actions.length).toBe(21);
  });

  it('빨간 블록 말고는 아무것도 쟁반 밖으로 나갈 수 없다', () => {
    for (const def of [slideEasy, slideHard]) {
      const sim = new PuzzleSim(def);
      for (let p = 0; p < sim.n; p++) {
        if (sim.fixed[p] || def.parts[p].id === 'key') continue;
        const r = sim.freeRange(p, sim.axes[p][0]);
        expect(Number.isFinite(r.pos) && Number.isFinite(r.neg), def.parts[p].id).toBe(true);
      }
    }
  });
});

describe('기울이기 미로', () => {
  it('최소 10번 기울여야 나간다 (모두 기울이기)', () => {
    const res = solve(maze)!;
    expect(res.actions.length).toBe(10);
    expect(res.actions.every((a) => a.kind === 'tilt')).toBe(true);
  });

  it('구슬은 벽에 닿을 때까지 굴러가고, 출구 줄에서는 밖으로 빠진다', () => {
    const sim = new PuzzleSim(maze);
    const ball = sim.index('ball');
    // 오른쪽으로 기울이면 오른쪽 벽까지 (x=7)
    const moves = sim.applyGravity([1, -0.3, 0], 0.42);
    expect(moves.length).toBe(1);
    expect(sim.offsets[ball * 3] + maze.parts[ball].cells[0][0]).toBe(7);
    // 수평이면 아무 일도 없다
    expect(sim.applyGravity([0, -1, 0], 0.42)).toEqual([]);
    // 풀이를 끝까지 따라가면 구슬이 빠져 있다
    const s2 = new PuzzleSim(maze);
    for (const a of solve(maze)!.actions) applyAction(s2, a);
    expect(s2.removed[ball]).toBe(true);
  });
});

describe('빗장 사슬', () => {
  it('최소 9수, 중간에 방향을 바꿔야 하는 수가 있다', () => {
    const res = solve(lock)!;
    expect(res.actions.length).toBe(9);
    const dir = new Map<number, number>();
    let reversals = 0;
    for (const a of res.actions) {
      if (a.kind !== 'move') continue;
      const d = Math.sign(a.delta);
      if (dir.has(a.part) && dir.get(a.part) !== d) reversals++;
      dir.set(a.part, d);
    }
    expect(reversals).toBeGreaterThanOrEqual(2);
  });
});

describe('버 퍼즐', () => {
  it('레벨 5', () => {
    expect(levelOf(solve(burr)!.actions)).toBe(5);
  });

  it('처음엔 어떤 막대도 바로 빠지지 않는다', () => {
    const sim = new PuzzleSim(burr);
    for (let p = 0; p < sim.n; p++)
      for (const a of [0, 1, 2] as const) {
        const r = sim.freeRange(p, a);
        expect(r.pos === Infinity || r.neg === Infinity).toBe(false);
      }
  });
});

describe('비밀 상자', () => {
  it('뚜껑은 1칸만 덜컥 움직인다 (핀에 걸림)', () => {
    const sim = new PuzzleSim(secretBox);
    expect(sim.freeRange(sim.index('lid'), 0)).toEqual({ neg: 0, pos: 1 });
  });

  it('앞판을 밀기 전에는 기울여도 핀이 안 움직인다', () => {
    const sim = new PuzzleSim(secretBox);
    expect(sim.applyGravity([0, 0, 1])).toEqual([]);
  });

  it('앞판 → 앞면이 아래로 기울이기 → 뚜껑이 빠진다', () => {
    const sim = new PuzzleSim(secretBox);
    const panel = sim.index('panel');
    expect(sim.freeRange(panel, 0)).toEqual({ neg: 0, pos: 1 });
    sim.move(panel, 0, 1);
    expect(sim.applyGravity([0, -1, 0])).toEqual([]);
    const moves = sim.applyGravity([0, 0, 1]);
    expect(moves).toEqual([{ part: sim.index('pin'), axis: 2, delta: 1 }]);
    expect(sim.freeRange(sim.index('lid'), 0).pos).toBe(Infinity);
    expect(sim.freeRange(panel, 0).neg).toBe(0);
  });

  it('최단 풀이 = 앞판, 기울이기, 뚜껑, 보물 (4수)', () => {
    const res = solve(secretBox)!;
    expect(res.actions.map((a) => a.kind)).toEqual(['move', 'tilt', 'remove', 'remove']);
  });

  it('뚜껑이 닫혀 있으면 보물은 꺼낼 수 없다', () => {
    const sim = new PuzzleSim(secretBox);
    const t = sim.index('treasure');
    for (const a of [0, 1, 2] as const) {
      const r = sim.freeRange(t, a);
      expect(r.pos === Infinity || r.neg === Infinity).toBe(false);
    }
  });
});
