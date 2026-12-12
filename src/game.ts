import * as THREE from 'three';
import type { Sfx } from './audio/sfx';
import { PuzzleSim, type Range, type Snapshot } from './core/sim';
import { solve } from './core/solver';
import type { Axis, PuzzleDef } from './core/types';
import { Gestures } from './input/gestures';
import { MoveArrows, type ArrowSpec } from './render/arrows';
import { PuzzleView } from './render/puzzleView';
import type { Stage } from './render/stage';

/**
 * 게임 한 판: 로직(PuzzleSim) ↔ 화면(PuzzleView) ↔ 입력(Gestures)을 잇는 접착제.
 *
 * 규칙: 로직은 항상 "확정된 정수 상태"만 갖는다. 드래그 중의 어중간한 위치는 화면에만 존재하고,
 * 손을 뗄 때 가장 가까운 칸으로 확정(commit)한다.
 */

export interface GameEvents {
  coach(text: string): void;
  moves(count: number, canUndo: boolean): void;
  solved(stats: { moves: number; seconds: number }): void;
}

interface DragState {
  part: number;
  startX: number;
  startY: number;
  hit: THREE.Vector3;
  axis?: Axis;
  dir?: THREE.Vector3;
  range?: Range;
  plane?: THREE.Plane;
  t0: number;
  /** 손가락이 가리키는 실제 이동량(셀) */
  t: number;
  /** 화면 투영 대체 경로: 1셀당 화면 벡터(px) */
  screenAxis?: THREE.Vector2;
  vel: number;
  lastT: number;
  lastTime: number;
  bumped: number;
  /** 화살표 기준점 (잡은 순간의 월드 좌표) */
  arrows: ArrowSpec[];
  holdTimer: number;
}

