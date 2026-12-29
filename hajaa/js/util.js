// أدوات رياضية وضجيج عشوائي قابل للتكرار
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const P = new Float32Array(65536);
{ const r = rng(7); for (let i = 0; i < 65536; i++) P[i] = r(); }
const h2 = (x, y) => P[((x & 255) | ((y & 255) << 8))];
/** ضجيج قيمي بين 0 و1؛ per = الدورة لخامات قابلة للتكرار */
export function noise(x, y, per = 256) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const m = (a) => ((a % per) + per) % per;
  const x0 = m(xi), x1 = m(xi + 1), y0 = m(yi), y1 = m(yi + 1);
  const a = h2(x0, y0), b = h2(x1, y0), c = h2(x0, y1), d = h2(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 5, per = 256) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y, per); n += a; a *= 0.5; x *= 2; y *= 2; per = Math.min(256, per * 2); }
  return s / n;
}
export function noise3(x, y, z) {
  const zi = Math.floor(z), f = z - zi, w = f * f * (3 - 2 * f);
  return lerp(noise(x + zi * 37, y + zi * 17), noise(x + (zi + 1) * 37, y + (zi + 1) * 17), w);
}
export const tick = () => new Promise(r => setTimeout(r, 0));
