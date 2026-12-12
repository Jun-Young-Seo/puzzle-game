/**
 * 자물쇠(빗장 사슬) 퍼즐 탐색기. 일반 풀이기(solve)를 그대로 써서 무작위 설계를 평가한다.
 *
 * 구조 (앞에서 보면 전부 보이는 평면 자물쇠):
 *   ┌───────────────┐
 *   │   ███ ███ ██  │ ← 위 빗장 B (가로로 움직임, 아랫면에 홈)
 *   │  ▮   ▮    ▮   │ ← 쇠핀 (세로로 움직임). 아래 빗장 홈이나 위 빗장 홈 중 한 곳에만 들어갈 수 있다
 *   │ ██▄██▄███▄    ═  ← 열쇠 빗장 K (가로, 오른쪽 출구로 빼내야 함. 윗면에 홈)
 *   └───────────────┘
 * 핀 길이 = 두 빗장 사이 틈 + 1 이라서, 핀은 늘 K 아니면 B 둘 중 하나를 잠근다 (실린더 자물쇠의 핀 원리).
 *
 * 사용: npx tsx scripts/gen-lock.ts [초] [seed]
 */
import { solve, type Action } from '../src/core/solver';
import type { PuzzleDef, Vec3 } from '../src/core/types';
import { lockDef, type LockSpec } from '../src/puzzles/lock';

const args = process.argv.slice(2).map(Number);
const SECONDS = args[0] || 30;
let seed = args[1] || 5;
function rand(): number {
  seed ^= seed << 13;
  seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return seed / 4294967296;
}
const ri = (n: number) => Math.floor(rand() * n);

function overlaps(def: PuzzleDef): boolean {
  const seen = new Set<string>();
  for (const p of def.parts)
    for (const c of p.cells as Vec3[]) {
      const k = c.join(',');
      if (seen.has(k)) return true;
      seen.add(k);
    }
  return false;
}

function pick(n: number, from: number, to: number): number[] {
  const out = new Set<number>();
  while (out.size < n) out.add(from + ri(to - from + 1));
  return [...out].sort((a, b) => a - b);
}

/** 풀이에서 같은 조각이 방향을 바꾼 횟수 (되돌아가야 하는 함정의 개수) */
function reversals(actions: Action[]): number {
  const last = new Map<number, number>();
  let n = 0;
  for (const a of actions) {
    if (a.kind !== 'move') continue;
    const d = Math.sign(a.delta);
    const prev = last.get(a.part);
    if (prev !== undefined && prev !== d) n++;
    last.set(a.part, d);
  }
  return n;
}

function randomSpec(): LockSpec {
  const W = 9;
  const kLen = 6 + ri(2);
  const bLen = W - 1 - ri(2);
  const nPeg = 2 + ri(2);
  const cols = pick(nPeg, 2, W - 1);
  const kNotch = pick(1 + ri(3), 1, kLen - 1);
  const bNotch = pick(1 + ri(3), 0, bLen - 1);
  const bSlot = rand() < 0.4 ? pick(1, 0, bLen - 1).filter((i) => !bNotch.includes(i)) : [];
  const bX = 1 + ri(W - bLen + 1);
  const pegs = cols.map((x) => {
    const len = rand() < 0.75 ? 4 : 5;
    return { x, y: 2 + ri(2), len };
  });
  return { W, kNotch, kLen, bLen, bX, bNotch, bSlot, pegs };
}

const t0 = Date.now();
let best = -Infinity;
let tried = 0;
while (Date.now() - t0 < SECONDS * 1000) {
  const spec = randomSpec();
  const def = lockDef(spec);
  if (overlaps(def)) continue;
  tried++;
  const res = solve(def, undefined, 20_000);
  if (!res) continue;
  const len = res.actions.length;
  const rev = reversals(res.actions);
  const score = len + rev * 3 - spec.pegs.length * 0.5;
  if (score > best && len >= 6) {
    best = score;
    console.log(`len=${len} reversals=${rev} pegs=${spec.pegs.length}`);
    console.log(JSON.stringify(spec));
  }
}
console.log(`tried ${tried}`);
