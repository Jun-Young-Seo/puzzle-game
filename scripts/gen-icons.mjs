// 앱 아이콘 PNG를 코드로 그린다 (외부 도구 없이 zlib로 PNG 인코딩).
// 디자인: 따뜻한 배경 위에 호두나무 기둥 + 단풍나무 빗장 + 체리 멈춤쇠.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel((x + 0.5) / size, (y + 0.5) / size, 1 / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v) => Math.max(0, Math.min(1, v));
// 둥근 사각형 SDF
const rbox = (x, y, cx, cy, hw, hh, r) => {
  const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const BG1 = hex('#fbf6ee'), BG2 = hex('#e3d6c1');
const WALNUT = hex('#8f5d3e'), WALNUT_D = hex('#64402a');
const MAPLE = hex('#e7c58f'), MAPLE_D = hex('#c39557');
const CHERRY = hex('#c97a4e');
function pixel(x, y, px) {
  let c = mix(BG1, BG2, clamp(Math.hypot(x - 0.5, y - 0.42) * 1.5));
  const layer = (d, col, shadow = true) => {
    if (shadow) {
      const s = clamp(1 - (d - 0.0) / 0.05) * 0.18;
      c = mix(c, [60, 35, 15], s * clamp((d + 0.02) / 0.05));
    }
    const a = clamp(0.5 - d / px);
    c = mix(c, col, a);
  };
  // 기둥 두 개
  for (const cx of [0.33, 0.67]) {
    const d = rbox(x, y, cx, 0.56, 0.075, 0.2, 0.035);
    layer(d, mix(WALNUT, WALNUT_D, clamp((y - 0.36) * 1.6)));
  }
  // 빗장 (가로)
  const db = rbox(x, y, 0.5, 0.52, 0.3, 0.07, 0.035);
  const grain = 0.5 + 0.5 * Math.sin((y * 90) + Math.sin(x * 9) * 2.5);
  layer(db, mix(MAPLE, MAPLE_D, 0.15 + grain * 0.25));
  // 멈춤쇠
  const dp = rbox(x, y, 0.5, 0.4, 0.055, 0.13, 0.03);
  layer(dp, CHERRY);
  return c.map((v) => Math.round(v));
}
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), png(size, pixel));
  console.log('wrote', name);
}
