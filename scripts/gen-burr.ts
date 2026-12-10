/**
 * 버 퍼즐 자동 탐색: 무작위 배정 → 언덕 오르기(hill climbing)로 "레벨"이 높은 퍼즐을 찾는다.
 * 조건: 조각마다 한 덩어리, 한 조각씩만 움직여서 완전 분해 가능(그룹 이동 불필요).
 * 실행: npm run gen:burr -- [시드] [반복수]
 */
import { burrPieces, CORE, claimants, piecesValid, spinedAssignment, STICK_AXIS } from '../src/core/burr';
import { levelOf, solve } from '../src/core/solver';
import type { Axis, PuzzleDef } from '../src/core/types';

const seed = Number(process.argv[2] ?? 1);
const iters = Number(process.argv[3] ?? 4000);

let s = seed >>> 0 || 1;
const rand = () => {
  s ^= s << 13; s >>>= 0;
  s ^= s >>> 17;
  s ^= s << 5; s >>>= 0;
  return s / 4294967296;
};

function defFor(assign: string): PuzzleDef {
  const pieces = burrPieces(assign);
  return {
    id: 'gen', title: '', goalText: '', blurb: '',
    goal: { type: 'disassembled' },
    parts: pieces.map((cells, i) => ({ id: `p${i}`, cells, role: 'light', grain: STICK_AXIS[i] as Axis })),
  };
}

interface Score { level: number; total: number; explored: number; filled: number }

function evaluate(assign: string): Score | null {
  const pieces = burrPieces(assign);
  if (!piecesValid(pieces)) return null;
  const res = solve(defFor(assign), undefined, 60_000);
  if (!res) return null;
  const filled = [...assign].filter((c) => c !== '.').length;
  return { level: levelOf(res.actions), total: res.actions.length, explored: res.explored, filled };
}

const value = (sc: Score) => sc.level * 10 + Math.min(sc.total, 14) * 0.6 + sc.filled * 0.05;

function mutate(assign: string): string {
  const a = [...assign];
  const n = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const k = Math.floor(rand() * 64);
    const cl = claimants(CORE[k]);
    if (!cl.length) continue;
    const opts = [...cl.map(String), '.'];
    a[k] = opts[Math.floor(rand() * opts.length)];
  }
  return a.join('');
}

let best: { assign: string; sc: Score } | null = null;
let cur: { assign: string; sc: Score } | null = null;
const found = new Map<string, Score>();

for (let it = 0; it < iters; it++) {
  let cand: string;
  if (!cur || rand() < 0.03) {
    const a = spinedAssignment(rand, 0.1 + rand() * 0.25);
    if (!a) continue;
    cand = a;
  }
  else cand = mutate(cur.assign);
  const sc = evaluate(cand);
  if (!sc) continue;
  if (!cur || value(sc) >= value(cur.sc)) cur = { assign: cand, sc };
  if (sc.level >= 4) found.set(cand, sc);
  if (!best || value(sc) > value(best.sc)) {
    best = { assign: cand, sc };
    console.log(`it ${it}: level ${sc.level}, total ${sc.total}, explored ${sc.explored}, filled ${sc.filled}  ${cand}`);
  }
}

console.log('\n--- level ≥ 4 후보 ---');
[...found.entries()]
  .sort((a, b) => value(b[1]) - value(a[1]))
  .slice(0, 10)
  .forEach(([a, sc]) => console.log(`L${sc.level} T${sc.total} F${sc.filled} ${a}`));
