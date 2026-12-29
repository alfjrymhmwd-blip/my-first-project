// خامات PBR مولّدة بالكامل: لون + خريطة نتوءات من الارتفاع
import * as THREE from 'three';
import { fbm, noise, clamp, lerp, smooth, rng } from './util.js';

function make(size, fn, bump, repeat) {
  const col = new Uint8Array(size * size * 4), H = new Float32Array(size * size), nor = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = fn(x / size, y / size), i = y * size + x;
    col[i * 4] = clamp(o[0], 0, 255); col[i * 4 + 1] = clamp(o[1], 0, 255); col[i * 4 + 2] = clamp(o[2], 0, 255); col[i * 4 + 3] = 255;
    H[i] = o[3];
  }
  const w = (a) => (a + size) % size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (H[y * size + w(x + 1)] - H[y * size + w(x - 1)]) * bump, dy = (H[w(y + 1) * size + x] - H[w(y - 1) * size + x]) * bump;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    nor[i] = (-dx * l * .5 + .5) * 255; nor[i + 1] = (-dy * l * .5 + .5) * 255; nor[i + 2] = (l * .5 + .5) * 255; nor[i + 3] = 255;
  }
  const tex = (d, srgb) => {
    const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / repeat, 1 / repeat); t.needsUpdate = true; return t;
  };
  return { map: tex(col, true), normalMap: tex(nor, false) };
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** خلايا فورونوي متكررة: أقرب مسافتين ورقم الخلية */
function cells(u, v, n, jit, sy = 1) {
  const m = Math.round(n * sy), x = u * n, y = v * m, xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((xi + i) % n + n) % n, cy = ((yi + j) % m + m) % m;
    const px = xi + i + .5 + (noise(cx * 7.3 + .5, cy * 3.1 + .5) - .5) * jit, py = yi + j + .5 + (noise(cx * 5.7 + 40.5, cy * 9.2 + .5) - .5) * jit;
    const d = Math.hypot(px - x, py - y); if (d < a) { b = a; a = d; id = cx * 31 + cy * 57; } else if (d < b) b = d;
  }
  return [a, b, id];
}

