import * as THREE from 'three';
import type { Axis, Role } from '../core/types';

/**
 * 재질 = "스킨". 부품은 역할(role)만 갖고, 여기서 역할 → 실제 재질을 정한다.
 *
 * 나무: 이미지 텍스처 없이 셰이더에서 계산하는 "3D 솔리드 나뭇결".
 *  - 나이테 = 결 방향 축으로부터의 거리 (나무 속 어디를 잘라도 결이 이어진다)
 *  - 노이즈로 나이테를 휘게 하고, 결 방향으로 길게 늘인 노이즈로 섬유 줄무늬를 만든다
 *  - 물체(오브젝트) 좌표 기준이라 조각이 움직이면 결도 같이 움직인다
 */

interface WoodSpec {
  light: string;
  dark: string;
  roughness: number;
}

type WoodRole = Exclude<Role, 'metal' | 'gold' | 'steel'>;

/**
 * 색은 "기능"을 말한다: 고정된 틀은 어둡게, 움직이는 조각은 밝게, 목표 조각은 빨갛게.
 * 그래서 나무끼리도 밝기 차이를 크게 벌려 두었다 (결 무늬보다 조각 구분이 먼저 보이도록).
 */
const WOODS: Record<WoodRole, WoodSpec> = {
  light: { light: '#ecd2a2', dark: '#d2ad74', roughness: 0.52 }, // 단풍나무
  dark: { light: '#7d4d31', dark: '#5a3420', roughness: 0.5 }, // 호두나무
  red: { light: '#d66a3e', dark: '#ad4826', roughness: 0.46 }, // 붉게 칠한 나무
  mid: { light: '#c79558', dark: '#a8763d', roughness: 0.52 }, // 참나무
  pale: { light: '#f3e7cf', dark: '#dccaa4', roughness: 0.55 }, // 물푸레
};

const WOOD_GLSL = /* glsl */ `
uniform vec3 uWoodLight;
uniform vec3 uWoodDark;
uniform mat3 uGrain;
uniform vec3 uWoodOffset;
uniform float uRingFreq;
varying vec3 vWoodPos;

float wHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float wNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = wHash(i);
  float n100 = wHash(i + vec3(1.0, 0.0, 0.0));
  float n010 = wHash(i + vec3(0.0, 1.0, 0.0));
  float n110 = wHash(i + vec3(1.0, 1.0, 0.0));
  float n001 = wHash(i + vec3(0.0, 0.0, 1.0));
  float n101 = wHash(i + vec3(1.0, 0.0, 1.0));
  float n011 = wHash(i + vec3(0.0, 1.0, 1.0));
  float n111 = wHash(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z);
}
float wFbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * wNoise(p); p *= 2.03; a *= 0.5; }
  return s;
}
// 반환: 나무 색, ring = 늦재(어두운 나이테) 정도
vec3 woodColor(vec3 pos, out float ring) {
  vec3 p = uGrain * pos + uWoodOffset; // p.x = 결 방향
  float warp = wFbm(p * vec3(0.08, 0.4, 0.4)) * 1.5;
  float r = length(p.yz) + warp;
  float f = fract(r * uRingFreq);
  ring = smoothstep(0.5, 0.82, f) * (1.0 - smoothstep(0.86, 1.0, f));
  float fiber = wNoise(p * vec3(0.7, 26.0, 26.0));
  float blotch = wFbm(p * vec3(0.25, 1.4, 1.4));
  float t = clamp(ring * 0.5 + fiber * 0.16 + (blotch - 0.5) * 0.08, 0.0, 1.0);
  return mix(uWoodLight, uWoodDark, t);
}
`;

const GRAIN_BASIS: Record<Axis, THREE.Matrix3> = {
  // 각 행이 결 공간의 x(결 방향), y, z 를 만든다
  0: new THREE.Matrix3().set(1, 0, 0, 0, 1, 0, 0, 0, 1),
  1: new THREE.Matrix3().set(0, 1, 0, 0, 0, 1, 1, 0, 0),
  2: new THREE.Matrix3().set(0, 0, 1, 1, 0, 0, 0, 1, 0),
};

