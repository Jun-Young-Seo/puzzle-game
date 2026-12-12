import { cellKey } from './shape';
import type { Axis, PuzzleDef } from './types';

/**
 * 퍼즐 상태와 규칙 (물리엔진 없음).
 *
 * 상태 = 부품마다 "정수 오프셋" + "빠졌는지 여부". 이것뿐이다.
 * 핵심 질의는 하나: "이 부품은 이 축 방향으로 몇 칸까지 갈 수 있나?" (freeRange)
 * 화면의 매끄러운 움직임은 렌더 계층이 이 범위 안에서 보간해서 만든다.
 */

export interface Range {
  /** 음의 방향으로 갈 수 있는 칸 수 (Infinity = 막는 게 없음 → 빼낼 수 있음) */
  neg: number;
  pos: number;
}

export interface Snapshot {
  offsets: number[];
  removed: boolean[];
}

export interface GravityMove {
  part: number;
  axis: Axis;
  delta: number;
  /** 중력으로 퍼즐 밖으로 빠져나감 (구슬이 출구로 굴러 나감) */
  removed?: true;
}

const ALL_AXES: Axis[] = [0, 1, 2];

export class PuzzleSim {
  readonly def: PuzzleDef;
  readonly n: number;
  /** 부품별 로컬 셀 (x,y,z 평탄화) */
  readonly local: Int32Array[];
  readonly axes: Axis[][];
  readonly fixed: boolean[];
  readonly gravity: boolean[];
  readonly removable: boolean[];
  readonly gravityParts: number[];
  readonly hasFixed: boolean;

  offsets: Int32Array;
  removed: boolean[];
  /** 세계 셀 키 → 부품 번호 (점유 지도) */
  private occ = new Map<number, number>();

  constructor(def: PuzzleDef) {
    this.def = def;
    this.n = def.parts.length;
    this.local = def.parts.map((p) => Int32Array.from(p.cells.flat()));
    this.fixed = def.parts.map((p) => !!p.fixed);
    this.gravity = def.parts.map((p) => !!p.gravity);
    this.axes = def.parts.map((p) => (p.fixed ? [] : p.axes ?? ALL_AXES));
    this.removable = def.parts.map((p) => p.removable ?? (!p.fixed && !p.gravity));
    this.gravityParts = def.parts.flatMap((p, i) => (p.gravity ? [i] : []));
    this.hasFixed = this.fixed.some(Boolean);
    this.offsets = new Int32Array(this.n * 3);
    this.removed = new Array(this.n).fill(false);
    this.rebuild();
  }

  index(id: string): number {
    const i = this.def.parts.findIndex((p) => p.id === id);
    if (i < 0) throw new Error(`unknown part ${id}`);
    return i;
  }

  /** 손가락으로 움직일 수 있는 부품인가 */
  isDraggable(p: number): boolean {
    return !this.fixed[p] && !this.gravity[p] && !this.removed[p];
  }

  private rebuild(): void {
    this.occ.clear();
    for (let p = 0; p < this.n; p++) if (!this.removed[p]) this.place(p, true);
  }

  private place(p: number, on: boolean): void {
    const c = this.local[p];
    const ox = this.offsets[p * 3], oy = this.offsets[p * 3 + 1], oz = this.offsets[p * 3 + 2];
    for (let i = 0; i < c.length; i += 3) {
      const k = cellKey(c[i] + ox, c[i + 1] + oy, c[i + 2] + oz);
      if (on) this.occ.set(k, p);
      else if (this.occ.get(k) === p) this.occ.delete(k);
    }
  }

  snapshot(): Snapshot {
    return { offsets: Array.from(this.offsets), removed: [...this.removed] };
  }

