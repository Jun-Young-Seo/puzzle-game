import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * 렌더러 + 장면 + 카메라 + 조명.
 *
 * 성능 원칙
 *  - "필요할 때만 그린다": 변화가 있을 때만 invalidate()로 한 프레임 요청. 정지 화면에선 GPU가 쉰다.
 *  - 픽셀 비율 상한 2 (iPhone은 3이지만 체감 차이는 작고 픽셀 수는 2.25배).
 *  - 그림자 광원 1개, 그림자 범위는 퍼즐 크기(반지름 1)에 딱 맞춘다.
 *  - 배경은 WebGL이 아니라 CSS 그라데이션 (투명 캔버스) → 공짜.
 *
 * 퍼즐은 항상 반지름 1인 구 안에 들어오도록 크기를 맞추고 `root` 안에 넣는다.
 * "퍼즐을 손에 들고 돌린다" = root 를 회전. 카메라와 조명은 고정.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  /** 퍼즐 방향(회전)을 담는 그룹 */
  readonly root = new THREE.Group();
  /** 부품을 살짝 흔드는 연출용 (root 안) */
  readonly jolt = new THREE.Group();
  readonly light: THREE.DirectionalLight;

  zoom = 1;
  /** 퍼즐이 화면의 어디(비율)에 오도록 할지. 메뉴에선 목록을 피해 위로 올린다. */
  private frame = { cx: 0.5, cy: 0.5 };
  private elevation = 0.36;
  private dprCap = 2;
  private needsRender = true;
  private running = false;
  private last = 0;
  private updaters = new Set<(dt: number) => boolean>();
  private slowFrames = 0;
  onFrame?: () => void;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

    // 환경광: 미리 만든 방 모양 장면을 반사/확산 조명으로 (HDRI 다운로드 불필요)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.62;
    pmrem.dispose();

    this.light = new THREE.DirectionalLight(0xfff1e0, 2.1);
    this.light.position.set(-1.1, 4.3, 1.5);
    this.light.castShadow = true;
    const sc = this.light.shadow.camera;
    sc.left = sc.bottom = -1.7;
    sc.right = sc.top = 1.7;
    sc.near = 0.5;
    sc.far = 9;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.bias = -0.0004;
    this.light.shadow.normalBias = 0.012;
    this.light.shadow.radius = 4;
    this.scene.add(this.light);

    const hemi = new THREE.HemisphereLight(0xfff8f0, 0xcbb89c, 0.35);
    this.scene.add(hemi);

    // 바닥: 그림자만 받는 투명한 판
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(4, 48),
      new THREE.ShadowMaterial({ color: 0x3a2614, opacity: 0.2, depthWrite: false }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.08;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.root.add(this.jolt);
    this.scene.add(this.root);

    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    this.resize();
  }

  resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.fitCamera();
    this.invalidate();
  }

  /** 반지름 1인 퍼즐이 화면 비율(세로/가로)에 상관없이 여백을 두고 들어오도록 거리 계산 */
  fitCamera(): void {
    const cam = this.camera;
    const pad = 1.32;
    const vf = THREE.MathUtils.degToRad(cam.fov) / 2;
    const hf = Math.atan(Math.tan(vf) * cam.aspect);
    const d = (pad / Math.sin(Math.min(vf, hf))) * this.zoom;
    cam.position.set(0, Math.sin(this.elevation) * d, Math.cos(this.elevation) * d);
    cam.lookAt(0, -0.06, 0);
    cam.near = Math.max(0.05, d - 4);
    cam.far = d + 6;
    // 화면 중심이 아닌 곳에 퍼즐을 두기: 렌더 창 자체를 밀어낸다 (원근 왜곡 없이 평행 이동)
    const el = this.renderer.domElement;
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    cam.setViewOffset(w, h, (0.5 - this.frame.cx) * w, (0.5 - this.frame.cy) * h, w, h);
    cam.updateProjectionMatrix();
  }

  setFrame(cx: number, cy: number, zoom: number): void {
    this.frame = { cx, cy };
    this.setZoom(zoom);
  }

  setZoom(z: number): void {
    this.zoom = THREE.MathUtils.clamp(z, 0.55, 1.8);
    this.fitCamera();
    this.invalidate();
  }

  /** 애니메이션 등록: 함수가 false를 돌려주면 끝난 것 */
  addUpdater(fn: (dt: number) => boolean): void {
    this.updaters.add(fn);
    this.invalidate();
  }

  removeUpdater(fn: (dt: number) => boolean): void {
    this.updaters.delete(fn);
  }

  invalidate(): void {
    this.needsRender = true;
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    let active = false;
    for (const fn of [...this.updaters]) {
      if (fn(dt)) active = true;
      else this.updaters.delete(fn);
    }
    if (active || this.needsRender) {
      this.needsRender = false;
      this.onFrame?.();
      this.renderer.render(this.scene, this.camera);
      this.adapt(dt, active);
    }
    if (active || this.needsRender) requestAnimationFrame(this.tick);
    else this.running = false;
  };

  /** 계속 느리면 해상도를 조금 낮춘다 (적응형 품질) */
  private adapt(dt: number, active: boolean): void {
    if (!active) return;
    this.slowFrames = dt > 1 / 40 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 45 && this.dprCap > 1.25) {
      this.dprCap -= 0.25;
      this.slowFrames = 0;
      this.resize();
    }
  }
}