export const TEX_JOBS = {
  plaster: () => make(512, (u, v) => {
    const big = fbm(u * 4, v * 4, 5, 4), fine = fbm(u * 48, v * 48, 3, 48), crack = Math.abs(fbm(u * 6 + 9, v * 6, 5, 6) - .5);
    const chip = smooth(.6, .66, fbm(u * 5 + 3, v * 5 + 7, 5, 5)), c = smooth(.012, 0, crack);
    let k = mix3([176, 164, 144], [132, 120, 102], big); k = mix3(k, [112, 90, 68], chip); k = mix3(k, [58, 50, 42], c * .8);
    const f = .86 + fine * .28; return [k[0] * f, k[1] * f, k[2] * f, big * .6 + fine * .35 - chip * .8 - c * .6];
  }, 5, 3),
  stone: () => make(512, (u, v) => {
    const wob = fbm(u * 10, v * 10, 3, 10) * .05, [a, b, id] = cells(u + wob, v + wob, 5, .85, 1.6);
    const e = smooth(.02, .17, b - a), n = fbm(u * 24, v * 24, 4, 24), t = noise(id * .37, id * .71);
    let k = mix3([120, 112, 100], [88, 84, 80], t); k = mix3([52, 46, 40], k, e); const f = .65 + n * .7;
    return [k[0] * f, k[1] * f, k[2] * f, e * 1.6 + n * .7];
  }, 4, 2.4),
  wood: () => make(512, (u, v) => {
    const N = 8, p = Math.floor(u * N), f = u * N - p, r = noise(p * 13.7, 3.3), gap = smooth(0, .035, f) * smooth(1, .965, f);
    const grain = fbm(u * 90 + r * 50, v * 4 + r * 9, 4, 256), g2 = Math.sin((u * 60 + fbm(u * 8, v * 3 + r * 7, 3, 256) * 14) * 3) * .5 + .5;
    const joint = Math.abs(((v + r) % 1) - .5) < .003 ? .35 : 1;
    let k = mix3([98, 74, 52], [62, 46, 33], grain * .75 + r * .3 - .1); const f2 = (.75 + g2 * .16 + r * .2) * lerp(.22, 1, gap) * joint;
    return [k[0] * f2, k[1] * f2, k[2] * f2, gap * 1.1 * joint + grain * .5 + g2 * .12];
  }, 4, 1.6),
  roof: () => make(512, (u, v) => {
    const R = 10, row = Math.floor(v * R), fy = v * R - row, off = (row % 2) * .5, c = Math.floor(u * 8 + off), fx = u * 8 + off - c;
    const id = noise((c % 8) * 5.1 + 1.5, row * 3.7 + .5), n = fbm(u * 30, v * 30, 3, 30), g = smooth(0, .06, fx) * smooth(1, .94, fx), moss = smooth(.55, .75, fbm(u * 5, v * 5, 4, 5));
    let k = mix3([96, 78, 66], [58, 52, 50], id); k = mix3(k, [58, 66, 38], moss * .7); const f = (.65 + n * .6) * lerp(.4, 1, g) * lerp(.45, 1, smooth(0, .16, fy));
    return [k[0] * f, k[1] * f, k[2] * f, (1 - fy) * 1.6 + g * .5 + n * .4 + id * .3];
  }, 4, 2.5),
  grass: () => make(512, (u, v) => {
    const a = fbm(u * 6, v * 6, 5, 6), s = fbm(u * 70, v * 40, 3, 70), l = fbm(u * 32 + 5, v * 90, 2, 90);
    let k = mix3([72, 69, 44], [94, 83, 58], a); k = mix3(k, [44, 36, 24], smooth(.55, .75, s) * .6); const f = .5 + l * .5 + s * .5;
    return [k[0] * f, k[1] * f, k[2] * f, s + l * .8 + a * .4];
  }, 3, 3),
  dirt: () => make(512, (u, v) => {
    const a = fbm(u * 5, v * 5, 5, 5), n = fbm(u * 60, v * 60, 3, 60), [d, , id] = cells(u, v, 22, .9), st = noise(id * .7, id * .3) > .6 ? smooth(.36, .2, d) : 0;
    let k = mix3([98, 80, 60], [70, 56, 42], a); k = mix3(k, [128, 118, 104], st * .75); const f = .65 + n * .6;
    return [k[0] * f, k[1] * f, k[2] * f, a * .8 + n * .5 + st * 1.2];
  }, 3, 3),
  rock: () => make(512, (u, v) => {
    const r1 = 1 - Math.abs(fbm(u * 5, v * 5, 6, 5) * 2 - 1), r2 = 1 - Math.abs(fbm(u * 11 + 4, v * 11, 5, 11) * 2 - 1), n = fbm(u * 50, v * 50, 3, 50);
    const k = mix3([112, 106, 98], [66, 62, 60], r1 * .8), f = .6 + n * .5 + (1 - r2) * .5;
    return [k[0] * f, k[1] * f, k[2] * f, -r1 * 3 - r2 * 1.4 + n * .5];
  }, 4, 4),
  bark: () => make(256, (u, v) => {
    const w = fbm(u * 6, v * 3, 4, 6), r = Math.abs(fbm(u * 18 + w, v * 4, 4, 18) * 2 - 1), n = fbm(u * 40, v * 40, 2, 40), f = .4 + r * 1.3 + n * .25;
    return [70 * f, 57 * f, 46 * f, r * 3 + n * .4];
  }, 3, 1),
  metal: () => make(256, (u, v) => {
    const r = smooth(.42, .62, fbm(u * 5, v * 5, 5, 5)), n = fbm(u * 40, v * 40, 3, 40), k = mix3([92, 96, 96], [112, 62, 34], r), f = .6 + n * .65;
    return [k[0] * f, k[1] * f, k[2] * f, r * .7 + n * .4];
  }, 3, 1.2),
  cloth: () => make(256, (u, v) => {
    const t = (Math.sin(u * 502.65) * .5 + .5) * (Math.sin(v * 502.65) * .5 + .5), a = fbm(u * 6, v * 6, 4, 6), f = .72 + a * .4 + t * .12, c = 215 * f;
    return [c, c, c, t * .6 + a * 2];
  }, 2, .22),
};

/** بطاقات نباتية شفافة ترسم على قماش */
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const pineTex = () => canvasTex(512, 256, (g, w, h) => {
  const r = rng(3); g.fillStyle = 'rgba(38,46,28,0)'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
  const twig = (x, y, a, l, d) => {
    const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l; g.strokeStyle = '#3a2c20'; g.lineWidth = d ? 2 : 5; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    for (let i = 0; i < l / (d ? 2 : 3.2); i++) {
      const t = i / (l / (d ? 2 : 3.2)), px = lerp(x, ex, t), py = lerp(y, ey, t);
      for (const s of [-1, 1]) { const b = a + s * (.55 + r() * .5), n = 9 + r() * 15, q = 62 + r() * 56; g.strokeStyle = `rgb(${q * .8 | 0},${q * 1.1 | 0},${q * .62 | 0})`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke(); }
    }
    if (d < 1) for (let i = 1; i < 10; i++) for (const s of [-1, 1]) { const t = i / 10; twig(lerp(x, ex, t), lerp(y, ey, t), a + s * (.6 + r() * .25), (1 - t) * 130 + 26, d + 1); }
  };
  twig(4, h / 2, 0, w - 34, 0);
});
export const grassTex = () => canvasTex(256, 256, (g, w, h) => {
  const r = rng(11);
  for (let i = 0; i < 85; i++) {
    const x = 26 + r() * (w - 52), H = 80 + r() * 165, b = (r() - .5) * 90, q = r(), W = 2 + r() * 3;
    const gr = g.createLinearGradient(0, h, 0, h - H); gr.addColorStop(0, '#2b2a17'); gr.addColorStop(1, q > .5 ? '#9a8d66' : q > .2 ? '#7a7650' : '#5f6243');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - W, h); g.quadraticCurveTo(x - W + b * .2, h - H * .6, x + b, h - H); g.quadraticCurveTo(x + W + b * .2, h - H * .6, x + W, h); g.fill();
  }
});