  /**
   * 바뀐 부품만 다시 놓는다. 풀이기(BFS)는 상태를 수십만 번 되돌리는데,
   * 대부분 한 부품만 다르므로 점유 지도를 통째로 다시 만드는 것보다 훨씬 빠르다.
   */
  restore(s: Snapshot): void {
    for (let p = 0; p < this.n; p++) {
      const i = p * 3;
      if (
        this.removed[p] === s.removed[p] &&
        this.offsets[i] === s.offsets[i] &&
        this.offsets[i + 1] === s.offsets[i + 1] &&
        this.offsets[i + 2] === s.offsets[i + 2]
      )
        continue;
      if (!this.removed[p]) this.place(p, false);
      this.offsets[i] = s.offsets[i];
      this.offsets[i + 1] = s.offsets[i + 1];
      this.offsets[i + 2] = s.offsets[i + 2];
      this.removed[p] = s.removed[p];
      if (!this.removed[p]) this.place(p, true);
    }
  }

  /** 중복 상태 판별용 키. 고정 부품이 없으면 첫 부품 기준 상대 좌표로 정규화(전체 평행이동은 같은 상태). */
  stateKey(): string {
    let rx = 0, ry = 0, rz = 0;
    if (!this.hasFixed) {
      const r = this.removed.indexOf(false);
      if (r >= 0) {
        rx = this.offsets[r * 3];
        ry = this.offsets[r * 3 + 1];
        rz = this.offsets[r * 3 + 2];
      }
    }
    const parts: string[] = [];
    for (let p = 0; p < this.n; p++) {
      if (this.fixed[p]) continue;
      if (this.removed[p]) parts.push('x');
      else parts.push(`${this.offsets[p * 3] - rx},${this.offsets[p * 3 + 1] - ry},${this.offsets[p * 3 + 2] - rz}`);
    }
    return parts.join('|');
  }

