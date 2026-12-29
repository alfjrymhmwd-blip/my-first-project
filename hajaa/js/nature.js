// السماء والضباب والغابة والعشب والمطر
import * as THREE from 'three';
import { SITES, HALF, N, GRID, heightAt, roadDist, riverX } from './layout.js';
import { addCollider } from './physics.js';
import { rng, fbm, smooth, lerp, clamp } from './util.js';
import { pineTex, grassTex } from './textures.js';
import { M } from './world.js';

export const time = { value: 0 }, windU = { value: 1 }, fogU = { uFogH: { value: 0 }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() } };
/** ضباب يتجمع في المنخفضات ويتوهج باتجاه الشمس */
export function patchFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth;varying vec3 vFogP;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvFogDepth=length(mvPosition.xyz);vFogP=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor;uniform float fogDensity;varying float vFogDepth;varying vec3 vFogP;\n#endif';
  C.fog_fragment = `#ifdef USE_FOG
float fy=vFogP.y+cameraPosition.y;float lowF=exp(-max(fy-.5,0.)*.16);float fd=fogDensity*(.55+1.5*lowF);
float fogFactor=1.-exp(-pow(fd*vFogDepth,1.45));gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,clamp(fogFactor,0.,1.));
#endif`;
}
export class Sky {
  constructor(scene, q) {
    this.scene = scene; scene.fog = new THREE.FogExp2(0x888888, .01);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; const s = this.sun.shadow; s.mapSize.set(q.shadow, q.shadow); const c = s.camera; c.left = c.bottom = -42; c.right = c.top = 42; c.near = 1; c.far = 190; s.bias = -.0006; s.normalBias = .06; s.autoUpdate = false; scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 1); scene.add(this.hemi);
    this.U = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sd: { value: new THREE.Vector3() }, sc: { value: new THREE.Color() }, md: { value: new THREE.Vector3() }, st: { value: 0 }, cl: { value: .5 }, T: time, fl: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.U,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 d;uniform vec3 top,hor,sd,sc,md;uniform float st,cl,T,fl;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.;a*=.5;}return s;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,top,pow(smoothstep(0.,.75,y),.6));float s=max(dot(v,sd),0.);c+=sc*(pow(s,6.)*.25+pow(s,60.)*.5+smoothstep(.9994,.9998,s)*12.);
