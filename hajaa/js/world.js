// بناء القرية والمعالم والمنجم
import * as THREE from 'three';
import { SITES, ROADS, HALF, STEP, N, GRID, heightAt, roadDist, riverX, WATER, mineDist, TUNNELS, MX, MZ } from './layout.js';
import { addCollider, blockRect, floors } from './physics.js';
import { surfaceNets, paint } from './sdf.js';
import { rng, fbm, noise, noise3, smooth, clamp, lerp, tick } from './util.js';

const V3 = THREE.Vector3, M4 = THREE.Matrix4;
export const M = {};
export function makeMaterials(T) {
  const s = (k, t, o) => { M[k] = new THREE.MeshStandardMaterial({ map: T[t].map, normalMap: T[t].normalMap, roughness: .93, ...o }); return M[k]; };
  s('plaster', 'plaster'); s('stone', 'stone'); s('wood', 'wood'); s('woodDark', 'wood', { color: 0x8a7a70 }); s('woodPale', 'wood', { color: 0xc9b8a0 });
  s('roof', 'roof'); s('rock', 'rock'); s('metal', 'metal', { roughness: .62, metalness: .45 }); s('bark', 'bark'); s('dirt', 'dirt');
  s('cloth', 'cloth', { color: 0x7d3b30 }); s('cloth2', 'cloth', { color: 0x8b8064 }); s('cloth3', 'cloth', { color: 0x3c4a55 }); s('paper', 'cloth', { color: 0xcabf9f, roughness: 1 });
  s('bronze', 'metal', { color: 0xd9a55a, metalness: .75, roughness: .42 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x090909, roughness: .9 });
  M.carPaint = new THREE.MeshStandardMaterial({ color: 0x5a1f1a, roughness: .38, metalness: .5 });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: .95 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x20282a, roughness: .12, metalness: .2, transparent: true, opacity: .42, depthWrite: false });
  M.enamel = new THREE.MeshStandardMaterial({ color: 0xbfc4bd, roughness: .35 });
}
const UVF = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];
let useed = 1;
export function boxGeo(w, h, d, grain) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dim = [w, h, d], o1 = (useed * .37) % 5, o2 = (useed++ * .73) % 5;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k; let U = uv.getX(i) * dim[UVF[f][0]], V = uv.getY(i) * dim[UVF[f][1]];
    if (grain && dim[UVF[f][0]] > dim[UVF[f][1]]) [U, V] = [V, U]; uv.setXY(i, U + o1, V + o2);
  }
  return g;
}
/** يجمع القطع حسب الخامة ليقل عدد أوامر الرسم */
export class Builder {
  constructor(x = 0, y = 0, z = 0, ry = 0) { this.x = x; this.y = y; this.z = z; this.ry = ry; this.root = new M4().makeRotationY(ry).setPosition(x, y, z); this.b = {}; }
  w(x, y, z) { return new V3(x, y, z).applyMatrix4(this.root); }
  add(mat, g, m) { const q = g.index ? g.toNonIndexed() : g; q.applyMatrix4(m); (this.b[mat] ??= []).push(q); return this; }
  box(mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(mat, boxGeo(w, h, d, mat.startsWith('wood')), new M4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); }
  cyl(mat, r1, r2, h, x, y, z, rx = 0, rz = 0, seg = 14) {
    const g = new THREE.CylinderGeometry(r1, r2, h, seg), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6 * Math.max(r1, r2), uv.getY(i) * Math.max(h, .3));
    return this.add(mat, g, new M4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z));
  }
  lathe(mat, pts, x, y, z, seg = 20) { return this.add(mat, new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), new M4().makeTranslation(x, y, z)); }
  solid(w, h, d, x, y, z, ry = 0, wall = false) { const p = this.w(x, y, z); return addCollider({ x: p.x, z: p.z, hw: w / 2, hd: d / 2, ry: this.ry + ry, y0: p.y - h / 2, y1: p.y + h / 2, wall }); }
  flush(parent, shadow = true) {
    const g = new THREE.Group(); g.applyMatrix4(this.root);
    for (const k in this.b) {
      const L = this.b[k]; let n = 0; for (const q of L) n += q.attributes.position.count; const out = new THREE.BufferGeometry();
      for (const [a, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const arr = new Float32Array(n * s); let o = 0; for (const q of L) { arr.set(q.attributes[a].array, o); o += q.attributes[a].array.length; } out.setAttribute(a, new THREE.BufferAttribute(arr, s)); }
      const m = new THREE.Mesh(out, M[k]); m.castShadow = shadow && k !== 'glass'; m.receiveShadow = true; g.add(m);
    }
    this.b = {}; parent.add(g); return g;
  }
}
export const houses = {}, doors = [], lampSpots = {}, lights = [], glowMats = [], spin = [];

