/**
 * 블록 탈출 퍼즐 생성기.
 *
 * 6×6 쟁반, 오른쪽 벽 ER번째 줄에 출구. 블록은 자기 긴 방향으로만 미끄러진다.
 * 목표: 빨간 블록(X, 가로 2칸)을 출구로 빼내기.
 *
 * 방법 ("가장 먼 상태 찾기")
 *  1) 블록을 무작위로 배치한다.
 *  2) 그 배치에서 갈 수 있는 모든 상태를 BFS로 전부 모은다 (연결 성분).
 *  3) 그 중 "빨간 블록 앞이 뚫린" 상태들을 동시에 출발점으로 삼아 다시 BFS (다중 출발 BFS).
 *  4) 거리가 가장 먼 상태 = 이 블록 구성으로 만들 수 있는 가장 어려운 문제.
 * 무작위 배치를 수천 번 반복하며 가장 좋은 것을 고른다.
 *
 * 사용: npx tsx scripts/gen-slide.ts [최소수] [블록수 최소] [블록수 최대] [초] [seed] [정확한 수(선택)]
 *  - 정확한 수를 주면 가장 먼 상태 대신 딱 그 거리의 상태를 고른다 (쉬운 문제용)
 */

const N = 6;
const ER = 2; // 출구가 있는 줄

interface Block {
  horiz: boolean;
  len: number;
  /** 가로 블록이면 줄(row), 세로 블록이면 칸(col) */
  line: number;
}

const args = process.argv.slice(2).map(Number);
const MIN_D = args[0] || 10;
const KMIN = args[1] || 8;
const KMAX = args[2] || 12;
const SECONDS = args[3] || 30;
let seed = args[4] || 1;
const EXACT = args[5] || 0;

function rand(): number {
  seed ^= seed << 13;
  seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return seed / 4294967296;
}
const ri = (n: number) => Math.floor(rand() * n);

function occupancy(blocks: Block[], pos: ArrayLike<number>): Int8Array {
  const g = new Int8Array(N * N).fill(-1);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    for (let k = 0; k < b.len; k++) {
      const x = b.horiz ? pos[i] + k : b.line;
      const y = b.horiz ? b.line : pos[i] + k;
      g[y * N + x] = i;
    }
  }
  return g;
}

function encode(pos: ArrayLike<number>): number {
  let k = 0;
  for (let i = 0; i < pos.length; i++) k = k * N + pos[i];
  return k;
}

/** 빨간 블록(0번) 오른쪽이 출구까지 비어 있나 */
function solved(blocks: Block[], g: Int8Array, pos: ArrayLike<number>): boolean {
  for (let x = pos[0] + blocks[0].len; x < N; x++) if (g[ER * N + x] >= 0) return false;
  return true;
}

function neighbors(blocks: Block[], pos: Int8Array, out: (p: Int8Array) => void): void {
  const g = occupancy(blocks, pos);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const at = (t: number) => (b.horiz ? g[b.line * N + t] : g[t * N + b.line]);
    for (let t = pos[i] - 1; t >= 0 && at(t) < 0; t--) {
      const q = Int8Array.from(pos);
      q[i] = t;
      out(q);
    }
    for (let t = pos[i] + b.len; t < N && at(t) < 0; t++) {
      const q = Int8Array.from(pos);
      q[i] = t - b.len + 1;
      out(q);
    }
  }
}

interface Result {
  d: number;
  blocks: Block[];
  pos: Int8Array;
  states: number;
}

function analyze(blocks: Block[], start: Int8Array): Result | null {
  // 1) 연결 성분 전부
  const index = new Map<number, number>();
  const states: Int8Array[] = [];
  index.set(encode(start), 0);
  states.push(start);
  for (let h = 0; h < states.length; h++) {
    neighbors(blocks, states[h], (q) => {
      const k = encode(q);
      if (!index.has(k)) {
        index.set(k, states.length);
        states.push(q);
      }
    });
    if (states.length > 400_000) return null;
  }
  // 2) 다중 출발 BFS
  const dist = new Int32Array(states.length).fill(-1);
  const queue: number[] = [];
  states.forEach((s, i) => {
    if (solved(blocks, occupancy(blocks, s), s)) {
      dist[i] = 0;
      queue.push(i);
    }
  });
  if (!queue.length) return null;
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    neighbors(blocks, states[i], (q) => {
      const j = index.get(encode(q))!;
      if (dist[j] < 0) {
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
    });
  }
  let best = 0;
  if (EXACT) {
    best = -1;
    for (let i = 0; i < states.length; i++) if (dist[i] === EXACT) best = i;
    if (best < 0) return null;
  } else for (let i = 1; i < states.length; i++) if (dist[i] > dist[best]) best = i;
  return { d: dist[best], blocks, pos: states[best], states: states.length };
}

function randomPuzzle(k: number): { blocks: Block[]; pos: Int8Array } | null {
  const blocks: Block[] = [{ horiz: true, len: 2, line: ER }];
  const pos: number[] = [ri(N - 1)];
  const g = new Int8Array(N * N).fill(-1);
  g[ER * N + pos[0]] = g[ER * N + pos[0] + 1] = 0;
  for (let tries = 0; blocks.length < k + 1 && tries < 400; tries++) {
    const horiz = rand() < 0.5;
    const len = rand() < 0.28 ? 3 : 2;
    const line = ri(N);
    if (horiz && line === ER) continue; // 출구 줄엔 가로 블록 금지 (빨간 블록만)
    const p = ri(N - len + 1);
    let ok = true;
    for (let t = 0; t < len && ok; t++) {
      const x = horiz ? p + t : line, y = horiz ? line : p + t;
      if (g[y * N + x] >= 0) ok = false;
    }
    if (!ok) continue;
    const id = blocks.length;
    blocks.push({ horiz, len, line });
    pos.push(p);
    for (let t = 0; t < len; t++) {
      const x = horiz ? p + t : line, y = horiz ? line : p + t;
      g[y * N + x] = id;
    }
  }
  if (blocks.length < k + 1) return null;
  return { blocks, pos: Int8Array.from(pos) };
}

function render(r: Result): string[] {
  const g = occupancy(r.blocks, r.pos);
  const names = 'XABCDEFGHIJKLMNOPQRSTUVWYZ';
  const rows: string[] = [];
  for (let y = 0; y < N; y++) {
    let s = '';
    for (let x = 0; x < N; x++) s += g[y * N + x] < 0 ? '.' : names[g[y * N + x]];
    rows.push(s);
  }
  return rows;
}

const t0 = Date.now();
let best: Result | null = null;
let tried = 0;
while (Date.now() - t0 < SECONDS * 1000) {
  const k = KMIN + ri(KMAX - KMIN + 1);
  const rp = randomPuzzle(k);
  if (!rp) continue;
  tried++;
  const r = analyze(rp.blocks, rp.pos);
  if (!r) continue;
  // 같은 수라면 블록이 적은 쪽(더 깔끔해 보임)
  const better = !best || r.d > best.d || (r.d === best.d && r.blocks.length < best.blocks.length);
  if (better && r.d >= MIN_D) {
    best = r;
    console.log(`d=${r.d} (+1 빼내기) blocks=${r.blocks.length - 1} states=${r.states}`);
    console.log(JSON.stringify(render(r)));
  }
}
console.log(`tried ${tried} in ${SECONDS}s`);
