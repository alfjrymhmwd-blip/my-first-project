// تصادمات ثنائية الأبعاد مع مستطيلات مدارة ودوائر، وشبكة مسارات للمخلوقات
import { SITES, HALF } from './layout.js';
const CELL = 8, hash = new Map(), key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
export const colliders = [], floors = [];
export function addCollider(c) {
  c.c = Math.cos(c.ry || 0); c.s = Math.sin(c.ry || 0); c.y0 ??= -50; c.y1 ??= 50; c.on = true;
  const R = c.r ?? Math.hypot(c.hw, c.hd); c.R = R; colliders.push(c);
  for (let x = Math.floor((c.x - R - 1) / CELL); x <= Math.floor((c.x + R + 1) / CELL); x++) for (let z = Math.floor((c.z - R - 1) / CELL); z <= Math.floor((c.z + R + 1) / CELL); z++) {
    const k = x + ',' + z; if (!hash.has(k)) hash.set(k, []); hash.get(k).push(c);
  }
  return c;
}
export function resolve(p, r, y, h = 1.7) {
  let hit = false;
  for (const c of hash.get(key(p.x, p.z)) || []) {
    if (!c.on || y + h < c.y0 || y + .35 > c.y1) continue;
    const dx = p.x - c.x, dz = p.z - c.z;
    if (c.r !== undefined) { const d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; hit = true; } continue; }
    const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c, qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hd, Math.min(c.hd, lz));
    let ex = lx - qx, ez = lz - qz; const d = Math.hypot(ex, ez); if (d >= r) continue;
    let nx, nz;
    if (d > 1e-5) { nx = qx + ex / d * r; nz = qz + ez / d * r; }
    else { const ox = c.hw - Math.abs(lx), oz = c.hd - Math.abs(lz); nx = lx; nz = lz; if (ox < oz) nx = Math.sign(lx || 1) * (c.hw + r); else nz = Math.sign(lz || 1) * (c.hd + r); }
    p.x = c.x + nx * c.c + nz * c.s; p.z = c.z - nx * c.s + nz * c.c; hit = true;
  }
  return hit;
}
/** عدد الجدران بين نقطتين: يستخدم لكتم الصوت */
export function wallsBetween(ax, az, bx, bz) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.min(80, Math.ceil(L / .3)); let cnt = 0, last = null;
  for (let i = 1; i < n; i++) {
    const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
    for (const c of hash.get(key(x, z)) || []) {
      if (!c.on || c.r !== undefined || !c.wall || c === last) continue;
      const dx = x - c.x, dz = z - c.z; if (Math.abs(dx * c.c - dz * c.s) < c.hw && Math.abs(dx * c.s + dz * c.c) < c.hd) { cnt++; last = c; break; }
    }
    if (cnt > 2) break;
  }
  return cnt;
}
// ——— A* على شبكة مترين ———
const G = 2, W = HALF * 2 / G, blocked = new Uint8Array(W * W); const cx = v => Math.max(0, Math.min(W - 1, Math.floor((v + HALF) / G)));
export function blockRect(x, z, hw, hd, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), R = Math.hypot(hw, hd) + 2;
  for (let j = cx(z - R); j <= cx(z + R); j++) for (let i = cx(x - R); i <= cx(x + R); i++) {
    const dx = (i + .5) * G - HALF - x, dz = (j + .5) * G - HALF - z; if (Math.abs(dx * c - dz * s) < hw + .7 && Math.abs(dx * s + dz * c) < hd + .7) blocked[j * W + i] = 1;
  }
}
export function findPath(ax, az, bx, bz, limit = 5000) {
  const S = cx(az) * W + cx(ax), T = cx(bz) * W + cx(bx), tx = T % W, tz = T / W | 0; if (S === T) return [[bx, bz]];
  const g = new Map([[S, 0]]), from = new Map(), heap = [[0, S]], done = new Set(); let best = S, bh = 1e9;
  const push = e => { heap.push(e); let i = heap.length - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break;[heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return r; };
  while (heap.length && limit--) {
    const [, c] = pop(); if (done.has(c)) continue; done.add(c); const x = c % W, z = c / W | 0, h = Math.hypot(x - tx, z - tz); if (h < bh) { bh = h; best = c; } if (c === T) break;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue; const X = x + dx, Z = z + dz; if (X < 0 || Z < 0 || X >= W || Z >= W) continue; const k = Z * W + X; if (blocked[k] && k !== T) continue;
      if (dx && dz && (blocked[z * W + X] || blocked[Z * W + x])) continue;
      const ng = g.get(c) + (dx && dz ? 1.414 : 1); if (ng < (g.get(k) ?? 1e9)) { g.set(k, ng); from.set(k, c); push([ng + Math.hypot(X - tx, Z - tz), k]); }
    }
  }
  const out = []; let c = best; while (c !== S && c !== undefined) { out.push([(c % W + .5) * G - HALF, ((c / W | 0) + .5) * G - HALF]); c = from.get(c); }
  out.reverse(); if (best === T && out.length) out[out.length - 1] = [bx, bz]; return out;
}