function wall(B, mat, axis, pos, L, H, t, ops) {
  const put = (c, w, y0, y1) => { if (w < .01 || y1 - y0 < .01) return; axis === 'x' ? B.box(mat, w, y1 - y0, t, c, (y0 + y1) / 2, pos) : B.box(mat, t, y1 - y0, w, pos, (y0 + y1) / 2, c); };
  const col = (c, w) => { if (w > .05) axis === 'x' ? B.solid(w, H, t, c, H / 2, pos, 0, true) : B.solid(t, H, w, pos, H / 2, c, 0, true); };
  let x = -L / 2; ops = [...ops].sort((a, b) => a.c - b.c);
  for (const o of ops) { const a = o.c - o.w / 2, b = o.c + o.w / 2; put((x + a) / 2, a - x, 0, H); put(o.c, o.w, 0, o.y0); put(o.c, o.w, o.y1, H); if (o.y0 > 0) col(o.c, o.w); col((x + a) / 2, a - x); x = b; }
  put((x + L / 2) / 2, L / 2 - x, 0, H); col((x + L / 2) / 2, L / 2 - x);
}
function windowAt(B, axis, pos, o, out, ruin, r, glow) {
  const cy = (o.y0 + o.y1) / 2, h = o.y1 - o.y0, f = .07, bx = (mat, w, hh, d, a, y, n) => axis === 'x' ? B.box(mat, w, hh, d, o.c + a, y, pos + n * out) : B.box(mat, d, hh, w, pos + n * out, y, o.c + a);
  for (const s of [-1, 1]) { bx('woodDark', f, h, .16, s * (o.w / 2 - f / 2), cy, 0); bx('woodDark', o.w, f, .16, 0, cy + s * (h / 2 - f / 2), 0); }
  bx('woodDark', .035, h, .05, 0, cy, 0); bx('woodDark', o.w, .035, .05, 0, cy + .12, 0); bx('stone', o.w + .3, .1, .46, 0, o.y0 - .05, .06); bx('woodDark', o.w + .4, .16, .38, 0, o.y1 + .08, .02);
  if (ruin && r() < .6) { for (let i = 0; i < 3; i++) { const a = (r() - .5) * .3, y = o.y0 + .2 + i * h / 3; axis === 'x' ? B.box('woodPale', o.w + .35, .15, .03, o.c, y, pos + .19 * out, 0, 0, a) : B.box('woodPale', .03, .15, o.w + .35, pos + .19 * out, y, o.c, a); } }
  else { bx('glass', o.w - .1, h - .1, .012, 0, cy, 0); for (const s of [-1, 1]) if (!ruin || r() < .6) bx('woodPale', o.w / 2, h, .04, s * (o.w * .77), cy, .2); }
  if (glow) { const g = new THREE.PlaneGeometry(o.w - .16, h - .16), m = new THREE.Mesh(g, glow); const p = axis === 'x' ? B.w(o.c, cy, pos + .03 * out) : B.w(pos + .03 * out, cy, o.c); m.position.copy(p); m.rotation.y = B.ry + (axis === 'x' ? (out > 0 ? 0 : Math.PI) : out * Math.PI / 2); return m; }
}
export function furniture(B) {
  const F = {
    bed(x, z, ry = 0, mat = 'cloth') {
      const c = Math.cos(ry), s = Math.sin(ry), b = (m, w, h, d, a, y, e) => B.box(m, w, h, d, x + a * c + e * s, y, z - a * s + e * c, 0, ry);
      for (const i of [-1, 1]) { b('woodDark', .08, .34, 2, i * .5, .32, 0); for (const e of [-1, 1]) b('woodDark', .09, e < 0 ? 1.1 : .7, .09, i * .5, e < 0 ? .55 : .35, e); }
      b('woodDark', 1, .5, .05, 0, .75, -1); b('woodDark', 1, .3, .05, 0, .42, 1); b('cloth2', .94, .2, 1.92, 0, .46, 0); b(mat, 1.02, .07, 1.3, 0, .58, .3); b(mat, .04, .3, 1.3, .52, .45, .3); b('paper', .6, .13, .36, 0, .62, -.72); B.solid(1.1, 1, 2.1, x, .5, z, ry);
    },
    table(x, z, w = 1.3, d = .75, ry = 0) { const c = Math.cos(ry), s = Math.sin(ry); B.box('wood', w, .05, d, x, .76, z, 0, ry); for (const i of [-1, 1]) for (const j of [-1, 1]) { const a = i * (w / 2 - .07), e = j * (d / 2 - .07); B.box('woodDark', .07, .74, .07, x + a * c + e * s, .37, z - a * s + e * c, 0, ry); } B.solid(w, .8, d, x, .4, z, ry); },
    chair(x, z, ry = 0) { const c = Math.cos(ry), s = Math.sin(ry), b = (m, w, h, d, a, y, e) => B.box(m, w, h, d, x + a * c + e * s, y, z - a * s + e * c, 0, ry); b('wood', .42, .04, .42, 0, .45, 0); for (const i of [-1, 1]) { b('woodDark', .045, .45, .045, i * .18, .22, .18); b('woodDark', .045, .95, .045, i * .18, .47, -.18); } for (const y of [.65, .8, .92]) b('wood', .36, .06, .025, 0, y, -.18); },
    shelf(x, z, ry, r) { const c = Math.cos(ry), s = Math.sin(ry), b = (m, w, h, d, a, y, e) => B.box(m, w, h, d, x + a * c + e * s, y, z - a * s + e * c, 0, ry); for (const i of [-1, 1]) b('woodDark', .05, 1.9, .34, i * .6, .95, 0); for (let i = 0; i < 5; i++) { const y = .1 + i * .44; b('wood', 1.2, .035, .34, 0, y, 0); if (i < 4) for (let k = 0; k < 6; k++) { const a = -.5 + k * .19 + r() * .05, q = r(); if (q < .35) B.cyl(q < .15 ? 'enamel' : 'metal', .055, .06, .15 + r() * .1, x + a * c, y + .11, z - a * s, 0, 0, 10); else if (q < .8) b(['cloth', 'cloth3', 'paper', 'cloth2'][r() * 4 | 0], .05 + r() * .06, .2 + r() * .1, .2, a, y + .14, 0); } } B.solid(1.25, 2, .36, x, 1, z, ry); },
    stove(x, z) { B.box('metal', .7, .75, .55, x, .5, z); B.box('black', .34, .25, .02, x, .5, z + .28); for (const i of [-1, 1]) for (const j of [-1, 1]) B.box('metal', .05, .14, .05, x + i * .3, .07, z + j * .22); B.cyl('metal', .075, .075, 2.1, x, 1.9, z - .12); B.cyl('metal', .13, .11, .16, x + .14, .96, z + .05); B.solid(.7, 1, .55, x, .5, z); },
    chest(x, z, ry = 0) { B.box('wood', .9, .42, .5, x, .21, z, 0, ry); B.box('woodDark', .94, .1, .54, x, .47, z, 0, ry); B.solid(.9, .5, .5, x, .25, z, ry); },
    crate(x, z, s = .6, y = 0, ry = 0) { B.box('wood', s, s, s, x, y + s / 2, z, 0, ry); const c = Math.cos(ry), q = Math.sin(ry); for (const i of [-1, 1]) for (const j of [-1, 1]) { const a = i * s / 2, e = j * s / 2; B.box('woodDark', .06, s + .03, .06, x + a * c + e * q, y + s / 2, z - a * q + e * c, 0, ry); } B.solid(s, s, s, x, y + s / 2, z, ry); },
    barrel(x, z) { B.lathe('wood', [[0, 0], [.27, 0], [.32, .22], [.34, .42], [.32, .64], [.27, .84], [.25, .84], [.24, .78], [0, .78]], x, 0, z); for (const y of [.12, .3, .56, .73]) B.cyl('metal', .335 - Math.abs(y - .42) * .1, .335 - Math.abs(y - .42) * .1, .04, x, y, z, 0, 0, 20); const p = B.w(x, 0, z); addCollider({ x: p.x, z: p.z, r: .34, y0: p.y, y1: p.y + .85 }); },
    rug(x, z, w, d, m = 'cloth') { B.box(m, w, .02, d, x, .03, z); B.box('cloth2', w - .3, .022, d - .3, x, .031, z); B.box(m, w - .5, .024, d - .5, x, .032, z); },
  };
  return F;
}
function blueLamp(scene, B, x, y, z, id) {
  B.cyl('bronze', .11, .14, .05, x, y + .025, z); B.cyl('bronze', .03, .05, .12, x, y + .1, z); B.lathe('bronze', [[0, 0], [.09, .02], [.1, .07], [.05, .12], [0, .12]], x, y + .14, z); B.cyl('bronze', .035, .05, .05, x, y + .5, z);
  B.lathe('glass', [[.05, 0], [.085, .06], [.08, .14], [.045, .22]], x, y + .26, z);
  const p = B.w(x, y + .36, z), flame = new THREE.Mesh(new THREE.SphereGeometry(.03, 10, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, 1.7, 5) })); flame.scale.y = 2; flame.position.copy(p); flame.visible = false; scene.add(flame);
  lampSpots[id] = { id, pos: p, flame, lit: false }; lights.push({ pos: p, color: 0x5fa8ff, int: 9, dist: 13, on: () => lampSpots[id].lit, flick: 1 });
}
function door(scene, B, x, z, ry, w, h, id, open = 0) {
  const g = new THREE.Group(), D = new Builder(); D.box('woodPale', w, h, .06, w / 2, h / 2, 0); for (const y of [.35, h / 2, h - .3]) D.box('woodDark', w - .04, .13, .1, w / 2, y, 0); D.box('woodDark', .1, h * .72, .09, w / 2, h / 2, 0, 0, 0, .42); D.cyl('metal', .022, .022, .16, w - .1, h * .5, 0, Math.PI / 2); D.box('metal', .3, .04, .115, .15, .35, 0); D.box('metal', .3, .04, .115, .15, h - .3, 0); D.flush(g);
  const p = B.w(x, 0, z); g.position.copy(p); const base = B.ry + ry; scene.add(g); const c = Math.cos(base), s = Math.sin(base), mid = new V3(p.x + c * w / 2, p.y + 1, p.z - s * w / 2);
  const col = addCollider({ x: mid.x, z: mid.z, hw: w / 2, hd: .06, ry: base, y0: p.y, y1: p.y + h, wall: true });
  const d = { id, g, base, col, pos: mid, open, a: open, n: new V3(Math.sin(base), 0, Math.cos(base)), locked: false }; g.rotation.y = base - open * 1.75; col.on = open < .5; doors.push(d); return d;
}
function house(scene, id, o) {
  const s = SITES[id], w = o.w || 7.4, d = o.d || 5.8, H = 2.75, t = .34, B = new Builder(s.x, s.h + .12, s.z, s.ry), r = rng(o.seed), F = furniture(B), dc = o.dc ?? .9, ruin = o.ruin;
  const glow = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }); glowMats.push({ id, m: glow });
  const win = (c, ww = .95) => ({ c, w: ww, y0: .95, y1: 2.05 }), mat = o.mat || 'plaster';
  B.box('stone', w + .5, 1.2, d + .5, 0, -.6, 0); B.box('wood', w - .3, .03, d - .3, 0, .005, 0); B.box('stone', 1.7, .14, .9, dc, -.12, d / 2 + .6);
  const fw = [win(-w / 2 + 1.5)], bw = o.big ? [win(-3), win(0), win(3)] : [win(.8)], sw = [win(.2)];
  wall(B, mat, 'x', d / 2, w, H, t, [{ c: dc, w: 1.06, y0: 0, y1: 2.12 }, ...fw]); wall(B, mat, 'x', -d / 2, w, H, t, bw); wall(B, mat, 'z', w / 2, d - t, H, t, sw); wall(B, mat, 'z', -w / 2, d - t, H, t, o.blind ? [] : sw);
  for (const q of fw) { const m = windowAt(B, 'x', d / 2, q, 1, ruin, r, glow); m && scene.add(m); } for (const q of bw) { const m = windowAt(B, 'x', -d / 2, q, -1, ruin, r, glow); m && scene.add(m); }
  for (const q of sw) { let m = windowAt(B, 'z', w / 2, q, 1, ruin, r, glow); m && scene.add(m); if (!o.blind) { m = windowAt(B, 'z', -w / 2, q, -1, ruin, r, glow); m && scene.add(m); } }
  // حجارة الزوايا وقاعدة الجدار
  if (mat !== 'stone') for (const i of [-1, 1]) for (const j of [-1, 1]) for (let k = 0; k < 7; k++) B.box('stone', k % 2 ? .62 : .42, .37, k % 2 ? .42 : .62, i * (w / 2 - .06), .2 + k * .385, j * (d / 2 - .06), 0, (r() - .5) * .05);
  B.box('stone', w + .46, .3, .1, 0, .1, -d / 2 - .19); for (const i of [-1, 1]) B.box('stone', .1, .3, d + .4, i * (w / 2 + .19), .1, 0);
  for (const i of [-1, 1]) B.box('woodDark', .13, 2.2, .44, dc + i * .59, 1.08, d / 2); B.box('woodDark', 1.5, .2, .46, dc, 2.2, d / 2);
  // السقف
  const ov = .5, rise = o.rise || 1.75, run = d / 2 + ov, L = Math.hypot(run, rise), a = Math.atan2(rise, run), top = H + rise;
  for (const j of [-1, 1]) { const g = boxGeo(w + 1, .1, L + .06); const uv = g.attributes.uv; B.add('roof', g, new M4().makeRotationX(j * a).setPosition(0, H + rise / 2 - ov * rise / run * .5 + .14, j * run / 2)); for (let k = 0; k < 9; k++) B.box('woodDark', .09, .12, L, -w / 2 - .3 + k * (w + .6) / 8, H + rise / 2 - ov * rise / run * .5 + .03, j * run / 2, j * a); B.box('woodDark', w + 1.04, .16, .05, 0, H - ov * rise / run + .12, j * run); }
  B.box('woodDark', w + 1.1, .16, .2, 0, top + .1 - ov * rise / run * .3, 0);
  for (const i of [-1, 1]) { const sh = new THREE.Shape([new THREE.Vector2(-d / 2 - .17, 0), new THREE.Vector2(d / 2 + .17, 0), new THREE.Vector2(0, rise - .12)]), g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); B.add(mat, g, new M4().makeRotationY(Math.PI / 2).setPosition(i > 0 ? w / 2 - t / 2 : -w / 2 - t / 2, H, 0)); B.box('woodDark', .5, .1, .1, i * (w / 2 + .25), H + .5, 0); }
  B.box('woodDark', w, .05, d, 0, H + .02, 0); for (let k = 0; k < 6; k++) B.box('woodDark', .16, .2, d - .2, -w / 2 + .7 + k * (w - 1.4) / 5, H - .1, 0);
  if (!o.noChim) { B.box('stone', .75, 2.4, .75, -w / 2 + 1.1, H + 1.4, -d / 4); B.box('stone', .92, .14, .92, -w / 2 + 1.1, H + 2.6, -d / 4); }
  const D = door(scene, B, dc - .5, d / 2 + .02, 0, 1, 2.08, id, ruin ? .75 : 0);
  // مدخل + أغراض خارجية
  if (r() < .8) F.barrel(w / 2 - .5, d / 2 + .75); if (r() < .7) F.crate(-w / 2 + .5, d / 2 + .8, .6, 0, .3); if (r() < .6) for (let i = 0; i < 16; i++) B.cyl('bark', .07 + r() * .04, .08, .5, -w / 2 - .55, .1 + (i / 4 | 0) * .17, -1.2 + (i % 4) * .19 + ((i / 4 | 0) % 2) * .09, 0, Math.PI / 2, 8);
  o.in(F, B, r);
  if (ruin) for (let i = 0; i < 14; i++) B.box(r() < .5 ? 'woodPale' : 'stone', .1 + r() * .5, .04 + r() * .1, .08 + r() * .15, (r() - .5) * (w - 1.2), .06, (r() - .5) * (d - 1.2), r() * .3, r() * 3, r() * .2);
  B.flush(scene); blockRect(s.x, s.z, w / 2, d / 2, s.ry);
  houses[id] = { id, x: s.x, z: s.z, y: s.h + .14, ry: s.ry, hw: w / 2, hd: d / 2, door: D, c: Math.cos(s.ry), s: Math.sin(s.ry), out: B.w(dc, 0, d / 2 + 1.5), inn: B.w(dc, 0, d / 2 - 1), w: (x, y, z) => B.w(x, y, z) };
  floors.push({ x: s.x, z: s.z, hw: w / 2 + .25, hd: d / 2 + .25, c: Math.cos(s.ry), s: Math.sin(s.ry), y: s.h + .14 });
  const st = B.w(dc, 0, d / 2 + .6); floors.push({ x: st.x, z: st.z, hw: .85, hd: .45, c: Math.cos(s.ry), s: Math.sin(s.ry), y: s.h + .07 });
}
export const houseAt = (x, z, pad = 0) => { for (const k in houses) { const h = houses[k], dx = x - h.x, dz = z - h.z; if (Math.abs(dx * h.c - dz * h.s) < h.hw + pad && Math.abs(dx * h.s + dz * h.c) < h.hd + pad) return h; } return null; };

