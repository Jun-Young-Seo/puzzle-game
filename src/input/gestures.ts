/**
 * 손가락 입력 → 의도(제스처)로 해석. 3D 계산은 하지 않고 "무엇을 하려는가"만 판단한다.
 *
 *  - 조각 위 한 손가락: 조각 끌기 (어느 조각인지는 hitTest 콜백이 판단)
 *  - 빈 곳/고정 부품 위 한 손가락: 퍼즐 돌리기 (손을 떼면 관성)
 *  - 두 손가락: 벌리기/오므리기 = 확대/축소, 비틀기 = 화면 축 회전
 *  - 빈 곳 두 번 탭: 방향 초기화
 *
 * Pointer Events 하나로 마우스·터치·펜을 모두 처리한다.
 */

export interface GestureHandlers {
  /** 화면 좌표에 움직일 수 있는 조각이 있으면 번호, 없으면 -1 */
  hitTest(x: number, y: number): number;
  dragStart(part: number, x: number, y: number): void;
  dragMove(x: number, y: number): void;
  dragEnd(): void;
  rotate(dx: number, dy: number): void;
  pinch(scale: number, twist: number): void;
  release(vx: number, vy: number): void; // 회전 손을 뗄 때 속도(px/s)
  doubleTap(): void;
  touchStart(): void;
}

type Mode = 'idle' | 'rotate' | 'drag' | 'pinch';

export class Gestures {
  private pts = new Map<number, { x: number; y: number }>();
  private mode: Mode = 'idle';
  private dragId = -1;
  private vel = { x: 0, y: 0 };
  private lastMove = 0;
  private pinchStart = { dist: 0, angle: 0 };
  private lastTap = { t: 0, x: 0, y: 0 };
  private downAt = { t: 0, x: 0, y: 0 };
  private moved = false;
  enabled = true;

  constructor(private el: HTMLElement, private h: GestureHandlers) {
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('lostpointercapture', this.onUp);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    e.preventDefault();
    this.h.touchStart();
    this.el.setPointerCapture(e.pointerId);
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.pts.size === 1) {
      this.downAt = { t: performance.now(), x: e.clientX, y: e.clientY };
      this.moved = false;
      const part = this.h.hitTest(e.clientX, e.clientY);
      if (part >= 0) {
        this.mode = 'drag';
        this.dragId = e.pointerId;
        this.h.dragStart(part, e.clientX, e.clientY);
      } else {
        this.mode = 'rotate';
        this.vel = { x: 0, y: 0 };
        this.lastMove = performance.now();
      }
    } else if (this.pts.size === 2 && this.mode !== 'drag') {
      this.mode = 'pinch';
      this.pinchStart = this.pinchMetrics();
    }
  };

  private pinchMetrics() {
    const [a, b] = [...this.pts.values()];
    return { dist: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  private onMove = (e: PointerEvent) => {
    const p = this.pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > 8) this.moved = true;

    if (this.mode === 'drag' && e.pointerId === this.dragId) {
      this.h.dragMove(e.clientX, e.clientY);
    } else if (this.mode === 'rotate') {
      const now = performance.now();
      const dt = Math.max(1, now - this.lastMove) / 1000;
      this.lastMove = now;
      // 속도를 부드럽게 추적 (관성용)
      this.vel.x = this.vel.x * 0.6 + (dx / dt) * 0.4;
      this.vel.y = this.vel.y * 0.6 + (dy / dt) * 0.4;
      this.h.rotate(dx, dy);
    } else if (this.mode === 'pinch' && this.pts.size >= 2) {
      const m = this.pinchMetrics();
      let twist = m.angle - this.pinchStart.angle;
      if (twist > Math.PI) twist -= Math.PI * 2;
      if (twist < -Math.PI) twist += Math.PI * 2;
      this.h.pinch(m.dist / Math.max(1, this.pinchStart.dist), twist);
      this.pinchStart = m;
    }
  };

  private onUp = (e: PointerEvent) => {
    if (!this.pts.has(e.pointerId)) return;
    this.pts.delete(e.pointerId);

    if (this.mode === 'drag' && e.pointerId === this.dragId) {
      this.mode = 'idle';
      this.dragId = -1;
      this.h.dragEnd();
      return;
    }
    if (this.mode === 'rotate' && this.pts.size === 0) {
      const now = performance.now();
      const idleFor = now - this.lastMove;
      if (!this.moved && now - this.downAt.t < 300) {
        // 탭: 두 번 연속이면 더블탭
        if (now - this.lastTap.t < 320 && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 40) {
          this.h.doubleTap();
          this.lastTap.t = 0;
        } else this.lastTap = { t: now, x: e.clientX, y: e.clientY };
      }
      this.h.release(idleFor > 80 ? 0 : this.vel.x, idleFor > 80 ? 0 : this.vel.y);
      this.mode = 'idle';
      return;
    }
    if (this.mode === 'pinch') {
      if (this.pts.size === 1) {
        // 한 손가락만 남으면 다시 돌리기로
        this.mode = 'rotate';
        this.vel = { x: 0, y: 0 };
        this.lastMove = performance.now();
        this.moved = true;
      } else if (this.pts.size === 0) this.mode = 'idle';
    }
  };

  cancel(): void {
    if (this.mode === 'drag') this.h.dragEnd();
    this.pts.clear();
    this.mode = 'idle';
  }
}
