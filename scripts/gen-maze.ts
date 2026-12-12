/**
 * 기울이기 미로 생성기.
 *
 * N×N 쟁반 안에 기둥이 서 있고, 쇠구슬은 기울인 쪽으로 무언가에 닿을 때까지 굴러간다(중간에 못 멈춤).
 * 테두리 한 곳에 출구가 있다. 상태 = 구슬 위치뿐이라 BFS가 순식간이다.
 *
 * 좋은 미로의 조건
 *  - 최소 기울이기 횟수가 충분히 많다 (MIN 이상)
 *  - 함정이 없다: 어디로 굴러가도 다시 출구까지 갈 길이 있다 (되돌리기 없이도 즐겁게)
 *  - 구슬이 갈 수 있는 곳이 넓다 (탐색하는 재미)
 *  - 기둥은 적을수록 깔끔하다
 *
 * 사용: npx tsx scripts/gen-maze.ts [최소 기울이기] [최대 기울이기] [초] [seed]
 */

const N = 7;
const args = process.argv.slice(2).map(Number);
const MIN = args[0] || 7;
const MAX = args[1] || 10;
const SECONDS = args[2] || 20;
let seed = args[3] || 3;

function rand(): number {
  seed ^= seed << 13;
  seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return seed / 4294967296;
}
const ri = (n: number) => Math.floor(rand() * n);

// 방향: 0 +x(오른쪽) 1 -x 2 +z(앞, 내 쪽) 3 -z(안쪽)
const DX = [1, -1, 0, 0];
const DZ = [0, 0, 1, -1];
const EXIT = -1;

interface Maze {
  wall: Uint8Array;
  start: number;
  /** 출구: 어느 쪽 테두리(방향 번호)의 몇 번째 줄 */
  exitDir: number;
  exitLine: number;
}

function roll(m: Maze, cell: number, d: number): number {
  let x = cell % N, z = Math.floor(cell / N);
  for (;;) {
    const nx = x + DX[d], nz = z + DZ[d];
    if (nx < 0 || nx >= N || nz < 0 || nz >= N) {
      const line = d < 2 ? z : x;
      return d === m.exitDir && line === m.exitLine ? EXIT : z * N + x;
    }
    if (m.wall[nz * N + nx]) return z * N + x;
    x = nx;
    z = nz;
  }
}

function analyze(m: Maze) {
  // 앞으로: 시작점에서 갈 수 있는 곳
  const dist = new Map<number, number>([[m.start, 0]]);
  const q = [m.start];
  let solution = -1;
  for (let h = 0; h < q.length; h++) {
    for (let d = 0; d < 4; d++) {
      const n = roll(m, q[h], d);
      if (n === EXIT) {
        if (solution < 0) solution = dist.get(q[h])! + 1;
        continue;
      }
      if (!dist.has(n)) {
        dist.set(n, dist.get(q[h])! + 1);
        q.push(n);
      }
    }
  }
  if (solution < 0) return null;
  // 함정 검사: 도달 가능한 모든 칸에서 출구까지 갈 수 있나
  for (const c of q) {
    const seen = new Set([c]);
    const qq = [c];
    let ok = false;
    for (let h = 0; h < qq.length && !ok; h++)
      for (let d = 0; d < 4; d++) {
        const n = roll(m, qq[h], d);
        if (n === EXIT) {
          ok = true;
          break;
        }
        if (!seen.has(n)) {
          seen.add(n);
          qq.push(n);
        }
      }
    if (!ok) return { solution, reach: q.length, trap: true };
  }
  return { solution, reach: q.length, trap: false };
}

function randomMaze(): Maze {
  const wall = new Uint8Array(N * N);
  const k = 7 + ri(9);
  for (let i = 0; i < k; i++) wall[ri(N * N)] = 1;
  let start = ri(N * N);
  while (wall[start]) start = ri(N * N);
  return { wall, start, exitDir: ri(4), exitLine: ri(N) };
}

function render(m: Maze): string[] {
  const rows: string[] = [];
  for (let z = 0; z < N; z++) {
    let s = '';
    for (let x = 0; x < N; x++) s += m.start === z * N + x ? 'o' : m.wall[z * N + x] ? '#' : '.';
    rows.push(s);
  }
  return rows;
}

const t0 = Date.now();
let bestScore = -Infinity;
while (Date.now() - t0 < SECONDS * 1000) {
  const m = randomMaze();
  const r = analyze(m);
  if (!r || r.trap || r.solution < MIN || r.solution > MAX) continue;
  const pillars = m.wall.reduce((a, b) => a + b, 0);
  const score = r.solution * 10 + r.reach * 0.4 - pillars * 0.8;
  if (score > bestScore) {
    bestScore = score;
    console.log(`tilts=${r.solution} reach=${r.reach} pillars=${pillars} exit=${['+x', '-x', '+z', '-z'][m.exitDir]}@${m.exitLine}`);
    console.log(JSON.stringify(render(m)));
  }
}