  /** 부품 p의 세계 좌표 경계 */
  partBounds(p: number): { min: number[]; max: number[] } {
    const c = this.local[p];
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < c.length; i += 3)
      for (let a = 0; a < 3; a++) {
        const v = c[i + a] + this.offsets[p * 3 + a];
        if (v < min[a]) min[a] = v;
        if (v > max[a]) max[a] = v;
      }
    return { min, max };
  }

  /** p를 제외한, 남아있는 모든 부품의 경계 */
  private othersBounds(p: number): { min: number[]; max: number[] } | null {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let any = false;
    for (let q = 0; q < this.n; q++) {
      if (q === p || this.removed[q]) continue;
      any = true;
      const b = this.partBounds(q);
      for (let a = 0; a < 3; a++) {
        if (b.min[a] < min[a]) min[a] = b.min[a];
        if (b.max[a] > max[a]) max[a] = b.max[a];
      }
    }
    return any ? { min, max } : null;
  }

  /**
   * 핵심 질의: 부품 p가 axis 축으로 양/음 방향 각각 몇 칸 갈 수 있나.
   * 부품의 모든 셀에서 그 방향으로 "광선"을 쏴서, 다른 부품에 처음 부딪히는 거리의 최솟값.
   * 광선이 다른 부품들의 경계 밖으로 나가버리면 그 셀은 영원히 안 부딪힌다(Infinity).
   */
  freeRange(p: number, axis: Axis): Range {
    const b = this.othersBounds(p);
    if (!b) return { neg: Infinity, pos: Infinity };
    return { pos: this.freeDir(p, axis, 1, b), neg: this.freeDir(p, axis, -1, b) };
  }

  private freeDir(p: number, a: Axis, s: 1 | -1, b: { min: number[]; max: number[] }): number {
    let best = Infinity;
    const c = this.local[p];
    const w = [0, 0, 0];
    for (let i = 0; i < c.length; i += 3) {
      w[0] = c[i] + this.offsets[p * 3];
      w[1] = c[i + 1] + this.offsets[p * 3 + 1];
      w[2] = c[i + 2] + this.offsets[p * 3 + 2];
      const start = w[a];
      for (let k = 1; ; k++) {
        if (k - 1 >= best) break; // 더 줄일 수 없음
        const coord = start + s * k;
        if (s > 0 ? coord > b.max[a] : coord < b.min[a]) break; // 이 셀은 영원히 자유
        w[a] = coord;
        const q = this.occ.get(cellKey(w[0], w[1], w[2]));
        if (q !== undefined && q !== p) {
          best = k - 1;
          break;
        }
      }
      if (best === 0) return 0;
    }
    return best;
  }

  /** 부품 p를 axis 방향(s)으로 밀 때 처음 부딪히는 부품들. 막힘 표시에 쓴다. */
  blockers(p: number, a: Axis, s: 1 | -1): number[] {
    const r = this.freeRange(p, a);
    const d = s > 0 ? r.pos : r.neg;
    if (!Number.isFinite(d)) return [];
    const out = new Set<number>();
    const c = this.local[p];
    const w = [0, 0, 0];
    for (let i = 0; i < c.length; i += 3) {
      w[0] = c[i] + this.offsets[p * 3];
      w[1] = c[i + 1] + this.offsets[p * 3 + 1];
      w[2] = c[i + 2] + this.offsets[p * 3 + 2];
      w[a] += s * (d + 1);
      const q = this.occ.get(cellKey(w[0], w[1], w[2]));
      if (q !== undefined && q !== p) out.add(q);
    }
    return [...out];
  }

  /** 이 방향으로 몇 칸 가야 다른 부품들의 경계를 완전히 벗어나는지 */
  escapeDistance(p: number, a: Axis, s: 1 | -1): number {
    const o = this.othersBounds(p);
    if (!o) return 0;
    const m = this.partBounds(p);
    return Math.max(0, s > 0 ? o.max[a] - m.min[a] + 1 : m.max[a] - o.min[a] + 1);
  }

  /** 유효성은 호출자가 freeRange로 확인했다고 가정 */
  move(p: number, a: Axis, delta: number): void {
    if (delta === 0) return;
    this.place(p, false);
    this.offsets[p * 3 + a] += delta;
    this.place(p, true);
  }

  remove(p: number): void {
    this.place(p, false);
    this.removed[p] = true;
  }

  /**
   * 중력: 퍼즐 기준 중력 방향 g(단위벡터)에서, 중력 부품은 자기가 움직일 수 있는 축 중
   * 중력 성분이 threshold 이상인 축(큰 것부터)으로 막힐 때까지 미끄러진다.
   * 한 부품이 움직이면 다른 부품이 풀릴 수 있으니 안정될 때까지 반복.
   * 빼낼 수 있는(removable) 중력 부품은 앞이 뻥 뚫려 있으면 퍼즐 밖으로 빠져나간다.
   */
  applyGravity(g: readonly number[], threshold = 0.55): GravityMove[] {
    const moves: GravityMove[] = [];
    for (let guard = 0; guard < 12; guard++) {
      let changed = false;
      for (const p of this.gravityParts) {
        if (this.removed[p]) continue;
        const cand = this.axes[p].filter((a) => Math.abs(g[a]) >= threshold);
        cand.sort((a, b) => Math.abs(g[b]) - Math.abs(g[a]));
        for (const a of cand) {
          const s: 1 | -1 = g[a] > 0 ? 1 : -1;
          const r = this.freeRange(p, a);
          let d = s > 0 ? r.pos : r.neg;
          if (d === Infinity) {
            if (this.removable[p]) {
              const esc = this.escapeDistance(p, a, s);
              this.remove(p);
              moves.push({ part: p, axis: a, delta: s * esc, removed: true });
              changed = true;
              break;
            }
            d = 0; // 안전장치: 빼낼 수 없는 중력 부품은 밖으로 나가지 않음
          }
          if (d > 0) {
            this.move(p, a, s * d);
            moves.push({ part: p, axis: a, delta: s * d });
            changed = true;
            break;
          }
        }
      }
      if (!changed) break;
    }
    return moves;
  }

  isSolved(): boolean {
    const g = this.def.goal;
    if (g.type === 'removed') return this.removed[this.index(g.part)];
    let left = 0;
    for (let p = 0; p < this.n; p++) if (!this.fixed[p] && !this.gravity[p] && !this.removed[p]) left++;
    return left <= 1;
  }
}
