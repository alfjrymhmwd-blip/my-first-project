// ذكاء المُنصِتين: لا يرون، بل يتتبعون الأصوات
import * as THREE from 'three';
import { Listener } from './characters.js';
import { findPath, resolve } from './physics.js';
import { houseAt, lampSpots, special } from './world.js';
import { heightAt, mineDist, HALF } from './layout.js';
import { clamp, damp } from './util.js';
const field = { d: new Int16Array(100 * 116), x0: -50, z0: 892 };
function flow(px, pz) { const { d, x0, z0 } = field; d.fill(-1); const q = [Math.floor(px - x0) + 100 * Math.floor(pz - z0)]; d[q[0]] = 0; for (let h = 0; h < q.length; h++) { const c = q[h], x = c % 100, z = c / 100 | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Z = z + b, k = Z * 100 + X; if (X < 0 || Z < 0 || X > 99 || Z > 115 || d[k] >= 0) continue; if (mineDist(X + .5 + x0, Z + .5 + z0) > -.35) continue; d[k] = d[c] + 1; q.push(k); } } }
export class Foe {
  constructor(g, x, z, o = {}) { this.game = g; this.m = new Listener(g.T); this.m.g.position.set(x, 0, z); g.scene.add(this.m.g); this.pos = this.m.g.position; this.state = o.dormant ? 'sleep' : 'wander'; this.home = { x, z }; this.mine = z > 700; this.path = []; this.speed = 0; this.alert = 0; this.wait = Math.random() * 3; this.rep = 0; this.cool = 0; this.snd = Math.random() * 5; this.echo = 6 + Math.random() * 14; this.yaw = this.m.g.rotation.y = Math.random() * 6; this.step = 0; this.m.g.scale.setScalar(.93 + Math.random() * .14); }
  hear(p, s, player) { if (this.state === 'still' || this.state === 'leave') return; if (this.state === 'sleep') { this.stir = (this.stir || 0) + s * .9; this.alert = 1; if (this.stir < .75) { if (this.cool <= 0) { this.cool = 2.5; this.game.snd.play('clicks', { pos: this.at(), vol: .5 }); } return; } } this.tgt = { x: p.x, z: p.z }; this.heard = this.game.now; const near = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); const c = player && (s > .5 || near < 6.5); if (c && this.state !== 'chase') { this.game.snd.play('shriek', { pos: this.at(), vol: .75, ref: 5, wet: .5 }); this.game.scare(near < 14); } if (c) this.state = 'chase'; else if (this.state !== 'chase') { if (this.state !== 'seek') this.game.snd.play('clicks', { pos: this.at(), vol: .7, ref: 4 }); this.state = 'seek'; } this.rep = 0; this.search = 5 + Math.random() * 4; }
  at() { return { x: this.pos.x, y: this.pos.y + 2, z: this.pos.z }; }
  route(t) { // خارج المنجم: مسار شبكي مع عبور الأبواب
    const a = houseAt(this.pos.x, this.pos.z, .3), b = houseAt(t.x, t.z), P = []; let s = this.pos; if (a && a !== b) { P.push([a.inn.x, a.inn.z], [a.out.x, a.out.z]); s = a.out; } if (a !== b || !a) { const e = b ? b.out : t; P.push(...findPath(s.x, s.z, e.x, e.z)); if (b) P.push([b.out.x, b.out.z, b.door], [b.inn.x, b.inn.z]); } P.push([t.x, t.z]); this.path = P;
  }
  update(dt) {
    const g = this.game, p = g.p.pos, dx = p.x - this.pos.x, dz = p.z - this.pos.z, d = Math.hypot(dx, dz); this.d = d; this.cool -= dt; this.rep -= dt; let sp = 0, tx = null, tz = null; this.alert = Math.max(0, this.alert - dt * .25); const S = this.state, same = Math.abs(p.y - this.pos.y) < 3;
    if (S === 'chase' || S === 'seek') {
      if (S === 'chase' && (g.now - g.p.lastNoise < 2.2 || d < 2.4)) { this.tgt = { x: p.x, z: p.z }; } this.alert = 1; sp = S === 'chase' ? 4.75 + g.step.ch * .12 : 2.5; if (this.mine) sp *= .92; const T = this.tgt; if (Math.hypot(T.x - this.pos.x, T.z - this.pos.z) < 1) { sp = 0; this.search -= dt; if (this.search < 0) { this.state = this.mine ? 'back' : 'wander'; this.wait = 2; } }
      else if (this.mine) { const c = Math.floor(this.pos.x - field.x0) + 100 * Math.floor(this.pos.z - field.z0); let b = field.d[c], n = null; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const v = field.d[c + i + j * 100]; if (v >= 0 && (b < 0 || v < b)) { b = v; n = [i, j]; } } if (d < 2.5 || !n) { tx = T.x; tz = T.z; } else { tx = Math.floor(this.pos.x) + .5 + n[0]; tz = Math.floor(this.pos.z) + .5 + n[1]; } }
      else if (this.rep <= 0) { this.route(T); this.rep = S === 'chase' ? .7 : 2; }
      if (d < 1.5 && same && this.cool <= 0 && !g.safeAt(p)) { this.cool = 1.7; g.hurt(36, this); }
    } else if (S === 'wander') { this.wait -= dt; if (this.wait > 0) sp = 0; else { sp = 1.25; if (!this.path.length) { const c = g.haunt || (Math.random() < .6 ? p : { x: 0, z: 0 }), a = Math.random() * 6.28, r = g.haunt ? 9.5 + Math.random() * 4 : 12 + Math.random() * 38, x = clamp(c.x + Math.cos(a) * r, -170, 170), z = clamp(c.z + Math.sin(a) * r, -170, 165); if (!houseAt(x, z, 1)) this.path = findPath(this.pos.x, this.pos.z, x, z, 2500); this.wait = 1 + Math.random() * 4; } } if (d < 1.7 && same && !g.safeAt(p) && !g.p.ghost) this.hear(p, 1, true); }
    else if (S === 'back') { sp = 0; this.state = 'sleep'; this.stir = 0; }
    else if (S === 'sleep') { sp = 0; if (d < 1.15) this.hear(p, 1, true); this.stir = Math.max(0, (this.stir || 0) - dt * .05); }
    else if (S === 'leave') { sp = 5; if (!this.path.length) { const a = Math.atan2(this.pos.z, this.pos.x); this.path = [[Math.cos(a) * 190, Math.sin(a) * 190]]; } this.fade = (this.fade || 0) + dt; this.m.g.position.y -= 0; if (this.fade > 9 || d > 75) this.dead = true; }
    else if (S === 'gather') { const T = this.slot; if (Math.hypot(T.x - this.pos.x, T.z - this.pos.z) > .8) { sp = 3.2; if (this.rep <= 0) { this.path = findPath(this.pos.x, this.pos.z, T.x, T.z); this.path.push([T.x, T.z]); this.rep = 4; } } else { this.state = 'still'; } }
    if (S === 'still') { this.yaw = Math.atan2(dx, dz); this.alert = .1; }
    if (tx === null && sp > 0 && this.path.length) { const n = this.path[0]; if (n[2] && n[2].open < .5) { if (Math.hypot(n[0] - this.pos.x, n[1] - this.pos.z) < 1.3) { sp = 0; this.bang = (this.bang || 0) + dt; if (this.bang > .9) { this.bang = 0; this.bn = (this.bn || 0) + 1; g.snd.play('slam', { pos: n[2].pos, vol: .9 }); if (this.bn > 3) { this.bn = 0; g.toggleDoor(n[2], 1); } } } } if (Math.hypot(n[0] - this.pos.x, n[1] - this.pos.z) < .7 && sp) this.path.shift(); [tx, tz] = n; } else if (tx === null) sp = 0;
    this.speed = damp(this.speed, sp, 5, dt); if (sp && tx !== null) { const a = Math.atan2(tx - this.pos.x, tz - this.pos.z); let e = Math.atan2(Math.sin(a - this.yaw), Math.cos(a - this.yaw)); this.yaw += e * Math.min(1, dt * 7); const v = this.speed * dt * Math.max(.2, Math.cos(e)); this.pos.x += Math.sin(this.yaw) * v; this.pos.z += Math.cos(this.yaw) * v; }
    if (S === 'chase' && d < 3) this.yaw = Math.atan2(dx, dz); this.m.g.rotation.y = this.yaw;
    // الضوء الأزرق يردّهم
    for (const L of g.safeZones()) { const x = this.pos.x - L.x, z = this.pos.z - L.z, q = Math.hypot(x, z); if (q < L.r) { const k = L.r / Math.max(q, .1); this.pos.x = L.x + x * k; this.pos.z = L.z + z * k; if (S === 'chase' || S === 'seek') { this.search -= dt * 1.2; if (this.search < 0) { this.state = 'wander'; this.path = []; this.wait = 1; } } } }
    for (const f of g.foes) if (f !== this) { const x = this.pos.x - f.pos.x, z = this.pos.z - f.pos.z, q = Math.hypot(x, z); if (q < 1.1 && q > .01) { this.pos.x += x / q * dt * 1.5; this.pos.z += z / q * dt * 1.5; } }
    if (this.mine) { slide(this.pos, .5); this.pos.y = 0; } else { const h = houseAt(this.pos.x, this.pos.z, .2); if (!h) resolve(this.pos, .3, heightAt(this.pos.x, this.pos.z)); this.pos.y = h ? h.y : heightAt(this.pos.x, this.pos.z); }
    this.m.g.visible = d < (this.mine ? 45 : 95); if (this.m.g.visible) this.m.animate(dt, this.speed, S === 'sleep' ? this.alert * .5 : this.alert, d < 3.2 && S === 'chase' ? 1 : S === 'chase' ? .35 : 0);
    if (this.speed > .5) { this.step += this.speed * dt; if (this.step > 1.25) { this.step = 0; if (d < 28) g.snd.play(houseAt(this.pos.x, this.pos.z) ? 'wood' : this.mine ? 'stone' : 'dirt', { pos: this.pos, vol: .42, rate: .72 }); } }
    this.snd -= dt; if (this.snd < 0 && S !== 'still') { this.snd = S === 'chase' ? .8 + Math.random() : 3.5 + Math.random() * 7; if (d < 45) g.snd.play(S === 'sleep' ? 'breath' : Math.random() < .68 ? 'clicks' : 'moan', { pos: this.at(), vol: S === 'sleep' ? .4 : .6, rate: S === 'sleep' ? .5 : 1, ref: 3.5 }); }
    this.echo -= dt; if (this.echo < 0 && S === 'wander' && d < 40) { this.echo = 22 + Math.random() * 30; g.mimic(this); }
  }
}
export function slide(p, r) { for (let i = 0; i < 4; i++) { const d = mineDist(p.x, p.z) + r; if (d <= 0) return; const e = .1, gx = mineDist(p.x + e, p.z) - mineDist(p.x - e, p.z), gz = mineDist(p.x, p.z + e) - mineDist(p.x, p.z - e), l = Math.hypot(gx, gz) || 1; p.x -= gx / l * d; p.z -= gz / l * d; } }
export const mineFlow = flow;
