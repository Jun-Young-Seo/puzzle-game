import * as THREE from 'three';
import { cellKey } from '../core/shape';
import type { Vec3 } from '../core/types';

/**
 * 복셀 셀 집합 → 모서리가 둥근 메시.
 *
 * 1) 면: 이웃이 비어 있는 셀 면만 만든다(내부 면 제거). 볼록한 모서리 쪽은 반지름 r만큼 안으로 줄인다.
 * 2) 모서리 띠: 두 면이 만나는 볼록 모서리에 1/4 원기둥 띠를 붙인다.
 * 3) 꼭짓점: 세 면이 만나는 볼록 꼭짓점에 1/8 구 조각을 붙인다.
 * 4) 마개: 띠가 벽에 막혀 끝나는 곳의 작은 틈을 평면 조각으로 메운다.
 * 오목한 모서리는 날카롭게 둔다. 대신 셀 단위 앰비언트 오클루전(AO)을 정점 색으로 구워 넣어 깊이감을 준다.
 *
 * 원호 위의 점은 normalize(lerp(n, t)) 로 만든다. 꼭짓점 구 조각도 같은 규칙이라 띠와 정확히 이어진다.
 */

type V = [number, number, number];

const DIRS: V[] = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function buildVoxelGeometry(cells: readonly Vec3[], r = 0.12, seg = 3): THREE.BufferGeometry {
  const set = new Set<number>();
  for (const c of cells) set.add(cellKey(c[0], c[1], c[2]));
  const filled = (x: number, y: number, z: number) => set.has(cellKey(x, y, z));
  const filledV = (v: V) => filled(v[0], v[1], v[2]);

  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];

  /** 삼각형 하나. 정점 법선 방향을 보고 감김 방향(앞면)을 자동으로 맞춘다. */
  const tri = (a: V, b: V, c: V, na: V, nb: V, nc: V, ca = 1, cb = 1, cc = 1) => {
    const n: V = [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]];
    if (dot(cross(sub(b, a), sub(c, a)), n) < 0) {
      [b, c] = [c, b];
      [nb, nc] = [nc, nb];
      [cb, cc] = [cc, cb];
    }
    pos.push(...a, ...b, ...c);
    nor.push(...na, ...nb, ...nc);
    col.push(ca, ca, ca, cb, cb, cb, cc, cc, cc);
  };

  for (const c of cells) {
    const [x, y, z] = c;
    const cv: V = [x, y, z];

    // ---------- 1) 면 ----------
    for (let d = 0; d < 6; d++) {
      const n = DIRS[d];
      if (filled(x + n[0], y + n[1], z + n[2])) continue;
      const A = d >> 1;
      const sn = n[A];
      const U = (A + 1) % 3, Vx = (A + 2) % 3;
      const step = (axis: number, s: number): V => {
        const v: V = [x, y, z];
        v[axis] += s;
        return v;
      };
      const inset = (axis: number, s: number) => (filledV(step(axis, s)) ? 0 : r);
      const uLo = cv[U] + inset(U, -1), uHi = cv[U] + 1 - inset(U, 1);
      const vLo = cv[Vx] + inset(Vx, -1), vHi = cv[Vx] + 1 - inset(Vx, 1);
      const plane = cv[A] + (sn > 0 ? 1 : 0);
      const P = (u: number, v: number): V => {
        const p: V = [0, 0, 0];
        p[A] = plane;
        p[U] = u;
        p[Vx] = v;
        return p;
      };
      // AO: 면 바로 앞 층의 이웃 셀들이 얼마나 막고 있나 (마인크래프트식 정점 AO)
      const front: V = [x + n[0], y + n[1], z + n[2]];
      const at = (du: number, dv: number) => {
        const p: V = [...front];
        p[U] += du;
        p[Vx] += dv;
        return filledV(p) ? 1 : 0;
      };
      const ao = (su: number, sv: number) => {
        const s1 = at(su, 0), s2 = at(0, sv), cr = at(su, sv);
        const occ = s1 && s2 ? 3 : s1 + s2 + cr;
        return 1 - occ * 0.16;
      };
      const a00 = ao(-1, -1), a10 = ao(1, -1), a11 = ao(1, 1), a01 = ao(-1, 1);
      const p00 = P(uLo, vLo), p10 = P(uHi, vLo), p11 = P(uHi, vHi), p01 = P(uLo, vHi);
      // AO 보간이 대각선 방향에 따라 얼룩지지 않도록 대각선을 고른다
      if (a00 + a11 >= a10 + a01) {
        tri(p00, p10, p11, n, n, n, a00, a10, a11);
        tri(p00, p11, p01, n, n, n, a00, a11, a01);
      } else {
        tri(p00, p10, p01, n, n, n, a00, a10, a01);
        tri(p10, p11, p01, n, n, n, a10, a11, a01);
      }
    }

    // ---------- 2) 모서리 띠 + 4) 마개 ----------
    for (let dn = 0; dn < 6; dn++) {
      for (let dt = dn + 1; dt < 6; dt++) {
        const An = dn >> 1, At = dt >> 1;
        if (An === At) continue;
        const n = DIRS[dn], t = DIRS[dt];
        if (filled(x + n[0], y + n[1], z + n[2]) || filled(x + t[0], y + t[1], z + t[2])) continue;
        const E = 3 - An - At;
        const sn = n[An], st = t[At];
        const pn = cv[An] + (sn > 0 ? 1 : 0);
        const pt = cv[At] + (st > 0 ? 1 : 0);

        const endInfo = (s: number) => {
          const nb: V = [x, y, z];
          nb[E] += s;
          if (!filledV(nb)) return { inset: r, cap: false };
          const nbn: V = [nb[0] + n[0], nb[1] + n[1], nb[2] + n[2]];
          const nbt: V = [nb[0] + t[0], nb[1] + t[1], nb[2] + t[2]];
          if (!filledV(nbn) && !filledV(nbt)) return { inset: 0, cap: false }; // 옆 셀로 띠가 이어짐
          return { inset: 0, cap: true }; // 벽에 막혀 끝남
        };
        const lo = endInfo(-1), hi = endInfo(1);
        const e0 = cv[E] + lo.inset, e1 = cv[E] + 1 - hi.inset;

        const arc: V[] = [];
        for (let k = 0; k <= seg; k++) {
          const w = k / seg;
          const dir: V = [0, 0, 0];
          dir[An] = sn * (1 - w);
          dir[At] = st * w;
          arc.push(norm(dir));
        }
        const pt3 = (k: number, e: number): V => {
          const p: V = [0, 0, 0];
          p[An] = pn - sn * r + r * arc[k][An];
          p[At] = pt - st * r + r * arc[k][At];
          p[E] = e;
          return p;
        };
        for (let k = 0; k < seg; k++) {
          const a = pt3(k, e0), b = pt3(k + 1, e0), cc = pt3(k + 1, e1), d = pt3(k, e1);
          tri(a, b, cc, arc[k], arc[k + 1], arc[k + 1]);
          tri(a, cc, d, arc[k], arc[k + 1], arc[k]);
        }
        for (const [info, e, s] of [[lo, e0, -1], [hi, e1, 1]] as const) {
          if (!info.cap) continue;
          const corner: V = [0, 0, 0];
          corner[An] = pn;
          corner[At] = pt;
          corner[E] = e;
          const cn: V = [0, 0, 0];
          cn[E] = -s;
          for (let k = 0; k < seg; k++) tri(corner, pt3(k, e), pt3(k + 1, e), cn, cn, cn, 0.8, 0.8, 0.8);
        }
      }
    }

    // ---------- 3) 꼭짓점 ----------
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          if (filled(x + sx, y, z) || filled(x, y + sy, z) || filled(x, y, z + sz)) continue;
          const q: V = [x + (sx > 0 ? 1 : 0) - sx * r, y + (sy > 0 ? 1 : 0) - sy * r, z + (sz > 0 ? 1 : 0) - sz * r];
          const dirAt = (i: number, j: number): V => norm([sx * i, sy * j, sz * (seg - i - j)]);
          const vtx = (d: V): V => [q[0] + r * d[0], q[1] + r * d[1], q[2] + r * d[2]];
          for (let i = 0; i < seg; i++)
            for (let j = 0; j < seg - i; j++) {
              const d0 = dirAt(i, j), d1 = dirAt(i + 1, j), d2 = dirAt(i, j + 1);
              tri(vtx(d0), vtx(d1), vtx(d2), d0, d1, d2);
              if (i + j + 1 < seg) {
                const d3 = dirAt(i + 1, j + 1);
                tri(vtx(d1), vtx(d3), vtx(d2), d1, d3, d2);
              }
            }
        }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
