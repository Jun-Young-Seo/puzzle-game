import * as THREE from 'three';

/**
 * 조각을 잡으면 손가락 주변에 "이 조각이 갈 수 있는 방향"을 화살표 배지로 보여준다.
 *  - 진한 원 + 밝은 화살표: 그쪽으로 움직일 수 있음
 *  - 흐린 원: 그 방향은 지금 막혀 있음 (밀어보면 막는 조각이 빨갛게 빛난다)
 *
 * 배지는 항상 카메라를 향하고(빌보드), 깊이 검사를 끄고 맨 위에 그린다.
 * 크기는 화면 픽셀 기준으로 맞춰서 퍼즐을 확대/축소해도 손가락 크기에 맞는 크기를 유지한다.
 */

export interface ArrowSpec {
  /** 화살표를 붙일 기준점(월드) */
  origin: THREE.Vector3;
  /** 방향(월드, 단위벡터) */
  dir: THREE.Vector3;
  free: boolean;
}

const BADGE_R = 0.62;

function arrowShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.34, -0.11);
  s.lineTo(0.04, -0.11);
  s.lineTo(0.04, -0.3);
  s.lineTo(0.4, 0);
  s.lineTo(0.04, 0.3);
  s.lineTo(0.04, 0.11);
  s.lineTo(-0.34, 0.11);
  s.closePath();
  return s;
}

export class MoveArrows {
  readonly group = new THREE.Group();
  private items: { root: THREE.Group; badge: THREE.Mesh; arrow: THREE.Mesh; spec?: ArrowSpec; flash: number }[] = [];
  private badgeGeo = new THREE.CircleGeometry(BADGE_R, 32);
  private arrowGeo = new THREE.ShapeGeometry(arrowShape());

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    scene.add(this.group);
    for (let i = 0; i < 6; i++) {
      const badge = new THREE.Mesh(
        this.badgeGeo,
        new THREE.MeshBasicMaterial({ color: '#3a2416', transparent: true, depthTest: false, depthWrite: false }),
      );
      const arrow = new THREE.Mesh(
        this.arrowGeo,
        new THREE.MeshBasicMaterial({ color: '#fff4e2', transparent: true, depthTest: false, depthWrite: false }),
      );
      badge.renderOrder = 30;
      arrow.renderOrder = 31;
      arrow.position.z = 0.001;
      const root = new THREE.Group();
      root.add(badge, arrow);
      this.group.add(root);
      this.items.push({ root, badge, arrow, flash: 0 });
    }
  }

  set(specs: ArrowSpec[]): void {
    this.items.forEach((it, i) => {
      it.spec = specs[i];
      it.flash = 0;
    });
    this.group.visible = specs.length > 0;
  }

  hide(): void {
    this.set([]);
  }

  get visible(): boolean {
    return this.group.visible;
  }

  /** 막힌 쪽 배지를 빨갛게 번쩍 */
  flash(dir: THREE.Vector3): void {
    for (const it of this.items) if (it.spec && it.spec.dir.dot(dir) > 0.9) it.flash = 1;
  }

  /**
   * 매 프레임: 카메라를 향하게 돌리고 화면 픽셀 크기에 맞춘다.
   * @param shift 조각이 끌려간 만큼(월드) 화살표도 따라간다
   * @returns 깜빡임 애니메이션이 남아 있으면 true
   */
  update(camera: THREE.PerspectiveCamera, viewportH: number, shift: THREE.Vector3, dt: number): boolean {
    if (!this.group.visible) return false;
    let busy = false;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const toCam = new THREE.Vector3();
    const x = new THREE.Vector3(), y = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const it of this.items) {
      const s = it.spec;
      it.root.visible = !!s;
      if (!s) continue;
      const origin = s.origin.clone().add(shift);
      toCam.copy(camera.position).sub(origin);
      const dist = toCam.length();
      toCam.divideScalar(dist);
      // 화면상 1px 의 월드 크기
      const px = (2 * dist * tanHalf) / viewportH;
      x.copy(s.dir).addScaledVector(toCam, -s.dir.dot(toCam));
      const flat = x.length();
      if (flat < 0.25) {
        it.root.visible = false; // 카메라 쪽을 똑바로 향하는 축: 화면에서 방향이 안 보인다
        continue;
      }
      x.divideScalar(flat);
      y.crossVectors(toCam, x);
      m.makeBasis(x, y, toCam);
      it.root.quaternion.setFromRotationMatrix(m);
      it.root.position.copy(origin).addScaledVector(x, 62 * px);
      it.root.scale.setScalar(36 * px);

      const bm = it.badge.material as THREE.MeshBasicMaterial;
      const am = it.arrow.material as THREE.MeshBasicMaterial;
      if (it.flash > 0) {
        it.flash = Math.max(0, it.flash - dt * 2.2);
        busy = true;
      }
      const f = it.flash;
      bm.color.set(s.free ? '#3a2416' : '#6b5a4c').lerp(new THREE.Color('#c8402a'), f);
      bm.opacity = s.free ? 0.86 : 0.32 + 0.5 * f;
      am.opacity = s.free ? 1 : 0.45 + 0.5 * f;
    }
    return busy;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.badgeGeo.dispose();
    this.arrowGeo.dispose();
    for (const it of this.items) {
      (it.badge.material as THREE.Material).dispose();
      (it.arrow.material as THREE.Material).dispose();
    }
  }
}
