// نحت أجسام عضوية بدوال المسافة ثم تحويلها إلى شبكة (Surface Nets)
import * as THREE from 'three';

export function surfaceNets(f, min, max, cell) {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / cell) + 1), [nx, ny, nz] = n;
  const V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const pos = [], idx = [], cellV = new Int32Array(nx * ny * nz).fill(-1);
  const C = []; for (let c = 0; c < 8; c++) C.push([c & 1, c >> 1 & 1, c >> 2]);
  const E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  const g = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let c = 0; c < 8; c++) { g[c] = V[id(i + C[c][0], j + C[c][1], k + C[c][2])]; if (g[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, s = 0;
    for (const [a, b] of E) if ((g[a] < 0) !== (g[b] < 0)) {
      const t = g[a] / (g[a] - g[b]); x += C[a][0] + t * (C[b][0] - C[a][0]); y += C[a][1] + t * (C[b][1] - C[a][1]); z += C[a][2] + t * (C[b][2] - C[a][2]); s++;
    }
    cellV[id(i, j, k)] = pos.length / 3; pos.push(min[0] + (i + x / s) * cell, min[1] + (j + y / s) * cell, min[2] + (k + z / s) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = V[id(i, j, k)] < 0, q = (a, b, c) => cellV[id(i - a, j - b, k - c)];
    if (v !== V[id(i + 1, j, k)] < 0) quad(q(0, 1, 1), q(0, 0, 1), q(0, 0, 0), q(0, 1, 0), !v);
    if (v !== V[id(i, j + 1, k)] < 0) quad(q(1, 0, 1), q(1, 0, 0), q(0, 0, 0), q(0, 0, 1), !v);
    if (v !== V[id(i, j, k + 1)] < 0) quad(q(1, 1, 0), q(0, 1, 0), q(0, 0, 0), q(1, 0, 0), !v);
  }
  const nor = new Float32Array(pos.length), e = cell * .6;
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = 1 / (Math.hypot(a, b, c) || 1);
    nor[i] = a * l; nor[i + 1] = b * l; nor[i + 2] = c * l;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const uv = new Float32Array(pos.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = pos[i * 3] + pos[i * 3 + 2]; uv[i * 2 + 1] = pos[i * 3 + 1]; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); return geo;
}
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** كبسولة بنصفي قطر مختلفين؛ sz يفلطح العمق */
export function cap(x, y, z, a, b, ra, rb, sz = 1) {
  const az = a[2], pz = (z - az) / sz, bz = (b[2] - az) / sz, px = x - a[0], py = y - a[1], bx = b[0] - a[0], by = b[1] - a[1];
  const L = bx * bx + by * by + bz * bz, t = L ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / L)) : 0;
  return (Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t)) * Math.min(1, sz);
}
export function ell(x, y, z, c, r) {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.hypot(a, b, d);
  return (k - 1) * Math.min(r[0], r[1], r[2]);
}
export function paint(geo, fn) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const o = fn(p.getX(i), p.getY(i), p.getZ(i)); t.setRGB(o[0], o[1], o[2], THREE.SRGBColorSpace); c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}
