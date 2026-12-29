// خريطة الوادي: المواقع والطرق ودالة الارتفاع
import { fbm, noise, smooth, lerp, clamp } from './util.js';
export const HALF = 220, STEP = 2, N = HALF * 2 / STEP + 1;
export const SITES = {
  square: { x: 0, z: 0, r: 20, name: 'الساحة' },
  tower: { x: 0, z: -32, r: 9, name: 'برج الجرس' },
  guest: { x: 25, z: 13, r: 11, ry: -Math.PI / 2, name: 'دار الضيوف' },
  umm: { x: -25, z: 11, r: 11, ry: Math.PI / 2, name: 'دار أم غيث' },
  jabir: { x: 28, z: -19, r: 11, ry: -Math.PI / 2 - .3, name: 'دار جابر' },
  nouf: { x: -28, z: -20, r: 11, ry: Math.PI / 2 + .35, name: 'دار نوف' },
  derA: { x: 21, z: 43, r: 11, ry: Math.PI + .35, name: 'بيت مهجور' },
  derB: { x: -22, z: 46, r: 11, ry: Math.PI - .3, name: 'بيت مهجور' },
  derC: { x: 56, z: -3, r: 11, ry: -Math.PI / 2 + .1, name: 'بيت مهجور' },
  derD: { x: -58, z: -4, r: 11, ry: Math.PI / 2 - .15, name: 'بيت مهجور' },
  school: { x: 82, z: -64, r: 17, ry: -.95, name: 'المدرسة' },
  mill: { x: -92, z: 34, r: 11, ry: Math.PI / 2, name: 'الطاحونة' },
  watch: { x: -74, z: -96, r: 11, ry: .6, name: 'برج المراقبة' },
  graves: { x: 92, z: 52, r: 17, name: 'المقبرة' },
  pump: { x: 19, z: 108, r: 12, ry: -Math.PI / 2, name: 'المحطة' },
  mine: { x: 22, z: -157, r: 11, name: 'المنجم' },
  car: { x: 1, z: 160, r: 6, name: 'السيارة' },
  tunnel: { x: 0, z: 189, r: 9, name: 'النفق' },
};
export const ROADS = [
  { w: 3.2, main: 1, p: [[0, 205], [0, 170], [4, 140], [3, 112], [-3, 82], [1, 50], [0, 18], [0, -25]] },
  { w: 1.5, p: [[6, 6], [34, -2], [56, -14], [74, -52]] },
  { w: 1.5, p: [[-6, 4], [-44, 9], [-70, 22], [-86, 34]] },
  { w: 1.3, p: [[-8, -10], [-18, -33], [-46, -46], [-58, -72], [-70, -88]] },
  { w: 1.5, p: [[8, 10], [14, 24], [44, 28], [68, 42], [80, 55]] },
  { w: 1.9, main: 1, p: [[4, -34], [12, -70], [26, -104], [22, -136], [22, -172]] },
  { w: 1.4, p: [[4, 108], [14, 108]] },
];
export function roadDist(x, z, mainOnly) {
  let best = 1e9;
  for (const r of ROADS) {
    if (mainOnly && !r.main) continue;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [ax, az] = r.p[i], [bx, bz] = r.p[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r.w; if (d < best) best = d;
    }
  }
  return best;
}
export const riverX = z => -110 + Math.sin(z * .025) * 9 + Math.sin(z * .06) * 3;
export const WATER = -2.1;
function raw(x, z) {
  const r = Math.hypot(x, z);
  let h = (fbm(x * .013 + 30, z * .013 + 50, 4) - .5) * 15 * smooth(25, 110, r) + 1;
  const rr = r + (fbm(x * .02 + 9, z * .02 + 3, 3) - .5) * 34;
  const cut = smooth(3, 16, roadDist(x, z, true));
  const rim = smooth(150, 208, rr); h += rim * (58 + noise(x * .04, z * .04) * 26) * cut + rim * (fbm(x * .07, z * .07, 4) - .4) * 18 * cut;
  const rd = Math.abs(x - riverX(z)), rv = smooth(26, 9, rd) * (1 - smooth(150, 180, r));
  h = lerp(h, -.9, rv); h -= smooth(7, 2.5, rd) * 2.6 * (1 - smooth(150, 180, r));
  return h;
}
const sites = Object.values(SITES); for (const s of sites) s.h = raw(s.x, s.z);
SITES.mill.h = -.2; SITES.square.h = 1; SITES.tunnel.h = raw(0, 178);
function height0(x, z) {
  let h = raw(x, z);
  for (const s of sites) { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r + 9) h = lerp(s.h, h, smooth(s.r, s.r + 9, d)); }
  return h - smooth(.6, -.6, roadDist(x, z)) * .1;
}
export const GRID = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) GRID[j * N + i] = height0(i * STEP - HALF, j * STEP - HALF);
export function heightAt(x, z) {
  const fx = clamp((x + HALF) / STEP, 0, N - 1.001), fz = clamp((z + HALF) / STEP, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
  return lerp(lerp(GRID[k], GRID[k + 1], u), lerp(GRID[k + N], GRID[k + N + 1], u), v);
}
// ——— المنجم: ممرات محفورة في منطقة منفصلة ———
export const MX = 0, MZ = 1000;
export const TUNNELS = [ // [x1,z1,x2,z2,نصف القطر]
  [0, 0, 0, -22, 1.9], [0, -22, -16, -32, 1.8], [-16, -32, -20, -52, 1.9], [0, -22, 18, -30, 1.7], [18, -30, 24, -48, 1.8], [24, -48, 10, -58, 1.7],
  [-20, -52, 10, -58, 1.8], [-20, -52, -36, -58, 1.8], [10, -58, 8, -78, 2], [8, -84, 8, -92, 7.5], [24, -48, 38, -54, 2.4], [-16, -32, -30, -26, 2.2],
];
export function mineDist(x, z) { // سالب داخل الممر
  x -= MX; z -= MZ; let b = 1e9;
  for (const [ax, az, cx, cz, r] of TUNNELS) {
    const dx = cx - ax, dz = cz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r; if (d < b) b = d;
  }
  return b;
}