/** 결정적인 의사난수 (퍼즐마다 매번 같은 나뭇결이 나오도록) */
function seeded(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function createWoodMaterial(role: WoodRole, grain: Axis, seed: number): THREE.MeshPhysicalMaterial {
  const spec = WOODS[role];
  const rnd = seeded(seed);
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: spec.roughness,
    metalness: 0,
    clearcoat: 0.28,
    clearcoatRoughness: 0.42,
    vertexColors: true,
  });
  // 나이테 중심(수심)을 조각 바깥 멀리 두면 완만한 곡선 결이 된다
  const ang = rnd() * Math.PI * 2;
  const dist = 9 + rnd() * 9;
  const uniforms = {
    uWoodLight: { value: new THREE.Color(spec.light) },
    uWoodDark: { value: new THREE.Color(spec.dark) },
    uGrain: { value: GRAIN_BASIS[grain] },
    uWoodOffset: { value: new THREE.Vector3(rnd() * 40, Math.cos(ang) * dist, Math.sin(ang) * dist) },
    uRingFreq: { value: 1.15 + rnd() * 0.6 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWoodPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWoodPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${WOOD_GLSL}`)
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat woodRing;\ndiffuseColor.rgb *= woodColor(vWoodPos, woodRing);',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + woodRing * 0.08, 0.0, 1.0);',
      );
  };
  // 모든 나무 재질이 같은 셰이더 프로그램을 공유 (uniform 값만 다름)
  m.customProgramCacheKey = () => 'wood-v1';
  return m;
}

export function createMaterial(role: Role, grain: Axis, seed: number): THREE.MeshStandardMaterial {
  // 금속은 주변(환경광)을 비추는 재질이라, 환경광을 줄인 만큼 금속만 반사를 키워 칙칙해지지 않게 한다
  if (role === 'steel')
    return new THREE.MeshStandardMaterial({ color: '#e4e8ee', metalness: 1, roughness: 0.14, vertexColors: true, envMapIntensity: 1.8 });
  if (role === 'metal')
    return new THREE.MeshStandardMaterial({
      color: '#e2bd72',
      metalness: 0.85,
      roughness: 0.3,
      vertexColors: true,
      envMapIntensity: 2.0,
    });
  if (role === 'gold')
    return new THREE.MeshPhysicalMaterial({
      color: '#ffc95a',
      metalness: 1,
      roughness: 0.18,
      clearcoat: 0.6,
      clearcoatRoughness: 0.1,
      vertexColors: true,
      emissive: '#3a2400',
      emissiveIntensity: 0.25,
    });
  return createWoodMaterial(role, grain, seed);
}

// ───────────────────────── 테두리선 (inverted hull) ─────────────────────────

/** 모든 테두리선 재질이 함께 쓰는 값: 화면 해상도와 선 굵기(실제 픽셀) */
export const outlineUniforms = {
  uResolution: { value: new THREE.Vector2(1, 1) },
  uWidth: { value: 2.4 },
};

/**
 * 조각 윤곽선. 같은 메시를 "뒷면만", 법선 방향으로 화면상 몇 픽셀 부풀려서 진한 색으로 그린다.
 * 앞면이 그 위를 덮으므로 바깥 둘레(실루엣)만 테두리처럼 남는다 → 조각과 조각의 경계가 또렷해진다.
 * 부풀리는 양을 클립 공간에서 계산하므로 멀든 가깝든 선 굵기가 일정하다.
 */
export function createOutlineMaterial(color = '#2c1a0e'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...outlineUniforms, uColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      uniform vec2 uResolution;
      uniform float uWidth;
      void main() {
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 nView = normalize(normalMatrix * normal);
        vec2 dir = (projectionMatrix * vec4(nView, 0.0)).xy;
        float len = length(dir);
        if (len > 1e-5) clip.xy += dir / len * (uWidth * 2.0 / uResolution) * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.BackSide,
  });
}
