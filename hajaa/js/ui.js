// الواجهة: ترجمة، حوار، دفتر، خريطة، إعدادات، ولمس
import { SITES, ROADS, riverX } from './layout.js';
import { NOTES, WHO } from './story.js';
export const $ = i => document.getElementById(i);
const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]); export { AR };
export class UI {
  constructor() { this.subT = 0; this.dlg = null; }
  show(id, on = true) { $(id).classList.toggle('on', on); }
  sub(who, text, t) { $('sub').replaceChildren(); if (text) { if (who) { const b = document.createElement('b'); b.textContent = who; $('sub').append(b); } $('sub').append(text); } this.subT = t || 1.6 + text.length * .06; }
  toast(t) { const e = document.createElement('div'); e.textContent = t; $('toasts').append(e); setTimeout(() => e.classList.add('out'), 3600); setTimeout(() => e.remove(), 4400); }
  objective(t, help) { $('obj').textContent = t; $('objh').textContent = help || ''; this.show('objbox', !!t); $('objbox').classList.remove('new'); void $('objbox').offsetWidth; $('objbox').classList.add('new'); }
  chapter(c) { $('chn').textContent = c.n; $('cht').textContent = c.t; this.show('chap'); setTimeout(() => this.show('chap', false), 4200); }
  /** حوار متتابع؛ يعيد وعدًا ينتهي بانتهائه */
  talk(lines, sound, onLine) {
    return new Promise(res => { let i = -1, full = '', k = 0, tm = 0; const next = () => { if (k < full.length) { k = full.length; $('dt').textContent = full; return; } i++; if (i >= lines.length) { clearInterval(tm); this.show('dlg', false); this.dlg = null; sound.hush(); res(); return; } const [w, t] = lines[i]; $('dn').textContent = w; full = t; k = 0; $('dt').textContent = ''; onLine?.(w, t, i); sound.say(t, WHO[w]); };
      tm = setInterval(() => { if (k < full.length) { k = Math.min(full.length, k + 2); $('dt').textContent = full.slice(0, k); } }, 34); this.dlg = next; this.show('dlg'); next(); });
  }
  choose(opts) { return new Promise(res => { const c = $('choice'); c.replaceChildren(...opts.map(([t, s, v]) => { const b = document.createElement('button'); const h = document.createElement('strong'); h.textContent = t; const p = document.createElement('span'); p.textContent = s; b.append(h, p); b.onclick = () => { this.show('choice', false); res(v); }; return b; })); this.show('choice'); }); }
  journal(g) {
    const L = $('jl'); L.replaceChildren(); const add = (t, b) => { const d = document.createElement('article'), h = document.createElement('h3'), p = document.createElement('p'); h.textContent = t; p.textContent = b; d.append(h, p); L.append(d); }; for (const n of g.notes) add(NOTES[n].t, NOTES[n].b); if (!g.notes.length) add('لا أوراق بعد', 'ابحث في البيوت المهجورة والمعالم. بعض ما كُتب هنا كُتب لك.'); $('jc').textContent = `الأوراق ${AR(g.notes.length)} من ${AR(Object.keys(NOTES).length)}`; this.map(g);
  }
  map(g) {
    const c = $('map'), S = c.width = c.height = 900, x = c.getContext('2d'), P = (X, Z) => [(X + 210) / 420 * S, (Z + 210) / 420 * S]; x.fillStyle = '#c3b18d'; x.fillRect(0, 0, S, S); for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(${70 + i % 40},50,25,${.03 + (i % 7) * .006})`; const a = (i * 97.3) % S, b = (i * 57.7) % S; x.beginPath(); x.arc(a, b, 3 + (i * 13) % 26, 0, 7); x.fill(); }
    x.strokeStyle = 'rgba(60,45,30,.45)'; x.lineWidth = 2; for (let k = 0; k < 90; k++) { const a = k / 90 * 6.283, r = 182 + (k * 37 % 5) * 5, [px, pz] = P(Math.cos(a) * r, Math.sin(a) * r); if (Math.abs(Math.cos(a) * r) < 26) continue; x.beginPath(); x.moveTo(px - 13, pz + 9); x.lineTo(px, pz - 12); x.lineTo(px + 13, pz + 9); x.stroke(); }
    x.strokeStyle = '#5d7580'; x.lineWidth = 9; x.beginPath(); for (let z = -165; z <= 165; z += 5) x.lineTo(...P(riverX(z), z)); x.stroke(); x.lineCap = x.lineJoin = 'round'; for (const r of ROADS) { x.strokeStyle = 'rgba(70,46,26,.75)'; x.setLineDash(r.main ? [] : [9, 9]); x.lineWidth = r.main ? 6 : 4; x.beginPath(); for (const p of r.p) x.lineTo(...P(...p)); x.stroke(); } x.setLineDash([]);
    x.textAlign = 'center'; x.direction = 'rtl'; x.font = '600 23px "IBM Plex Sans Arabic",sans-serif'; for (const k in SITES) { const s = SITES[k], [a, b] = P(s.x, s.z); x.fillStyle = '#2b1c10'; if (s.ry !== undefined) { x.save(); x.translate(a, b); x.rotate(-s.ry); x.fillRect(-9, -7, 18, 14); x.restore(); } else { x.beginPath(); x.arc(a, b, 6, 0, 7); x.fill(); } if (k !== 'car' && !k.startsWith('der') && k !== 'square') x.fillText(s.name, a + (s.x > 9 && s.x < 40 ? 42 : s.x < -9 && s.x > -40 ? -42 : 0), k === 'guest' || k === 'umm' ? b + 32 : b - 16); }
    const T = g.target?.(); if (T && T.z < 700) for (const t of T.length ? T : [T]) { const [a, b] = P(t.x, t.z); x.strokeStyle = '#9b2415'; x.lineWidth = 4; x.beginPath(); x.arc(a, b, 19, 0, 7); x.stroke(); } const p = g.p.pos.z > 700 ? { x: 22, z: -165 } : g.p.pos, [a, b] = P(p.x, p.z); x.save(); x.translate(a, b); x.rotate(-g.p.yaw); x.fillStyle = '#9b2415'; x.beginPath(); x.moveTo(0, -17); x.lineTo(10, 11); x.lineTo(0, 5); x.lineTo(-10, 11); x.fill(); x.restore();
  }
}
