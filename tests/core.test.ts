import { describe, expect, it } from 'vitest';
import { cellKey } from '../src/core/shape';
import { PuzzleSim } from '../src/core/sim';
import { levelOf, solve } from '../src/core/solver';
import { isConnected } from '../src/core/shape';
import { PUZZLES } from '../src/puzzles';
import { latch } from '../src/puzzles/latch';
import { secretBox } from '../src/puzzles/box';
import { burr, burrHard } from '../src/puzzles/burr';

describe('모든 퍼즐 공통', () => {
  for (const def of PUZZLES) {
    it(`${def.id}: 부품끼리 겹치지 않고, 각 부품은 한 덩어리`, () => {
      const seen = new Set<number>();
      for (const p of def.parts) {
        expect(isConnected(p.cells), p.id).toBe(true);
        for (const c of p.cells) {
          const k = cellKey(c[0], c[1], c[2]);
          expect(seen.has(k), `${p.id} overlaps at ${c}`).toBe(false);
          seen.add(k);
        }
      }
    });

    it(`${def.id}: 풀 수 있다`, () => {
      const res = solve(def);
      expect(res).not.toBeNull();
    });
  }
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

describe('버 퍼즐', () => {
  it('레벨 5 / 레벨 10', () => {
    expect(levelOf(solve(burr)!.actions)).toBe(5);
    expect(levelOf(solve(burrHard)!.actions)).toBe(10);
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
    // 똑바로 세워두면 핀은 그대로
    expect(sim.applyGravity([0, -1, 0])).toEqual([]);
    // 앞면(+z)이 아래로
    const moves = sim.applyGravity([0, 0, 1]);
    expect(moves).toEqual([{ part: sim.index('pin'), axis: 2, delta: 1 }]);
    expect(sim.freeRange(sim.index('lid'), 0).pos).toBe(Infinity);
    // 핀이 빠진 뒤엔 앞판이 되돌아가지 못한다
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