const ease = {
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  outBack: (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
  inQuad: (t: number) => t * t,
  inOutSine: (t: number) => 0.5 - Math.cos(Math.PI * t) / 2,
};

const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
/** 쟁반 기울이기: 최대 각도와 중력이 구슬을 움직이기 시작하는 성분 (sin 25° ≈ 0.42) */
const TILT_MAX = 0.62;
const TILT_THRESHOLD = 0.42;

export class Game {
  readonly sim: PuzzleSim;
  readonly view: PuzzleView;
  private gestures: Gestures;
  private raycaster = new THREE.Raycaster();
  private initial: Snapshot;
  private initialQuat = new THREE.Quaternion();
  private undoStack: Snapshot[] = [];
  private anims = new Map<number, (dt: number) => boolean>();
  private drag?: DragState;
  private lastHit = new THREE.Vector3();
  private spin = { x: 0, y: 0 };
  private spinning = false;
  private autoSpin = false;
  private moveCount = 0;
  private startTime = performance.now();
  private solved = false;
  private told = { blocked: false, gravity: false, start: false };
  private disposed = false;
  private baseZoom: number;
  private arrows: MoveArrows;
  private readonly tiltMode: boolean;
  /** 쟁반 기울기 (x축=앞뒤, z축=좌우), 라디안 */
  private tilt = { x: 0, z: 0, held: false };

  constructor(
    readonly def: PuzzleDef,
    private stage: Stage,
    private sfx: Sfx,
    private events: GameEvents,
    opts: { showcase?: boolean } = {},
  ) {
    this.sim = new PuzzleSim(def);
    this.tiltMode = def.control === 'tilt';
    stage.setElevation(def.elevation ?? 0.36);
    // 납작한 퍼즐은 확대해서 시작. 단 가로 화면에선 높이가 모자라니 확대하지 않는다
    if (!opts.showcase) stage.setZoom(stage.camera.aspect > 1.2 ? Math.max(1, def.zoom ?? 1) : (def.zoom ?? 1));
    this.baseZoom = stage.zoom;
    this.arrows = new MoveArrows(stage.scene);
    this.initial = this.sim.snapshot();
    stage.jolt.position.set(0, 0, 0);
    this.view = new PuzzleView(def, stage.jolt);
    const [yaw, pitch] = def.view ?? [-0.5, 0.25];
    this.initialQuat.setFromAxisAngle(RIGHT, pitch).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
    stage.root.quaternion.copy(this.initialQuat);
    stage.root.updateMatrixWorld(true);

    this.gestures = new Gestures(stage.renderer.domElement, {
      hitTest: (x, y) => this.hitTest(x, y),
      dragStart: (p, x, y) => this.dragStart(p, x, y),
      dragMove: (x, y) => this.dragMove(x, y),
      dragEnd: () => this.dragEnd(),
      rotate: (dx, dy) => this.rotate(dx, dy),
      pinch: (s, tw) => this.pinch(s, tw),
      release: (vx, vy) => this.release(vx, vy),
      doubleTap: () => this.resetView(),
      touchStart: () => {
        this.spinning = false;
        this.autoSpin = false;
        this.sfx.unlock();
      },
    });
    this.gestures.enabled = !opts.showcase;
    if (opts.showcase) this.startAutoSpin();
    stage.invalidate();
  }

  start(): void {
    this.startTime = performance.now();
    if (this.def.coach?.start && !this.told.start) {
      this.told.start = true;
      this.events.coach(this.def.coach.start);
    }
    this.emitMoves();
  }

  dispose(): void {
    this.disposed = true;
    this.arrows.dispose();
    this.gestures.cancel();
    this.gestures.enabled = false;
    this.sfx.slideStop();
    this.anims.clear();
    this.view.dispose();
  }

  // ───────────────────────── 화면 좌표 ↔ 3D ─────────────────────────

  private ndc(x: number, y: number): THREE.Vector2 {
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  private toScreen(p: THREE.Vector3): THREE.Vector2 {
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    const v = p.clone().project(this.stage.camera);
    return new THREE.Vector2(r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height);
  }

  /** 레이캐스팅: 카메라에서 손가락 방향으로 광선을 쏴서 처음 맞는 메시 */
  private pick(x: number, y: number): { part: number; point: THREE.Vector3 } | null {
    this.stage.scene.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc(x, y), this.stage.camera);
    const hits = this.raycaster.intersectObjects(this.view.meshes.filter((m) => m.visible), false);
    if (!hits.length) return null;
    return { part: hits[0].object.userData.part as number, point: hits[0].point };
  }

  private hitTest(x: number, y: number): number {
    if (this.solved) return -1;
    let h = this.pick(x, y);
    if (!h) {
      // 손가락은 넓다: 주변 몇 군데를 더 찔러본다
      for (let i = 0; i < 8 && !h; i++) {
        const a = (i / 8) * Math.PI * 2;
        const c = this.pick(x + Math.cos(a) * 16, y + Math.sin(a) * 16);
        if (c && this.sim.isDraggable(c.part)) h = c;
      }
    }
    if (!h || !this.sim.isDraggable(h.part)) return -1;
    this.lastHit.copy(h.point);
    return h.part;
  }

  // ───────────────────────── 퍼즐 돌리기 ─────────────────────────

  private rotate(dx: number, dy: number): void {
    const el = this.stage.renderer.domElement;
    if (this.tiltMode) {
      // 쟁반 기울이기: 오른쪽으로 끌면 오른쪽이 내려가고, 아래로 끌면 내 쪽이 내려간다
      const k = 2.2 / Math.min(el.clientWidth, el.clientHeight);
      this.tilt.held = true;
      this.tilt.z = THREE.MathUtils.clamp(this.tilt.z - dx * k, -TILT_MAX, TILT_MAX);
      this.tilt.x = THREE.MathUtils.clamp(this.tilt.x + dy * k, -TILT_MAX, TILT_MAX);
      this.applyTilt();
      return;
    }
    const k = 3.0 / Math.min(el.clientWidth, el.clientHeight);
    const root = this.stage.root;
    root.quaternion
      .premultiply(new THREE.Quaternion().setFromAxisAngle(UP, dx * k))
      .premultiply(new THREE.Quaternion().setFromAxisAngle(RIGHT, dy * k))
      .normalize();
    root.updateMatrixWorld(true);
    this.stage.invalidate();
    this.evalGravity();
  }

  private applyTilt(): void {
    const root = this.stage.root;
    root.quaternion
      .setFromAxisAngle(RIGHT, this.tilt.x)
      .multiply(new THREE.Quaternion().setFromAxisAngle(FORWARD, this.tilt.z))
      .multiply(this.initialQuat);
    root.updateMatrixWorld(true);
    this.stage.invalidate();
    this.evalGravity();
  }

  /** 손을 떼면 쟁반이 스르륵 수평으로 돌아온다 */
  private levelOut(): void {
    this.tilt.held = false;
    this.stage.addUpdater((dt) => {
      if (this.disposed || this.tilt.held) return false;
      const k = Math.exp(-dt * 9);
      this.tilt.x *= k;
      this.tilt.z *= k;
      if (Math.abs(this.tilt.x) + Math.abs(this.tilt.z) < 0.002) this.tilt.x = this.tilt.z = 0;
      this.applyTilt();
      return this.tilt.x !== 0 || this.tilt.z !== 0;
    });
  }

  private pinch(scale: number, twist: number): void {
    this.stage.setZoom(this.stage.zoom / scale);
    if (this.tiltMode) return;
    if (Math.abs(twist) > 0.0005) {
      const axis = this.stage.camera.position.clone().normalize();
      this.stage.root.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, -twist)).normalize();
      this.stage.root.updateMatrixWorld(true);
      this.evalGravity();
    }
  }

  /** 손을 떼도 잠시 굴러가는 관성 */
  private release(vx: number, vy: number): void {
    if (this.tiltMode) {
      this.levelOut();
      return;
    }
    if (Math.hypot(vx, vy) < 60) return;
    this.spin = { x: vx, y: vy };
    if (this.spinning) return;
    this.spinning = true;
    this.stage.addUpdater((dt) => {
      if (!this.spinning || this.disposed) return false;
      const decay = Math.exp(-dt * 4.5);
      this.spin.x *= decay;
      this.spin.y *= decay;
      this.rotate(this.spin.x * dt, this.spin.y * dt);
      if (Math.hypot(this.spin.x, this.spin.y) < 20) this.spinning = false;
      return this.spinning;
    });
  }

  private startAutoSpin(): void {
    this.autoSpin = true;
    this.stage.addUpdater((dt) => {
      if (!this.autoSpin || this.disposed) return false;
      const root = this.stage.root;
      root.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, dt * 0.25));
      root.updateMatrixWorld(true);
      return true;
    });
  }

  resetView(): void {
    const root = this.stage.root;
    const from = root.quaternion.clone();
    const zoomFrom = this.stage.zoom;
    let t = 0;
    this.spinning = false;
    this.tilt.x = this.tilt.z = 0;
    this.stage.addUpdater((dt) => {
      if (this.disposed) return false;
      t = Math.min(1, t + dt / 0.45);
      const k = ease.inOutSine(t);
      root.quaternion.slerpQuaternions(from, this.initialQuat, k);
      root.updateMatrixWorld(true);
      this.stage.setZoom(zoomFrom + (this.baseZoom - zoomFrom) * k);
      this.evalGravity();
      return t < 1;
    });
  }

  // ───────────────────────── 조각 끌기 ─────────────────────────

  private committed(p: number): THREE.Vector3 {
    const o = this.sim.offsets;
    return new THREE.Vector3(o[p * 3], o[p * 3 + 1], o[p * 3 + 2]);
  }

  private dragStart(part: number, x: number, y: number): void {
    this.spinning = false;
    this.anims.delete(part);
    const c = this.committed(part);
    this.view.setOffset(part, c.x, c.y, c.z);
    this.view.setGlow(part, 0.07, 0.05, 0.02);
    // 잡은 조각이 갈 수 있는 방향마다 화살표.
    // 막힌 방향은 흐리게 보여주되, 너무 많으면 오히려 헷갈리니 "그 조각 본래의 방향"만:
    //  - 움직이는 축을 정해둔 조각(블록, 빗장): 그 축의 양방향 전부
    //  - 어느 축이든 되는 조각(버 막대 등): 지금 갈 수 있는 방향 + 길쭉한 방향(나뭇결)
    const specs: ArrowSpec[] = [];
    const explicit = !!this.def.parts[part].axes;
    const grain = this.def.parts[part].grain;
    for (const axis of this.sim.axes[part]) {
      const r = this.sim.freeRange(part, axis);
      for (const dir of [1, -1] as const) {
        const free = (dir > 0 ? r.pos : r.neg) > 0;
        if (!free && !explicit && axis !== grain) continue;
        specs.push({ origin: this.lastHit.clone(), dir: this.view.axisWorld(axis).multiplyScalar(dir), free });
      }
    }
    const d: DragState = {
      part, startX: x, startY: y, hit: this.lastHit.clone(),
      t0: 0, t: 0, vel: 0, lastT: 0, lastTime: performance.now(), bumped: 0,
      arrows: specs, holdTimer: 0,
    };
    this.drag = d;
    this.arrows.set(specs);
    this.runArrows();
    // 움직이지 않고 꾹 누르고 있으면 투시: 다른 조각이 반투명해져 잡은 조각의 전체 모양이 보인다
    d.holdTimer = window.setTimeout(() => {
      if (this.drag !== d || d.axis !== undefined || this.disposed) return;
      this.view.setGhost(part);
      this.sfx.tick();
      this.stage.invalidate();
    }, 420);
  }

  /** 잡고 있는 동안 화살표를 매 프레임 카메라 쪽으로 돌리고 조각을 따라가게 */
  private runArrows(): void {
    const step = (dt: number): boolean => {
      if (this.disposed || !this.arrows.visible) return false;
      const d = this.drag;
      const shift = new THREE.Vector3();
      if (d) {
        const g = this.view.group;
        shift.copy(g.localToWorld(this.view.getOffset(d.part).clone())).sub(g.localToWorld(this.committed(d.part)));
      }
      this.arrows.update(this.stage.camera, this.stage.renderer.domElement.clientHeight, shift, dt);
      return true;
    };
    this.stage.addUpdater(step);
  }

  /** 처음 움직인 방향과 가장 잘 맞는 축을 고른다: 각 축을 화면에 투영해서 비교 */
  private chooseAxis(d: DragState, x: number, y: number): void {
    const move = new THREE.Vector2(x - d.startX, y - d.startY).normalize();
    const p0 = this.toScreen(d.hit);
    let best: { axis: Axis; score: number; s: THREE.Vector2; dir: THREE.Vector3 } | null = null;
    for (const axis of this.sim.axes[d.part]) {
      const dir = this.view.axisWorld(axis);
      const p1 = this.toScreen(d.hit.clone().addScaledVector(dir, this.view.cellWorld));
      const s = p1.sub(p0);
      const len = s.length();
      if (len < 1.5) continue;
      const score = Math.abs(s.clone().divideScalar(len).dot(move)) * (len > 8 ? 1 : 0.6);
      if (!best || score > best.score) best = { axis, score, s, dir };
    }
    if (!best) return;
    d.axis = best.axis;
    d.dir = best.dir;
    this.arrows.set(d.arrows.filter((a) => Math.abs(a.dir.dot(best.dir)) > 0.9));
    d.screenAxis = best.s;
    d.range = this.sim.freeRange(d.part, best.axis);
    // 축을 품으면서 카메라를 최대한 정면으로 보는 평면 → 손가락 광선과 교차시켜 이동량을 구한다
    const view = this.stage.camera.position.clone().sub(d.hit).normalize();
    const n = view.sub(best.dir.clone().multiplyScalar(view.dot(best.dir)));
    if (n.length() > 0.08) {
      d.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n.normalize(), d.hit);
      d.t0 = this.planeT(d, d.startX, d.startY) ?? 0;
    }
    this.sfx.slideStart();
  }

  private planeT(d: DragState, x: number, y: number): number | null {
    if (!d.plane || !d.dir) return null;
    this.raycaster.setFromCamera(this.ndc(x, y), this.stage.camera);
    const p = this.raycaster.ray.intersectPlane(d.plane, new THREE.Vector3());
    if (!p) return null;
    return p.sub(d.hit).dot(d.dir) / this.view.cellWorld;
  }

  private dragMove(x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    if (d.axis === undefined) {
      if (Math.hypot(x - d.startX, y - d.startY) < 7) return;
      this.chooseAxis(d, x, y);
      if (d.axis === undefined) return;
    }
    const pt = this.planeT(d, x, y);
    let t: number;
    if (pt !== null) t = pt - d.t0;
    else {
      const s = d.screenAxis!;
      t = new THREE.Vector2(x - d.startX, y - d.startY).dot(s) / s.lengthSq();
    }
    // 너무 멀리 튀는 값 방지 (평면이 거의 옆으로 누운 경우)
    t = THREE.MathUtils.clamp(t, -40, 40);
    d.t = t;

    const now = performance.now();
    const dt = Math.max(0.001, (now - d.lastTime) / 1000);
    d.vel = d.vel * 0.5 + ((t - d.lastT) / dt) * 0.5;
    d.lastT = t;
    d.lastTime = now;
    this.sfx.slideSpeed(d.vel);

    const lo = -d.range!.neg, hi = d.range!.pos;
    const rubber = (over: number) => 0.2 * (1 - Math.exp(-over * 1.6));
    let shown = t;
    if (t > hi) {
      shown = hi + rubber(t - hi);
      if (d.bumped !== 1) this.bump(d, 1);
    } else if (t < lo) {
      shown = lo - rubber(lo - t);
      if (d.bumped !== -1) this.bump(d, -1);
    } else if (t < hi - 0.1 && t > lo + 0.1) d.bumped = 0;

    const c = this.committed(d.part).addScaledVector(axisVec(d.axis!), shown);
    this.view.setOffset(d.part, c.x, c.y, c.z);
    this.stage.invalidate();
  }

  private bump(d: DragState, side: 1 | -1): void {
    d.bumped = side;
    this.sfx.knock(Math.min(1, Math.abs(d.vel) / 12));
    this.sfx.buzz(10);
    // 무엇이 막고 있는지 보여준다: 막는 조각을 빨갛게, 막힌 쪽 화살표도 빨갛게.
    // 고정된 틀에 닿은 건 당연한 끝이라 굳이 빛내지 않는다 (상자 전체가 번쩍이면 오히려 혼란)
    const blockers = this.sim.blockers(d.part, d.axis!, side).filter((q) => !this.sim.fixed[q]);
    for (const q of blockers) this.flashPart(q);
    if (this.view.ghosted !== null) this.view.setGhost(d.part, blockers);
    this.arrows.flash(d.dir!.clone().multiplyScalar(side));
    if (!this.told.blocked && blockers.length) {
      this.told.blocked = true;
      this.events.coach(this.def.coach?.blocked ?? '빨갛게 빛난 조각이 길을 막고 있어요.');
    }
  }

  /** 조각을 빨갛게 한 번 번쩍 */
  private flashPart(q: number): void {
    let t = 0;
    const step = (dt: number): boolean => {
      if (this.disposed) return false;
      t = Math.min(1, t + dt / 0.6);
      const g = Math.sin(t * Math.PI) * 0.6;
      this.view.setGlow(q, g * 0.85, g * 0.16, g * 0.06);
      return t < 1;
    };
    this.stage.addUpdater(step);
  }

  private endTouchLook(d: DragState): void {
    clearTimeout(d.holdTimer);
    this.arrows.hide();
    this.view.setGhost(null);
    this.view.setGlow(d.part, 0, 0, 0);
    this.stage.invalidate();
  }

  private dragEnd(): void {
    const d = this.drag;
    this.drag = undefined;
    if (!d) return;
    this.endTouchLook(d);
    this.sfx.slideStop();
    if (d.axis === undefined || !d.range) {
      this.settle(d.part);
      return;
    }
    const axis = d.axis;
    const lo = -d.range.neg, hi = d.range.pos;
    const sign: 1 | -1 = d.t >= 0 ? 1 : -1;
    const open = sign > 0 ? hi === Infinity : lo === -Infinity;

    if (open && this.sim.removable[d.part]) {
      const esc = this.sim.escapeDistance(d.part, axis, sign);
      const flick = Math.abs(d.vel) > 9 && Math.sign(d.vel) === sign && Math.abs(d.t) > 0.4;
      if (Math.abs(d.t) >= Math.max(0.8, esc * 0.45) || flick) {
        this.removePart(d.part, axis, sign, d.t, esc);
        return;
      }
    }
    const k = Math.round(THREE.MathUtils.clamp(d.t, lo, hi));
    if (k !== 0) {
      this.pushUndo();
      this.sim.move(d.part, axis, k);
      this.moveCount++;
      this.sfx.tick();
    }
    this.settle(d.part, 0.2);
    this.afterCommit();
  }

  private removePart(p: number, axis: Axis, sign: 1 | -1, t: number, esc: number): void {
    this.pushUndo();
    const base = this.committed(p);
    this.sim.remove(p);
    this.moveCount++;
    this.sfx.whoosh();
    const travel = Math.max(Math.abs(t) + 3, esc + 2.5) * sign;
    const to = base.clone().addScaledVector(axisVec(axis), travel);
    this.animate(p, to, 0.55, ease.outCubic, { fadeTo: 0 });
    const msg = this.def.coach?.removed?.[this.def.parts[p].id];
    if (msg) this.events.coach(msg);
    this.afterCommit();
  }

  /** 확정된 칸으로 미끄러져 돌아가기 */
  private settle(p: number, dur = 0.16): void {
    this.animate(p, this.committed(p), dur, ease.outBack);
  }

  private afterCommit(): void {
    this.evalGravity();
    this.emitMoves();
    this.checkSolved();
  }

  private checkSolved(): void {
    if (!this.solved && this.sim.isSolved()) {
      this.solved = true;
      const seconds = Math.round((performance.now() - this.startTime) / 1000);
      setTimeout(() => {
        if (this.disposed) return;
        this.sfx.chime();
        this.events.solved({ moves: this.moveCount, seconds });
        this.startAutoSpin();
      }, 700);
    }
  }

  // ───────────────────────── 중력 ─────────────────────────

  /** 화면 아래(월드 -y)를 퍼즐 기준 좌표로 바꿔서 중력 부품을 미끄러뜨린다 */
  private evalGravity(): void {
    if (!this.sim.gravityParts.length || this.drag || this.solved) return;
    const inv = this.stage.root.quaternion.clone().invert();
    const g = new THREE.Vector3(0, -1, 0).applyQuaternion(inv);
    const before = this.sim.snapshot();
    const moves = this.sim.applyGravity([g.x, g.y, g.z], this.tiltMode ? TILT_THRESHOLD : 0.55);
    if (!moves.length) return;
    // 기울이기도 한 수: 되돌릴 수 있게 기록
    this.undoStack.push(before);
    this.moveCount++;
    for (const m of moves) {
      const dur = 0.08 + 0.055 * Math.sqrt(Math.abs(m.delta));
      if (m.removed) {
        const to = this.committed(m.part).addScaledVector(axisVec(m.axis), m.delta + Math.sign(m.delta) * 2.5);
        this.sfx.whoosh();
        this.animate(m.part, to, 0.5, ease.inQuad, { fadeTo: 0 });
        const msg = this.def.coach?.removed?.[this.def.parts[m.part].id];
        if (msg) this.events.coach(msg);
        continue;
      }
      this.animate(m.part, this.committed(m.part), dur, ease.inQuad, {
        onDone: () => {
          this.sfx.clink();
          this.sfx.buzz(14);
          this.joltPuzzle(g);
          if (!this.told.gravity && this.def.coach?.gravity) {
            this.told.gravity = true;
            this.events.coach(this.def.coach.gravity);
          }
        },
      });
    }
    this.emitMoves();
    this.checkSolved();
  }

  /** 핀이 떨어질 때 상자 전체가 아주 살짝 덜컹 (소리를 못 듣는 사람을 위한 시각 단서) */
  private joltPuzzle(gLocal: THREE.Vector3): void {
    const j = this.stage.jolt;
    const dir = gLocal.clone().applyQuaternion(this.stage.root.quaternion).multiplyScalar(0.018);
    let t = 0;
    this.stage.addUpdater((dt) => {
      t = Math.min(1, t + dt / 0.22);
      const k = Math.sin(t * Math.PI) * (1 - t);
      j.position.copy(dir).multiplyScalar(k * 2);
      return t < 1;
    });
  }

  // ───────────────────────── 애니메이션 ─────────────────────────

  private animate(
    p: number,
    to: THREE.Vector3,
    dur: number,
    fn: (t: number) => number,
    opts: { fadeTo?: number; onDone?: () => void } = {},
  ): void {
    const from = this.view.getOffset(p).clone();
    const o0 = this.view.getOpacity(p);
    let t = 0;
    const step = (dt: number): boolean => {
      if (this.anims.get(p) !== step || this.disposed) return false;
      t = Math.min(1, t + dt / dur);
      const k = fn(t);
      const v = from.clone().lerp(to, k);
      this.view.setOffset(p, v.x, v.y, v.z);
      if (opts.fadeTo !== undefined) this.view.setOpacity(p, o0 + (opts.fadeTo - o0) * Math.min(1, t * 1.4));
      if (t >= 1) {
        this.anims.delete(p);
        opts.onDone?.();
        return false;
      }
      return true;
    };
    this.anims.set(p, step);
    this.stage.addUpdater(step);
  }

  // ───────────────────────── 되돌리기 / 처음부터 / 힌트 ─────────────────────────

  private pushUndo(): void {
    this.undoStack.push(this.sim.snapshot());
    if (this.undoStack.length > 300) this.undoStack.shift();
  }

  private syncAll(dur = 0.28): void {
    for (let p = 0; p < this.sim.n; p++) {
      if (this.sim.removed[p]) {
        this.view.setOpacity(p, 0);
        continue;
      }
      if (!this.view.meshes[p].visible) {
        // 빠졌던 조각이 돌아옴: 바깥에서 날아 들어오며 나타나기
        this.view.setOpacity(p, 0.01);
      }
      this.animate(p, this.committed(p), dur, ease.outCubic, { fadeTo: 1 });
    }
  }

  undo(): void {
    if (this.drag || this.solved) return;
    const s = this.undoStack.pop();
    if (!s) return;
    this.sim.restore(s);
    this.moveCount = Math.max(0, this.moveCount - 1);
    this.syncAll();
    this.sfx.tick();
    this.emitMoves();
    setTimeout(() => this.evalGravity(), 300);
  }

  reset(): void {
    if (this.drag) return;
    this.sim.restore(this.initial);
    this.undoStack = [];
    this.moveCount = 0;
    this.solved = false;
    this.autoSpin = false;
    this.startTime = performance.now();
    this.syncAll(0.4);
    this.resetView();
    this.emitMoves();
  }

  /** 자동 풀이기로 현재 상태에서의 최선의 다음 수를 구해 보여준다 */
  hint(): string {
    if (this.solved) return '이미 풀었어요!';
    const res = solve(this.def, this.sim.snapshot(), 150_000);
    if (!res || !res.actions.length) return '음… 힌트를 찾지 못했어요. 처음부터 다시 해볼까요?';
    const a = res.actions[0];
    if (a.kind === 'tilt') {
      const i = a.axis * 2 + (a.dir > 0 ? 0 : 1);
      if (this.tiltMode) {
        const names = ['오른쪽', '왼쪽', '위', '아래', '내 쪽', '먼 쪽'];
        return `쟁반을 ${names[i]}으로 기울여 보세요. (남은 최소 ${res.actions.length}번)`;
      }
      const names = this.def.faceNames ?? ['오른쪽 면', '왼쪽 면', '윗면', '아랫면', '앞면', '뒷면'];
      return `${names[i]}이 바닥을 향하도록 퍼즐을 기울여 보세요.`;
    }
    const dir = a.kind === 'move' ? Math.sign(a.delta) : a.dir;
    this.wiggle(a.part, a.axis, dir);
    const left = res.actions.length;
    return a.kind === 'remove'
      ? '반짝이는 조각을 그 방향으로 빼낼 수 있어요.'
      : `반짝이는 조각을 흔들리는 방향으로 밀어보세요. (남은 최소 ${left}수)`;
  }

  private wiggle(p: number, axis: Axis, dir: number): void {
    const base = this.committed(p);
    const v = axisVec(axis).multiplyScalar(dir);
    let t = 0;
    const dur = 1.5;
    this.anims.delete(p);
    const step = (dt: number): boolean => {
      if (this.disposed || this.drag?.part === p) {
        if (!this.disposed) this.view.setGlow(p, 0, 0, 0);
        return false;
      }
      t = Math.min(1, t + dt / dur);
      const k = Math.max(0, Math.sin(t * Math.PI * 3)) * 0.32 * (1 - t * 0.5);
      const pos = base.clone().addScaledVector(v, k);
      this.view.setOffset(p, pos.x, pos.y, pos.z);
      const glow = Math.sin(t * Math.PI) * 0.45;
      this.view.setGlow(p, glow * 0.9, glow * 0.55, glow * 0.15);
      if (t >= 1) {
        this.view.setGlow(p, 0, 0, 0);
        this.settle(p, 0.1);
        return false;
      }
      return true;
    };
    this.stage.addUpdater(step);
  }

  private emitMoves(): void {
    this.events.moves(this.moveCount, this.undoStack.length > 0 && !this.solved);
  }

  /** 자동화 테스트·디버그용 */
  debugState() {
    return {
      offsets: Array.from(this.sim.offsets),
      removed: [...this.sim.removed],
      solved: this.solved,
      moves: this.moveCount,
    };
  }

  /** 디버그: 조각의 화면 좌표 (자동 테스트에서 터치 위치 계산용) */
  debugScreenOf(partId: string): { x: number; y: number } {
    const p = this.sim.index(partId);
    const box = new THREE.Box3().setFromObject(this.view.meshes[p]);
    const c = box.getCenter(new THREE.Vector3());
    const s = this.toScreen(c);
    return { x: s.x, y: s.y };
  }

  debugAxisScreen(partId: string, axis: Axis): { x: number; y: number } {
    const p = this.sim.index(partId);
    const box = new THREE.Box3().setFromObject(this.view.meshes[p]);
    const c = box.getCenter(new THREE.Vector3());
    const d = this.view.axisWorld(axis).multiplyScalar(this.view.cellWorld);
    const s0 = this.toScreen(c), s1 = this.toScreen(c.clone().add(d));
    return { x: s1.x - s0.x, y: s1.y - s0.y };
  }

  /** 디버그: 현재 상태에서의 최단 풀이 */
  debugSolution() {
    return solve(this.def, this.sim.snapshot())?.actions ?? null;
  }

  /** 디버그: 손가락으로 집으면 그 조각이 잡히는 화면 좌표 하나 (가려지지 않은 곳) */
  debugGrabPoint(part: number): { x: number; y: number } | null {
    this.stage.scene.updateMatrixWorld(true);
    const mesh = this.view.meshes[part];
    const pos = mesh.geometry.getAttribute('position');
    const nrm = mesh.geometry.getAttribute('normal');
    const camDir = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 7) {
      const n = new THREE.Vector3().fromBufferAttribute(nrm, i).transformDirection(mesh.matrixWorld);
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      camDir.copy(this.stage.camera.position).sub(p).normalize();
      if (n.dot(camDir) < 0.35) continue;
      // 면 안쪽으로 살짝 들어간 점
      const c = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
      p.lerp(c, 0.08);
      const s = this.toScreen(p);
      const h = this.pick(s.x, s.y);
      if (h && h.part === part) return { x: s.x, y: s.y };
    }
    return null;
  }

  debugSetOrientation(q: [number, number, number, number]): void {
    this.stage.root.quaternion.set(...q);
    this.stage.root.updateMatrixWorld(true);
    this.stage.invalidate();
    this.evalGravity();
  }
}

function axisVec(a: Axis): THREE.Vector3 {
  return new THREE.Vector3(a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0);
}