float m=max(dot(v,md),0.);float disk=smoothstep(.9991,.9994,m);vec3 mc=vec3(.75,.85,1.)*st;
vec2 gp=v.xz/(abs(v.y)+.02);vec3 sp=floor(v*170.);float sr=h(sp.xy+sp.z*17.);vec3 sf=fract(v*170.)-.5;c+=st*step(.9965,sr)*smoothstep(.35,.0,length(sf))*(.5+.5*sin(T*2.+sr*900.))*1.1*smoothstep(.05,.3,y);
c+=mc*disk*(1.3+.6*n(v.xy*60.))*1.4+mc*pow(m,90.)*.12;
if(v.y>0.01){vec2 p=v.xz/(v.y+.16)*1.1+T*.006;float f=fb(p+fb(p*1.7)*.6);float k=smoothstep(1.-cl*.8,1.25-cl*.6,f+.28)*smoothstep(.01,.18,v.y);vec3 lit=mix(hor*.72+top*.2,hor*1.1+sc*.2,smoothstep(.4,.8,fb(p+sd.xz*.25)));lit+=mc*pow(m,8.)*.09;c=mix(c,lit+fl*vec3(.7,.8,1.)*fb(p*2.),k*.93);}
gl_FragColor=vec4(c,1.);}` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -1; scene.add(this.dome); this.flash = 0; this.storm = 0; this.indoor = 0; this.fr = 0; this.mist = 1;
  }
  update(t, dt, cam, inMine, F) {
    const a = (t - 6) / 12 * Math.PI, el = Math.sin(a), sd = new THREE.Vector3(Math.cos(a) * .85, el, .42).normalize(), md = new THREE.Vector3(-.45, .62, -.55).normalize();
    const day = smooth(-.08, .3, el), dusk = smooth(-.28, .02, el) * smooth(.42, .08, el), night = 1 - smooth(-.2, .06, el), st = this.storm, C = (r, g, b) => new THREE.Color(r, g, b);
    const top = C(.012, .02, .042).multiplyScalar(night).add(C(.24, .32, .42).multiplyScalar(day)).add(C(.1, .09, .15).multiplyScalar(dusk));
    const hor = C(.022, .032, .055).multiplyScalar(night).add(C(.56, .58, .58).multiplyScalar(day)).add(C(.62, .31, .15).multiplyScalar(dusk * .9)); top.multiplyScalar(1 - st * .55); hor.lerp(C(.25, .27, .3).multiplyScalar(day * .8 + .06), st * .8);
    this.flash = Math.max(0, this.flash - dt * 3.2); const fl = this.flash * (Math.random() * .5 + .5); hor.add(C(.35, .42, .55).multiplyScalar(fl));
    this.U.top.value.copy(top); this.U.hor.value.copy(hor); this.U.sd.value.copy(sd); this.U.md.value.copy(md); this.U.sc.value.set(1, .75, .5).multiplyScalar((day + dusk * 1.3) * (1 - st)); this.U.st.value = night * (1 - st); this.U.cl.value = lerp(.5, 1, st); this.U.fl.value = fl; this.dome.position.copy(cam.position); this.dome.visible = !inMine;
    const useSun = el > -.03, dir = useSun ? sd.clone() : md; if (useSun) dir.y = Math.max(dir.y, .16), dir.normalize();
    const col = useSun ? C(1, .62, .36).lerp(C(1, .93, .82), smooth(.05, .5, el)) : C(.55, .68, 1), I = useSun ? 3.3 * smooth(-.03, .25, el) : .62 * smooth(-.03, -.2, el);
    this.sun.color.copy(col); this.sun.intensity = inMine ? 0 : I * (1 - st * .8) + fl * 3;
    const ind = 1 - this.indoor * .5; this.hemi.color.copy(top).lerp(hor, .5).multiplyScalar(1.15).add(C(.02, .026, .04)); this.hemi.groundColor.copy(hor).multiply(C(.5, .42, .34)).add(C(.008, .008, .01)); this.hemi.intensity = inMine ? .5 : 2.5 * ind;
    const f = this.scene.fog; f.color.copy(inMine ? C(.012, .011, .01) : hor).multiplyScalar(inMine ? 1 : .92); f.density = inMine ? .021 : (.0052 + night * .0045 + dusk * .003 + st * .004) * this.mist;
    this.night = night; this.day = day; this.sunDir = sd;
    // ظل يتبع اللاعب بخطوات ثابتة كي لا يرتجف
    this.fr++; if (!inMine && (F || this.fr % 3 === 0)) { const g = 84 / this.sun.shadow.mapSize.x * 8, p = cam.position, x = Math.round(p.x / g) * g, z = Math.round(p.z / g) * g, y = heightAt(x, z); this.sun.target.position.set(x, y, z); this.sun.position.set(x + dir.x * 95, y + dir.y * 95, z + dir.z * 95); this.sun.target.updateMatrixWorld(); this.sun.shadow.needsUpdate = true; }
    this.lightDir = dir;
  }
}
function pineGeo(r) { // جذع + أغصان متدلية من بطاقات
  const pos = [], nor = [], uv = [], ix = [], H = 11; let n = 0;
  for (let l = 0; l < 14; l++) { const y = 1.6 + l * .66, R = lerp(3.1, .55, Math.pow(l / 13, .85)), k = l < 9 ? 7 : 5; for (let i = 0; i < k; i++) { const a = (i / k + l * .13 + (r() - .5) * .08) * 6.283, L = R * (.8 + r() * .4), W = L * .5, dr = .22 + r() * .22, c = Math.cos(a), s = Math.sin(a); for (let q = 0; q < 2; q++) { const tilt = q ? .75 : -.75, base = n; for (const [u, v] of [[0, -1], [0, 1], [.55, -1], [.55, 1], [1, -1], [1, 1]]) { const X = u * L, D = v * W * .5, yy = y + u * L * .18 - u * u * L * (dr + .2) + D * tilt * .5; pos.push(c * X - s * D, yy, s * X + c * D); const nx = c * .55, nz = s * .55; nor.push(nx, .82, nz); uv.push(u, v * .5 + .5); n++; } ix.push(base, base + 1, base + 2, base + 2, base + 1, base + 3, base + 2, base + 3, base + 4, base + 4, base + 3, base + 5); if (l > 8) break; } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const t = new THREE.CylinderGeometry(.03, .24, H, 8, 5); t.translate(0, H / 2 - .4, 0); const tu = t.attributes.uv; for (let i = 0; i < tu.count; i++) tu.setXY(i, tu.getX(i) * 2, tu.getY(i) * 9); return [g, t];
}
function deadGeo(r) { const out = []; const br = (a, d, L, R, q) => { const b = a.clone().addScaledVector(d, L), g = new THREE.CylinderGeometry(R * .6, R, L, q > 1 ? 4 : 7, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); out.push(g.toNonIndexed()); if (q < 4) for (let i = 0; i < (q ? 2 : 3) + (r() < .4 ? 1 : 0); i++) { const v = d.clone().add(new THREE.Vector3((r() - .5) * 1.7, (r() - .2) * .7, (r() - .5) * 1.7)).normalize(); br(b, v, L * (.6 + r() * .22), R * .6, q + 1); } }; br(new THREE.Vector3(0, -.3, 0), new THREE.Vector3(.06, 1, .03).normalize(), 2.7, .26, 0); let n = 0; for (const g of out) n += g.attributes.position.count; const G = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = new Float32Array(n * s); let o = 0; for (const g of out) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } G.setAttribute(k, new THREE.BufferAttribute(a, s)); } return G; }
export function buildForest(scene, q) {
  const r = rng(99), P = [], D = []; let tries = 0;
  while (P.length + D.length < q.trees && tries++ < 20000) {
    const x = (r() - .5) * 400, z = (r() - .5) * 400, R = Math.hypot(x, z); if (R < 34 || R > 206) continue; const den = fbm(x * .03 + 4, z * .03 + 8, 3); if (r() > smooth(.28, .6, den) * (R < 75 ? .35 : 1)) continue; if (roadDist(x, z) < 2.6 || Math.abs(x - riverX(z)) < 7) continue; let bad = false; for (const k in SITES) { const s = SITES[k]; if (Math.hypot(x - s.x, z - s.z) < s.r + 2.5) { bad = true; break; } } if (bad) continue;
    const sl = Math.hypot(heightAt(x + 2, z) - heightAt(x - 2, z), heightAt(x, z + 2) - heightAt(x, z - 2)) / 4; if (sl > 1.1) continue; for (const t of P) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < 7) { bad = true; break; } if (bad) continue; (r() < .13 ? D : P).push([x, z, r() * 6.28, .72 + r() * .75]);
  }
  const tex = pineTex(), leaf = new THREE.MeshStandardMaterial({ map: tex, alphaTest: .32, side: THREE.DoubleSide, roughness: .95, color: 0xd8ddc8 }), sway = s => { s.uniforms.uT = time; s.uniforms.uW = windU; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT,uW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{vec3 o=instanceMatrix[3].xyz;float a=uT*1.3+o.x*.13+o.z*.17,h=transformed.y*.09;transformed.x+=(sin(a)+.5*sin(a*2.3))*h*h*.16*uW;transformed.z+=cos(a*.8)*h*h*.12*uW;transformed.y+=sin(uT*4.+position.x*2.+o.x)*.025*uW*length(position.xz);}'); }; leaf.onBeforeCompile = sway;
  const m = new THREE.Matrix4(), e = new THREE.Euler(), Q = new THREE.Quaternion(), col = new THREE.Color(), sets = [];
  const place = (geos, L, mats) => { // تقسيم الغابة إلى قطاعات ليعمل القص خارج الشاشة
    const B = {}; for (const t of L) { const k = (Math.floor((t[0] + 220) / 74)) + '_' + (Math.floor((t[1] + 220) / 74)); (B[k] ??= []).push(t); }
    for (const k in B) geos.forEach((g, i) => { const I = new THREE.InstancedMesh(g, mats[i], B[k].length); B[k].forEach((t, j) => { e.set((t[3] - 1) * .05, t[2], (t[3] - 1) * -.06); m.compose(new THREE.Vector3(t[0], heightAt(t[0], t[1]) - .15, t[1]), Q.setFromEuler(e), new THREE.Vector3(t[3], t[3] * 1.12, t[3])); I.setMatrixAt(j, m); I.setColorAt(j, col.setHSL(.2 + (t[2] % 1) * .06, .15, .72 + (t[2] * 7 % 1) * .28)); }); I.castShadow = I.receiveShadow = true; I.computeBoundingSphere(); scene.add(I); sets.push(I); });
  };
  const g1 = pineGeo(r), g2 = pineGeo(r), half = P.length >> 1; place(g1, P.slice(0, half), [leaf, M.bark]); place(g2, P.slice(half), [leaf, M.bark]); place([deadGeo(r)], D, [M.bark]);
  for (const t of [...P, ...D]) addCollider({ x: t[0], z: t[1], r: .24 * t[3], tree: true });
  // صخور وشجيرات متناثرة
  const rg = new THREE.IcosahedronGeometry(1, 3), p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const f = .68 + fbm(p.getX(i) * 1.3 + 20 + p.getZ(i), p.getY(i) * 1.5 + 20 - p.getZ(i) * .6, 4) * .6; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * .72, p.getZ(i) * f); } rg.computeVertexNormals(); const L = []; for (let i = 0; i < 170; i++) { const x = (r() - .5) * 380, z = (r() - .5) * 380; if (Math.hypot(x, z) < 26 || roadDist(x, z) < 1.6) continue; let bad = false; for (const k in SITES) if (Math.hypot(x - SITES[k].x, z - SITES[k].z) < SITES[k].r) bad = true; if (bad) continue; const s = .25 + r() * r() * 1.8; L.push([x, z, r() * 6.28, s]); if (s > .5) addCollider({ x, z, r: s * .75, y0: -50, y1: heightAt(x, z) + s * .5 }); }
  place([rg], L, [M.rock]); return { trees: P, sets };
}
export class Grass {
  constructor(scene, count, terrain) {
    const S = 46, r = rng(31), g = new THREE.InstancedBufferGeometry(), pos = [], uv = [], ix = []; for (let k = 0; k < 2; k++) { const a = k * Math.PI / 2 + .3, c = Math.cos(a) * .5, s = Math.sin(a) * .5, b = pos.length / 3; pos.push(-c, 0, -s, c, 0, s, -c, 1, -s, c, 1, s); uv.push(0, 0, 1, 0, 0, 1, 1, 1); ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const o = new Float32Array(count * 4); for (let i = 0; i < count; i++) { o[i * 4] = r() * S; o[i * 4 + 1] = r() * S; o[i * 4 + 2] = r() * 6.28; o[i * 4 + 3] = .55 + r() * .6; } g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = count;
    const hf = new Uint16Array(N * N); for (let i = 0; i < N * N; i++) hf[i] = THREE.DataUtils.toHalfFloat(GRID[i]); const ht = new THREE.DataTexture(hf, N, N, THREE.RedFormat, THREE.HalfFloatType); ht.magFilter = ht.minFilter = THREE.LinearFilter; ht.needsUpdate = true;
    const U = this.U = { uC: { value: new THREE.Vector3() }, uH: { value: ht }, uM: { value: terrain.mask }, uT: time, uW: windU }; const m = new THREE.MeshStandardMaterial({ map: grassTex(), alphaTest: .4, side: THREE.DoubleSide, roughness: 1 });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aO;uniform vec3 uC;uniform sampler2D uH,uM;uniform float uT,uW;').replace('#include <begin_vertex>', `vec2 w=mod(aO.xy-uC.xz+${S / 2}.,${S}.)-${S / 2}.+uC.xz;float hh=texture2D(uH,((w+${HALF}.)/${2}.+.5)/${N}.).r;float gd=texture2D(uM,w/${HALF * 2}.+.5).g;