export function buildTerrain(scene, T) {
  const S = 512, mask = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = (i + .5) / S * HALF * 2 - HALF, z = (j + .5) / S * HALF * 2 - HALF, k = (j * S + i) * 4, n = fbm(x * .22, z * .22, 3) - .5;
    let d = smooth(1.1, -1, roadDist(x, z) + n * 2.6), g = 1; const sq = smooth(17, 11, Math.hypot(x, z) + n * 9); d = Math.max(d, sq);
    for (const id in SITES) { const s = SITES[id]; if (s.ry === undefined) continue; const q = Math.hypot(x - s.x, z - s.z); d = Math.max(d, smooth(s.r * .85, s.r * .5, q + n * 4) * .85); if (q < s.r * .5) g = 0; }
    const sl = Math.hypot(heightAt(x + 1.5, z) - heightAt(x - 1.5, z), heightAt(x, z + 1.5) - heightAt(x, z - 1.5)) / 3, R = smooth(.75, 1.15, sl + n * .4), w = smooth(8, 4, Math.abs(x - riverX(z))); d = Math.max(d, w);
    mask[k] = d * 255; mask[k + 1] = clamp(g * (1 - d * 1.15) * (1 - R) * (.35 + fbm(x * .05 + 7, z * .05, 3) * 1.1)) * 255; mask[k + 2] = R * 255; mask[k + 3] = w * 255;
  }
  const mt = new THREE.DataTexture(mask, S, S, THREE.RGBAFormat); mt.magFilter = mt.minFilter = THREE.LinearFilter; mt.needsUpdate = true;
  const g = new THREE.PlaneGeometry(HALF * 2, HALF * 2, N - 1, N - 1); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, GRID[i]); g.computeVertexNormals();
  const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  const m = new THREE.MeshStandardMaterial({ map: T.grass.map, normalMap: T.grass.normalMap, roughness: .97 }), U = { uMask: { value: mt }, uD: { value: T.dirt.map }, uDn: { value: T.dirt.normalMap }, uR: { value: T.rock.map }, uRn: { value: T.rock.normalMap }, uWet: { value: 0 } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vWn=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW;varying vec3 vWn;uniform sampler2D uMask,uD,uDn,uR,uRn;uniform float uWet;vec4 mk;float kd,kr;vec3 tb;
vec4 tri(sampler2D t){return texture2D(t,vW.zy*.16)*tb.x+texture2D(t,vW.xz*.16)*tb.y+texture2D(t,vW.xy*.16)*tb.z;}`)
      .replace('#include <map_fragment>', `mk=texture2D(uMask,vW.xz/${(HALF * 2).toFixed(1)}+.5);tb=pow(abs(normalize(vWn)),vec3(4.));tb/=tb.x+tb.y+tb.z;
vec3 cg=texture2D(map,vMapUv).rgb;cg=mix(cg,texture2D(map,vMapUv*.21+.3).rgb,.45);vec3 cd=texture2D(uD,vMapUv).rgb;cd=mix(cd,texture2D(uD,vMapUv*.27).rgb,.4);vec3 cr=tri(uR).rgb;
float hg=dot(cg,vec3(1.6));kd=smoothstep(.32,.68,mk.r+(.35-hg)*.35);kr=smoothstep(.3,.7,mk.b);
vec3 c=mix(mix(cg,cd,kd),cr,kr);float mac=texture2D(map,vW.xz*.011).g;c*=.62+mac*2.6;c*=mix(1.,.5,max(uWet*.7,mk.a));diffuseColor.rgb*=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.34,max(uWet*(.45+.5*kd),mk.a*.8));')
      .replace('#include <normal_fragment_maps>', `vec3 mapN=mix(mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(uDn,vNormalMapUv).xyz,kd),tri(uRn).xyz,kr)*2.-1.;mapN.xy*=1.+kr*.7;normal=normalize(tbn*mapN);`);
  };
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; scene.add(mesh); return { mesh, mask: mt, U, data: mask, S };
}
export function buildRiver(scene, T, time) {
  const pos = [], uv = [], idx = []; let n = 0;
  for (let z = -190; z <= 190; z += 3) { for (const s of [-1, 1]) { pos.push(riverX(z) + s * 9, WATER, z); uv.push(s * 9, z); } if (n) idx.push(n * 2 - 2, n * 2, n * 2 - 1, n * 2 - 1, n * 2, n * 2 + 1); n++; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: 0x1b2a28, roughness: .1, metalness: .1, normalMap: T.rock.normalMap, transparent: true, opacity: .86 });
  m.onBeforeCompile = s => { s.uniforms.uT = time; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <normal_fragment_maps>', 'vec3 a=texture2D(normalMap,vNormalMapUv*1.3+vec2(.02,.11)*uT).xyz+texture2D(normalMap,vNormalMapUv*2.1+vec2(-.03,.17)*uT).xyz-1.;a.xy*=.35;normal=normalize(tbn*a);'); };
  const w = new THREE.Mesh(g, m); w.receiveShadow = true; scene.add(w);
}
export async function buildWorld(scene, T) {
  const std = (F, B, r) => { F.stove(-2.9, -2.2); F.rug(0, .4, 2.4, 1.7); };
  house(scene, 'guest', { seed: 5, in(F, B, r) { std(F, B, r); F.bed(2.8, -1.6); F.table(-1.9, .9, 1.2, .8); F.chair(-1.9, .1); F.shelf(-.7, -2.5, 0, r); F.chest(2.9, .6, Math.PI / 2); blueLamp(scene, B, -1.9, .785, .9, 'guest'); } });
  await tick();
  house(scene, 'umm', { seed: 9, mat: 'stone', in(F, B, r) { std(F, B, r); F.bed(2.8, -1.6, 0, 'cloth3'); F.table(-1.6, .7, 1.5, .85); F.chair(-1.6, -.1); F.chair(-1.6, 1.5, Math.PI); F.shelf(-.7, -2.5, 0, r); F.shelf(.7, -2.5, 0, r); blueLamp(scene, B, -1.2, .785, .7, 'umm'); } });
  house(scene, 'jabir', { seed: 21, in(F, B, r) {
    F.stove(-2.9, -2.2); F.bed(2.8, -1.6, 0, 'cloth2'); F.table(-1, -2.1, 2.1, .8); F.chair(-1, -1.35, Math.PI); F.shelf(2.9, 1.2, -Math.PI / 2, r);
    B.box('metal', .62, .4, .34, -1, .985, -2.2); B.box('enamel', .24, .16, .02, -1.13, 1.02, -2.02); for (const x of [-.85, -.76]) B.cyl('black', .025, .025, .04, x, .93, -2.02, Math.PI / 2); B.box('metal', .36, .3, .3, -.4, .935, -2.2); B.box('metal', .3, .16, .3, -1.6, .87, -2.15); for (let i = 0; i < 7; i++) B.box('black', .11, .02, .07, -1.8 + r() * .3, .8 + i * .02, -1.85, 0, r()); B.cyl('metal', .02, .03, 6, 3.3, 5, -2, 0, 0, 6);
    blueLamp(scene, B, -.1, .785, -2, 'jabir'); } });
  await tick();
  house(scene, 'nouf', { seed: 33, mat: 'stone', in(F, B, r) { F.stove(-2.9, -2.2); F.bed(2.8, -1.6, 0, 'cloth3'); F.table(-1.4, .6, 1.9, 1); F.shelf(-.7, -2.5, 0, r); F.shelf(.6, -2.5, 0, r); for (let i = 0; i < 9; i++) B.box('paper', .3, .004, .22, -2 + r() * 1.2, .79 + i * .002, .3 + r() * .6, 0, r() * 3); for (let i = 0; i < 8; i++) B.box('paper', .015, .3, .24, -3.51, 1.2 + r() * .8, 1 + r() * 1.3, r() * .2); blueLamp(scene, B, -.7, .785, .7, 'nouf'); } });
  house(scene, 'derA', { seed: 41, ruin: 1, in(F, B, r) { F.table(-1.5, -1.6); F.chair(-.4, .4, 1); F.bed(2.8, -1.6, 0, 'cloth2'); } });
  await tick();
  house(scene, 'derB', { seed: 52, ruin: 1, mat: 'stone', in(F, B, r) { F.stove(-2.9, -2.2); F.shelf(-.7, -2.5, 0, r); F.table(1.9, -1.4, 1.2, .8, .4); } });
  house(scene, 'derC', { seed: 63, ruin: 1, in(F, B, r) { F.shelf(-.7, -2.5, 0, r); F.chest(2.8, -1.4); F.crate(-2.9, 0); F.crate(-2.8, .8, .5, 0, .4); } });
  house(scene, 'derD', { seed: 74, ruin: 1, mat: 'stone', in(F, B, r) { F.bed(-2.8, -1.6); F.bed(2.8, -1.6, 0, 'cloth3'); F.table(0, -1.8); } });
  await tick();
  house(scene, 'school', { seed: 85, ruin: 1, w: 12.5, d: 7.6, big: 1, dc: 3.6, rise: 2.1, in(F, B, r) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const x = -2.6 + i * 1.75, z = -1.7 + j * 2.1, a = Math.PI / 2 + (r() - .5) * .5; B.box('wood', .5, .04, 1, x, .7, z, 0, a - Math.PI / 2); for (const k of [-1, 1]) B.box('metal', .4, .7, .04, x, .35, z + k * .42, 0, a - Math.PI / 2); F.chair(x + .65, z, -a); B.solid(.5, .7, 1, x, .35, z); }
    B.box('black', .05, 1.2, 3.2, -6.02, 1.6, -1.2); B.box('woodDark', .08, 1.32, .08, -6, 1.6, .44); B.box('woodDark', .08, 1.32, .08, -6, 1.6, -2.84); F.table(-4.7, -1.2, .8, 1.7); F.shelf(5.9, -1.6, -Math.PI / 2, r); } });
  await tick();
  house(scene, 'mill', { seed: 96, ruin: 1, mat: 'stone', w: 7.4, rise: 2.4, blind: 1, in(F, B, r) { B.cyl('rock', .9, .9, .32, -1.6, .5, -.8, 0, 0, 26); B.cyl('rock', .85, .88, .3, -1.6, .83, -.8, .03, 0, 26); B.cyl('woodDark', .1, .1, 2.4, -1.6, 1.7, -.8); B.solid(1.8, 1, 1.8, -1.6, .5, -.8); for (let i = 0; i < 5; i++) B.lathe('paper', [[0, 0], [.26, .02], [.3, .25], [.24, .55], [.08, .66], [.12, .74], [0, .74]], 2.7 + r() * .4, 0, -2 + i * .62, 10); F.crate(1.2, -2.2); } });
  { // عجلة الماء
    const s = SITES.mill, B = new Builder(), g = new THREE.Group(); for (const x of [-.5, .5]) { for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; B.box('woodDark', .08, .22, 1.02, x, Math.sin(a) * 2.4, Math.cos(a) * 2.4, -a - Math.PI / 2 + Math.PI / 2 + Math.PI / 2); } for (let i = 0; i < 4; i++) B.box('woodDark', .09, 4.8, .14, x, 0, 0, i * Math.PI / 4); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; B.box('wood', 1, .04, .55, 0, Math.sin(a) * 2.3, Math.cos(a) * 2.3, -a); } B.cyl('metal', .11, .11, 2, 0, 0, 0, 0, Math.PI / 2); B.flush(g); g.position.set(s.x - 4.9, s.h + .7, s.z); scene.add(g); spin.push(g);
  }
  await tick();
  buildTower(scene); buildWatch(scene); buildGraves(scene); buildPump(scene); buildCar(scene); buildPortals(scene); buildProps(scene); await tick(); return buildMine(scene, T);
}
export const special = { columns: {} };
function buildTower(scene) {
  const s = SITES.tower, B = new Builder(s.x, s.h, s.z, 0), H = 9; // برج حجري مفتوح القمة
  wall(B, 'stone', 'x', 1.9, 4.2, H, .5, [{ c: 0, w: 1.3, y0: 0, y1: 2.4 }]); wall(B, 'stone', 'x', -1.9, 4.2, H, .5, []); wall(B, 'stone', 'z', 1.9, 3.4, H, .5, [{ c: 0, w: .3, y0: 5, y1: 6.2 }]); wall(B, 'stone', 'z', -1.9, 3.4, H, .5, [{ c: 0, w: .3, y0: 5, y1: 6.2 }]);
  B.box('stone', 4.8, .3, 4.8, 0, H + .1, 0); for (const i of [-1, 1]) for (const j of [-1, 1]) { B.box('stone', .62, 2.6, .62, i * 1.75, H + 1.5, j * 1.75); } for (const i of [-1, 1]) { B.box('stone', 4.3, .5, .6, 0, H + 3, i * 1.75); B.box('stone', .6, .5, 4.3, i * 1.75, H + 3, 0); B.box('stone', 3, .7, .2, 0, H + .55, i * 1.95); }
  B.box('stone', 4.8, .22, 4.8, 0, H + 3.35, 0); const cone = new THREE.ConeGeometry(3.4, 2.7, 4, 1); cone.rotateY(Math.PI / 4); const uv = cone.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 16, uv.getY(i) * 3.6); B.add('roof', cone, new M4().makeTranslation(0, H + 4.8, 0)); B.box('woodDark', .24, .24, 3.6, 0, H + 2.7, 0); B.box('stone', 4.8, .2, 4.8, 0, .02, 0);
  B.flush(scene); const bell = new THREE.Group(), C = new Builder(); C.lathe('bronze', [[0, 0], [.18, -.02], [.3, -.1], [.36, -.35], [.42, -.75], [.6, -1.02], [.68, -1.12], [.64, -1.13], [.5, -.95], [.36, -.7], [.3, -.3], [0, -.1]], 0, 0, 0, 32); C.cyl('metal', .03, .03, .9, 0, -.6, 0); C.flush(bell); bell.position.set(s.x, s.h + H + 2.6, s.z); scene.add(bell); special.bell = bell;
  const rope = new Builder(s.x, s.h, s.z); rope.cyl('cloth2', .02, .024, H + 1, .1, H / 2 + 1.5, 0, 0, 0, 6); rope.cyl('cloth2', .05, .05, .16, .1, 1, 0, 0, 0, 8); rope.flush(scene); special.rope = new V3(s.x, s.h + 1.2, s.z); floors.push({ x: s.x, z: s.z, hw: 2.4, hd: 2.4, c: 1, s: 0, y: s.h + .12 }); blockRect(s.x, s.z, 2.2, 2.2, 0);
}
function column(scene, id, x, z) { // عمود رنّان من البرونز الأسود
  const y = heightAt(x, z), B = new Builder(x, y, z); B.cyl('rock', .75, .9, .5, 0, .15, 0, 0, 0, 9); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, h = 2.1 + (i * 37 % 5) * .16; B.cyl('bronze', .07, .09, h, Math.cos(a) * .32, .4 + h / 2, Math.sin(a) * .32, Math.sin(a) * .05, -Math.cos(a) * .05, 12); } B.cyl('metal', .4, .4, .07, 0, 1.2, 0, 0, 0, 18); B.flush(scene); addCollider({ x, z, r: .7, y0: y, y1: y + 2.4 });
  const glow = new THREE.Mesh(new THREE.TorusGeometry(.42, .02, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, 1.6, 4.5) })); glow.rotation.x = Math.PI / 2; glow.position.set(x, y + 1.27, z); glow.visible = false; scene.add(glow);
  const c = { id, pos: new V3(x, y + 1.3, z), glow, on: false }; special.columns[id] = c; lights.push({ pos: new V3(x, y + 1.6, z), color: 0x5fa8ff, int: 12, dist: 14, on: () => c.on, flick: 1 });
}
function buildWatch(scene) {
  const s = SITES.watch, B = new Builder(s.x, s.h, s.z, s.ry), H = 7.5; for (const i of [-1, 1]) for (const j of [-1, 1]) { B.box('woodDark', .2, H + 2.6, .2, i * 1.5, H / 2 + 1.2, j * 1.5); B.solid(.24, 3, .24, i * 1.5, 1.5, j * 1.5); }
  for (let k = 0; k < 3; k++) for (const i of [-1, 1]) { const y = 1.3 + k * 2.4, a = Math.atan2(2.2, 3); B.box('wood', .07, .14, 3.7, i * 1.5, y, 0, a * (k % 2 ? 1 : -1)); B.box('wood', 3.7, .14, .07, 0, y, i * 1.5, 0, 0, a * (k % 2 ? 1 : -1)); }
  B.box('wood', 3.6, .1, 3.6, 0, H, 0); for (const i of [-1, 1]) { B.box('wood', 3.4, .12, .06, 0, H + 1, i * 1.55); B.box('wood', 3.4, .12, .06, 0, H + .55, i * 1.55); B.box('wood', .06, .12, 3.2, i * 1.55, H + 1, 0); B.box('wood', .06, .12, 3.2, i * 1.55, H + .55, 0); B.solid(3.4, 1.4, .1, 0, H + .7, i * 1.6); B.solid(.1, 1.4, 3.4, i * 1.6, H + .7, 0); B.box('roof', 4.4, .08, 2.5, 0, H + 2.95, i * 1.05, i * .5); }
  for (const i of [-1, 1]) B.box('wood', .07, H + .9, .07, i * .25 + .8, H / 2 + .4, 1.72); for (let k = 0; k < 24; k++) B.box('wood', .5, .04, .05, .8, .3 + k * .32, 1.72); B.box('wood', .8, .5, .5, -1, H + .3, -1); B.flush(scene);
  floors.push({ x: s.x, z: s.z, hw: 1.8, hd: 1.8, c: Math.cos(s.ry), s: Math.sin(s.ry), y: s.h + H + .05 }); special.watch = { base: B.w(.8, 1, 2.1), top: B.w(.6, H + .1, .9), desk: B.w(-1, H + .65, -1), exit: B.w(.8, 0, 2.6) };
  const c = B.w(-5.2, 0, 1.5); column(scene, 'watch', c.x, c.z);
}
function buildGraves(scene) {
  const s = SITES.graves, r = rng(17), B = new Builder(s.x, s.h, s.z, .3); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { if (i === 2 && j === 2) continue; const x = -8.4 + i * 4 + r() * .8, z = -8 + j * 3.6 + r() * .6, q = (r() - .5) * .25; B.box('rock', .42 + r() * .16, .75 + r() * .35, .14, x, .3, z - 1, q * .7, q, q * .6); B.box('rock', .3, .4, .1, x, .12, z + 1, 0, q, q); const g = new THREE.SphereGeometry(1, 14, 8); B.add('dirt', g, new M4().makeScale(.5, .2, 1.05).setPosition(x, 0, z)); }
  for (const i of [-1, 1]) { for (let k = 0; k < 16; k++) { B.box('stone', 1.4, .8 + r() * .35, .5, -11.2 + k * 1.5, .35, i * 11.5, 0, (r() - .5) * .1); if (Math.abs(k - 7.5) > 1.2 || i < 0) B.box('stone', .5, .8 + r() * .35, 1.4, i * 11.8, .35, -11.2 + k * 1.5, 0, (r() - .5) * .1); } B.solid(23.6, 1.1, .5, 0, .5, i * 11.5); }
  B.solid(.5, 1.1, 23.6, 11.8, .5, 0); B.solid(.5, 1.1, 10, -11.8, .5, -6.8); B.solid(.5, 1.1, 10, -11.8, .5, 6.8); for (let k = 0; k < 2; k++) B.box('stone', .7, 1.7, .7, -11.8, .85, -1.7 + k * 3.4);
  for (let k = 6; k < 10; k++) if (Math.abs(k - 7.5) > 1.2) B.box('stone', .5, 1, 1.4, -11.8, .35, -11.2 + k * 1.5); for (let k = 0; k < 6; k++) { B.box('stone', .5, 1, 1.4, -11.8, .35, -11 + k * 1.5); B.box('stone', .5, 1, 1.4, -11.8, .35, 11 - k * 1.5); } B.flush(scene); column(scene, 'graves', s.x, s.z); const m = SITES.mill; column(scene, 'mill', m.x + 7.5, m.z - 6.5);
}
function buildPump(scene) {
  const s = SITES.pump, B = new Builder(s.x, s.h, s.z, s.ry), F = furniture(B); for (const x of [-2, 2]) { B.box('metal', .2, 3.4, .2, x, 1.7, 2.6); B.solid(.2, 3, .2, x, 1.5, 2.6); } B.box('metal', 6.4, .28, 4.2, 0, 3.45, 2.6, .03); B.box('stone', 5, .2, 1.3, 0, .05, 2.6);
  B.box('enamel', .62, 1.5, .46, 0, .9, 2.6); B.box('metal', .66, .1, .5, 0, 1.68, 2.6); B.box('black', .4, .3, .02, 0, 1.35, 2.84); B.cyl('rubber', .025, .025, .9, .36, .9, 2.6, 0, .1, 8); B.solid(.7, 1.6, .5, 0, .8, 2.6);
  wall(B, 'plaster', 'x', -.4, 5.4, 2.7, .25, [{ c: -1.2, w: 1.1, y0: 0, y1: 2.1 }, { c: 1.2, w: 1.4, y0: .9, y1: 2 }]); wall(B, 'plaster', 'x', -4.2, 5.4, 2.7, .25, []); wall(B, 'plaster', 'z', 2.6, 3.7, 2.7, .25, []); wall(B, 'plaster', 'z', -2.6, 3.7, 2.7, .25, []); B.box('metal', 6, .12, 4.8, 0, 2.8, -2.3, .04); B.box('stone', 5.4, .12, 4, 0, .03, -2.3);
  F.shelf(1.6, -3.9, 0, rng(4)); F.table(1.2, -1.2, 1.7, .6); F.crate(-2, -3.6); F.barrel(3.4, .4); F.barrel(3.5, 1.2); B.flush(scene); floors.push({ x: s.x, z: s.z, hw: 0, hd: 0, c: 1, s: 0, y: -99 }); special.pump = B; blockRect(B.w(0, 0, -2.3).x, B.w(0, 0, -2.3).z, 2.7, 1.9, s.ry);
}
function buildCar(scene) {
  const s = SITES.car, B = new Builder(s.x, heightAt(s.x, s.z) + .02, s.z, .5), sh = (p, depth, bev) => { const S = new THREE.Shape(); S.moveTo(p[0][0], p[0][1]); for (const q of p.slice(1)) q.length === 2 ? S.lineTo(q[0], q[1]) : S.quadraticCurveTo(...q); const g = new THREE.ExtrudeGeometry(S, { depth, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 4, curveSegments: 10 }); g.translate(0, 0, -depth / 2); g.rotateY(-Math.PI / 2); return g; };
  const I = new M4(); B.add('carPaint', sh([[-2.1, .35], [-2.15, .62], [-2.1, .86, -1.9, .9], [-1.0, .96], [1.1, .96], [1.9, .9], [2.12, .8, 2.14, .6], [2.1, .35], [1.72, .32], [1.68, .68, 1.32, .69], [.98, .68, .93, .32], [-.93, .32], [-.98, .68, -1.32, .69], [-1.68, .68, -1.72, .32]], 1.5, .09), I.clone());
  B.add('carPaint', sh([[-1.5, .98], [-1.05, 1.44, -.8, 1.46], [.35, 1.46], [.6, 1.44, 1.15, .98]], 1.26, .06), I.clone()); B.add('black', sh([[-1.3, 1.02], [-.98, 1.36, -.78, 1.38], [.3, 1.38], [.5, 1.36, .88, 1.02]], 1.34, .05), I.clone());
  B.box('black', 1.22, .42, .02, 0, 1.2, 0.92 + .02, -.95); B.box('black', 1.22, .4, .02, 0, 1.2, -1.31, .8);
  for (const x of [-.78, .78]) for (const z of [-1.32, 1.32]) { B.cyl('rubber', .33, .33, .2, x, .33, z, 0, Math.PI / 2, 24); B.cyl('metal', .19, .19, .215, x, .33, z, 0, Math.PI / 2, 12); } for (const x of [-.6, .6]) { B.cyl('enamel', .11, .11, .05, x, .7, 2.17, Math.PI / 2, 0, 16); B.box('cloth', .22, .12, .04, x, .72, -2.2); } B.box('metal', 1.7, .12, .1, 0, .45, 2.2, 0, .05, .03); B.box('metal', 1.7, .12, .1, 0, .45, -2.2); B.flush(scene); B.solid(1.8, 1.4, 4.4, 0, .7, 0);
  special.trunk = B.w(0, .95, -2.2); special.carLight = B.w(-.6, .75, 2.4); lights.push({ pos: B.w(-.6, .85, 2.9), color: 0xffd9a0, int: 14, dist: 16, on: () => true, flick: 3 });
  const hl = new THREE.Mesh(new THREE.CircleGeometry(.09, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 2) })); hl.position.copy(B.w(-.6, .7, 2.205)); hl.rotation.y = .5; scene.add(hl); special.headlamp = hl;
}
function buildPortals(scene) {
  const r = rng(77); { const s = SITES.tunnel, y = heightAt(0, 182), B = new Builder(0, y, 185, Math.PI); for (const i of [-1, 1]) { B.box('stone', 1.4, 5, 3, i * 4.2, 2, 0); B.solid(1.4, 6, 3, i * 4.2, 2, 0); } for (let k = 0; k < 11; k++) { const a = k / 10 * Math.PI; B.box('stone', 1.35, 1.2, 3.1, Math.cos(a) * 4.1, 4.2 + Math.sin(a) * 3.2, 0, 0, 0, a); } B.box('stone', 16, 5, 2.4, 0, 9.2, -.6); for (const i of [-1, 1]) B.box('stone', 5, 9, 2.4, i * 7, 4, -.6); B.box('black', 8, 8, .1, 0, 3.5, -1.4);
    for (let k = 0; k < 46; k++) { const q = .5 + r() * 1.3, g = new THREE.IcosahedronGeometry(q, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = .75 + noise(p.getX(i) * 3 + 50 + k, p.getY(i) * 3 + p.getZ(i) * 2 + 50) * .5; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); } g.computeVertexNormals(); const x = (r() - .5) * 7.4; B.add('rock', g, new M4().makeRotationY(r() * 6).setPosition(x, r() * 4.5 * (1 - Math.abs(x) / 9), -.8 + r() * 1.6)); } B.flush(scene); B.solid(14, 12, 2.4, 0, 3, .4); }
  { const s = SITES.mine, z = -163, y = heightAt(22, -160), B = new Builder(22, y, z, 0); for (const i of [-1, 1]) { B.box('woodDark', .4, 3.6, .4, i * 1.7, 1.7, .2, 0, 0, i * .05); B.box('stone', 3, 5, 2, i * 3.5, 2, -.6); B.solid(3.4, 5, 2.4, i * 3.4, 2, -.4); } B.box('woodDark', 4.4, .42, .5, 0, 3.5, .2); B.box('stone', 10, 3, 2, 0, 5.1, -.7); B.box('black', 3.2, 3.6, .1, 0, 1.7, -1.1); for (const i of [-1, 1]) B.box('metal', .06, .1, 22, i * .42, .02, 9); for (let k = 0; k < 20; k++) B.box('woodDark', 1.4, .08, .2, 0, -.03, -.6 + k * 1.08);
    B.box('woodPale', 2, .5, .06, 0, 3.05, .5, 0, 0, -.06); B.box('metal', 1, .6, 1.5, 2.6, .5, 11, 0, .5, .3); for (const i of [-1, 1]) for (const j of [-1, 1]) B.cyl('metal', .2, .2, .08, 2.6 + i * .5, .12, 11 + j * .7, 0, Math.PI / 2, 14); B.solid(1.1, 1.2, 1.6, 2.6, .6, 11, .5); B.flush(scene);
    const g = new THREE.Group(), D = new Builder(); for (let i = 0; i < 9; i++) D.cyl('metal', .022, .022, 3, -1.45 + i * .36, 1.55, 0, 0, 0, 8); for (const q of [.3, 1.6, 2.8]) D.box('metal', 3.1, .07, .05, 0, q, 0); D.box('metal', .2, .26, .12, .3, 1.55, .04); D.flush(g); g.position.set(22, y, z + .3); scene.add(g); special.gate = { g, pos: new V3(22, y + 1.4, z + .5), col: addCollider({ x: 22, z: z + .2, hw: 1.8, hd: .3, ry: 0, wall: true }) }; }
}
function buildProps(scene) {
  const r = rng(5); { const B = new Builder(5, SITES.square.h, -5); // البئر
    for (let k = 0; k < 3; k++) for (let i = 0; i < 12; i++) { const a = (i + k * .5) / 12 * 6.283; B.box('stone', .58, .3, .34, Math.cos(a) * 1.05, .15 + k * .29, Math.sin(a) * 1.05, 0, -a + Math.PI / 2); } B.cyl('black', .9, .9, .02, 0, .45, 0, 0, 0, 24); for (const i of [-1, 1]) B.box('woodDark', .14, 2.4, .14, i * 1.15, 1.2, 0); B.cyl('wood', .1, .1, 2.2, 0, 1.75, 0, 0, Math.PI / 2, 10); for (const i of [-1, 1]) B.box('roof', 3, .08, 1, 0, 2.6, i * .42, i * .55); B.cyl('cloth2', .015, .015, .9, .1, 1.3, 0, 0, 0, 5); B.cyl('wood', .16, .13, .28, .1, .85, 0, 0, 0, 12); B.flush(scene); addCollider({ x: 5, z: -5, r: 1.25, y0: 0, y1: 4 }); }
  // أعمدة الهاتف بأسلاك مرتخية
  { const P = [[7.5, 150], [9.5, 122], [4, 94], [5.5, 66], [8, 36], [9, 17]], B = new Builder(), pts = []; let prev; for (const [x, z] of P) { const y = heightAt(x, z), q = (r() - .5) * .08; B.cyl('bark', .11, .15, 7.4, x, y + 3.4, z, q, q, 9); B.box('woodDark', 1.7, .12, .12, x, y + 6.6, z, 0, .1); for (const i of [-.7, .7]) B.cyl('enamel', .04, .05, .12, x + i, y + 6.75, z, 0, 0, 8); addCollider({ x, z, r: .18 }); const c = [-.7, .7].map(i => new V3(x + i, y + 6.8, z)); if (prev) for (let k = 0; k < 2; k++) for (let i = 0; i < 14; i++) for (const e of [i, i + 1]) { const t = e / 14, v = prev[k].clone().lerp(c[k], t); v.y -= Math.sin(t * Math.PI) * 1.2; pts.push(v); } prev = c; } B.flush(scene); scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x0c0c0c }))); }
  // أسيجة وصخور
  const B = new Builder(); const fence = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 1.9), a = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n), z = lerp(z0, z1, i / n), y = heightAt(x, z), q = (r() - .5) * .2; B.box('woodDark', .12, 1.25, .12, x, y + .5, z, q, a, q); if (i < n) { const X = lerp(x0, x1, (i + .5) / n), Z = lerp(z0, z1, (i + .5) / n), Y = heightAt(X, Z), sl = Math.atan2(heightAt(lerp(x0, x1, (i + 1) / n), lerp(z0, z1, (i + 1) / n)) - y, L / n); for (const h of [.45, .85]) if (r() < .85) B.box('wood', L / n + .15, .11, .04, X, Y + h, Z, 0, a, sl + (r() - .5) * .06); } } addCollider({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: L / 2, hd: .1, ry: a, y0: -9, y1: heightAt((x0 + x1) / 2, (z0 + z1) / 2) + 1 }); };
  fence(7, 30, 7, 58); fence(-7, 30, -8, 58); fence(38, 6, 38, 20); fence(-38, 4, -38, 0); fence(40, -26, 52, -34); fence(-12, 24, -34, 27);
  B.flush(scene); const F0 = new Builder(13, SITES.square.h, -5, .4), F = furniture(F0); F.crate(0, 0, .8); F.crate(.9, .2, .6, 0, .5); F.crate(.1, .1, .5, .8, .7); F.barrel(-1, .3); F.barrel(1.3, 1.1);
  F0.box('wood', 2.4, .1, 1.3, 4, .8, -3.5, .12); for (const i of [-1, 1]) { F0.cyl('woodDark', .55, .55, .09, 4 + i * .3, .55, -3.5 + i * .75, Math.PI / 2, 0, 18); F0.box('wood', 1.8, .07, .07, 5.8, .75, -3.5 + i * .5, 0, 0, -.2); } F0.solid(2.6, 1, 1.6, 4, .5, -3.5); F0.flush(scene);
  // فوانيس الساحة
  for (const [x, z] of [[9, 7], [-9, 8], [8, -14], [-9, -16]]) { const y = heightAt(x, z), L = new Builder(x, y, z); L.box('woodDark', .13, 3, .13, 0, 1.5, 0); L.box('woodDark', .6, .08, .08, .25, 2.85, 0); L.box('metal', .2, .04, .2, .5, 2.7, 0); L.box('metal', .2, .04, .2, .5, 2.4, 0); L.box('glass', .16, .27, .16, .5, 2.55, 0); L.flush(scene); addCollider({ x, z, r: .15 }); const p = new V3(x + .5, y + 2.55, z), f = new THREE.Mesh(new THREE.SphereGeometry(.04, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.6, .8) })); f.position.copy(p); scene.add(f); (special.lanterns ??= []).push(f); lights.push({ pos: p, color: 0xffa050, int: 7, dist: 14, on: () => f.visible, flick: 1 }); }
}
function buildMine(scene, T) {
  const g = surfaceNets((x, y, z) => { const d2 = mineDist(x, z), big = z < MZ - 74 ? 1 : 0, n = noise3(x * .9 + 90, z * .9 + 20, y * .9 + 40) * .9 + noise3(x * 2.3 + 50, z * 2.3, y * 2.3 + 9) * .35 - .6, H = big ? 6.5 : 2.5; const r = d2 + smooth(H * .45, H * 1.1, y) * (big ? 6 : 1.5); return -(Math.max(r, -(y + .02) + n * .12, y - H * 1.15) + n * .5); }, [MX - 44, -1.2, MZ - 104], [MX + 46, 8.4, MZ + 6], .46);
  const m = new THREE.MeshStandardMaterial({ map: T.rock.map, normalMap: T.rock.normalMap, roughness: .8, color: 0xb0a598 }); m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vWn=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vWn;vec3 tb;vec4 tri(sampler2D t){return texture2D(t,vW.zy*.3)*tb.x+texture2D(t,vW.xz*.3)*tb.y+texture2D(t,vW.xy*.3)*tb.z;}').replace('#include <map_fragment>', 'tb=pow(abs(normalize(vWn)),vec3(4.));tb/=tb.x+tb.y+tb.z;diffuseColor.rgb*=tri(map).rgb;').replace('#include <normal_fragment_maps>', 'vec3 mapN=tri(normalMap).xyz*2.-1.;mapN.xy*=1.5;normal=normalize(tbn*mapN);');
  }; m.normalScale.set(1, 1); const grp = new THREE.Group(), mesh = new THREE.Mesh(g, m); mesh.receiveShadow = mesh.castShadow = true; grp.add(mesh); const r = rng(8), B = new Builder(MX, 0, MZ);
  for (const [ax, az, bx, bz, R] of TUNNELS) { if (R > 5) continue; const L = Math.hypot(bx - ax, bz - az), a = Math.atan2(bx - ax, bz - az), n = Math.floor(L / 5); for (let i = 1; i <= n; i++) { const t = (i - .4) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), c = Math.cos(a), s = Math.sin(a), w = R - .35; for (const k of [-1, 1]) B.box('woodDark', .2, 2.5, .2, x + k * w * c, 1.2, z - k * w * s, 0, a, k * .05); B.box('woodDark', w * 2 + .5, .24, .24, x, 2.42, z, 0, a, (r() - .5) * .08); } if (ax === 0 || az < -50) { for (const k of [-.4, .4]) B.box('metal', .06, .09, L, (ax + bx) / 2 + k * Math.cos(a), .06, (az + bz) / 2 - k * Math.sin(a), 0, a); for (let i = 0; i < L / 1.1; i++) B.box('woodDark', 1.3, .07, .18, lerp(ax, bx, i * 1.1 / L), .02, lerp(az, bz, i * 1.1 / L), 0, a); } }
  // المنبع: جرس مدفون تحيط به أسماء العمّال
  B.lathe('bronze', [[0, 0], [.5, -.05], [.9, -.3], [1.1, -1.1], [1.3, -2.3], [1.9, -3.1], [2.1, -3.4], [1.9, -3.42], [1.2, -2.4], [0, -1]], 8, 3.6, -90, 40); for (let i = 0; i < 19; i++) { const a = i / 19 * 5.4 + .5, x = 8 + Math.cos(a) * 5.6, z = -88.5 + Math.sin(a) * 5.4; B.box('rock', .36, .9 + r() * .4, .16, x, .4, z, (r() - .5) * .2, -a + Math.PI / 2, (r() - .5) * .2); B.cyl('metal', .17, .2, .12, x * .985 + .12, .06, z * .998 + .3, 0, 0, 12); } B.solid(3.6, 4, 3.6, 8, 2, -90);
  const F = furniture(B); F.crate(-30, -26, .7); F.crate(-31, -27, .6); F.barrel(38.4, -55); F.crate(37, -53, .8); B.box('metal', 1, .6, 1.5, 0, .72, -12, 0, .1); for (const i of [-1, 1]) for (const j of [-1, 1]) B.cyl('metal', .2, .2, .08, i * .45, .24, -12 + j * .5, 0, Math.PI / 2, 14); B.solid(1, 1.2, 1.5, .0, .6, -12); B.flush(grp);
  for (const [x, z] of [[1.2, -5], [-15.2, -31.2], [17, -30.6], [-19, -52.6], [9.2, -59], [8, -82]]) { const p = new V3(MX + x, 1.9, MZ + z), f = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.9, .5) })); f.position.copy(p); grp.add(f); lights.push({ pos: p, color: 0xff9a4a, int: 13, dist: 15, on: () => grp.visible, flick: 2 }); }
  special.source = new V3(MX + 8, 1.3, MZ - 87.4); special.clapper = new V3(MX + 5.6, .6, MZ - 85.4); lights.push({ pos: new V3(MX + 8, 4.8, MZ - 87), color: 0x5fa8ff, int: 42, dist: 22, on: () => grp.visible, flick: 1 }); special.mineExit = new V3(MX, 1.3, MZ + 1.2); grp.visible = false; scene.add(grp); special.mineGroup = grp; return grp;
}