float ds=length(w-uC.xz);float sc=aO.w*smoothstep(.12,.55,gd)*smoothstep(${S / 2}.,${S / 2 - 7}.,ds);float cr=cos(aO.z),sr=sin(aO.z);vec3 transformed=vec3(position.x*cr-position.z*sr,position.y,position.x*sr+position.z*cr)*vec3(sc*1.15,sc*.8,sc*1.15);
float wv=sin(uT*1.7+w.x*.35+w.y*.2)+.5*sin(uT*3.9+w.x*1.1);transformed.x+=wv*.09*uW*position.y*sc;transformed.z+=wv*.05*uW*position.y*sc;vec2 aw=w-uC.xz;transformed.xz+=normalize(aw+.001)*smoothstep(.9,.1,ds)*position.y*.35*sc;transformed+=vec3(w.x,hh-.04,w.y);`); };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  update(c) { this.U.uC.value.copy(c); }
}
export class Rain {
  constructor(scene, n) {
    const r = rng(2), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); const o = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) o[i] = r(); g.setAttribute('o', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = n; this.U = { T: time, C: { value: new THREE.Vector3() }, a: { value: 0 }, c: { value: new THREE.Color() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute vec3 o;uniform float T;uniform vec3 C;varying float v;void main(){vec3 w=vec3(mod(o.x*24.-C.x+12.,24.)-12.+C.x,0.,mod(o.z*24.-C.z+12.,24.)-12.+C.z);w.y=C.y+9.-mod(o.y*16.+T*(13.+o.x*4.),16.);vec3 vd=normalize(w-cameraPosition),rt=normalize(cross(vd,vec3(0.,1.,0.)));w+=rt*position.x*.006+vec3(.06,1.,.03)*position.y*.55;v=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}', fragmentShader: 'uniform float a;uniform vec3 c;varying float v;void main(){gl_FragColor=vec4(c,a*.3*(1.-v));}' })); this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
  }
  update(p, amt, c) { this.mesh.visible = amt > .02; this.U.C.value.copy(p); this.U.a.value = amt; this.U.c.value.copy(c).multiplyScalar(1.6).addScalar(.06); }
}
/** ذرات غبار عائمة تظهر في ضوء الكشاف */
export class Dust {
  constructor(scene) { const n = 260, r = rng(6), g = new THREE.BufferGeometry(), p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = r(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.U = { T: time, C: { value: new THREE.Vector3() }, D: { value: new THREE.Vector3() }, a: { value: 0 } }; this.m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'uniform float T;uniform vec3 C,D;varying float v;void main(){vec3 w=mod(position*7.+vec3(T*.09,T*.03,T*.06)-C+3.5,7.)-3.5+C;vec3 d=w-C;float l=length(d);v=smoothstep(.88,.98,dot(d/l,D))*smoothstep(4.,1.,l)*smoothstep(.2,.6,l);vec4 m=viewMatrix*vec4(w,1.);gl_PointSize=7./-m.z;gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform float a;varying float v;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.93,.8)*smoothstep(.5,.0,d)*v*a,1.);}' })); this.m.frustumCulled = false; scene.add(this.m); }
  update(c, d, on) { this.U.C.value.copy(c); this.U.D.value.copy(d); this.U.a.value = on ? .4 : 0; this.m.visible = on; }
}
