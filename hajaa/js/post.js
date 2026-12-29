// معالجة الصورة: توهج، انسداد محيطي، تدرج لوني، حبيبات فيلم
import * as THREE from 'three';
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(r, q) {
    this.r = r; this.q = q; const o = { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...o, samples: q.msaa }); if (q.ao) { this.main.depthTexture = new THREE.DepthTexture(4, 4); this.main.depthTexture.type = THREE.UnsignedIntType; }
    this.mips = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: false })); this.ups = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: false }));
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad);
    const M = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: f, depthTest: false, depthWrite: false }); this.down = M({ t: { value: null }, p: { value: new THREE.Vector2() }, th: { value: 0 } }, 'varying vec2 v;uniform sampler2D t;uniform vec2 p;uniform float th;void main(){vec3 c=texture2D(t,v).rgb*.4;c+=(texture2D(t,v+p*vec2(1.,1.)).rgb+texture2D(t,v+p*vec2(-1.,1.)).rgb+texture2D(t,v+p*vec2(1.,-1.)).rgb+texture2D(t,v-p).rgb)*.15;c=min(c,vec3(20.));float l=max(c.r,max(c.g,c.b));c*=mix(1.,smoothstep(.75,1.7,l),th);gl_FragColor=vec4(c,1.);}');
    this.up = M({ a: { value: null }, b: { value: null }, p: { value: new THREE.Vector2() } }, 'varying vec2 v;uniform sampler2D a,b;uniform vec2 p;void main(){vec3 c=texture2D(a,v).rgb;vec3 s=texture2D(b,v).rgb*.28;s+=(texture2D(b,v+p*vec2(1.,0.)).rgb+texture2D(b,v-p*vec2(1.,0.)).rgb+texture2D(b,v+p*vec2(0.,1.)).rgb+texture2D(b,v-p*vec2(0.,1.)).rgb)*.18;gl_FragColor=vec4(c+s*.85,1.);}');
    this.U = { t: { value: null }, b: { value: null }, d: { value: null }, T: { value: 0 }, ex: { value: 1 }, hurt: { value: 0 }, fear: { value: 0 }, sat: { value: 1 }, fade: { value: 0 }, nt: { value: 0 }, asp: { value: 1 }, nf: { value: new THREE.Vector2(.05, 500) }, px: { value: new THREE.Vector2() } };
    this.fin = M(this.U, `varying vec2 v;uniform sampler2D t,b,d;uniform float T,ex,hurt,fear,sat,fade,nt,asp;uniform vec2 nf,px;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
${q.ao ? `float lz(vec2 u){float z=texture2D(d,u).r*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x));}
float ao(){float z=lz(v);if(z>60.)return 1.;float a=h(gl_FragCoord.xy)*6.283,o=0.;float R=.55/z;vec3 n;for(int i=0;i<10;i++){float f=float(i);float r=R*(.12+.88*(f+h(gl_FragCoord.yx+f))/10.);vec2 k=vec2(cos(a+f*2.4),sin(a+f*2.4)*asp)*r;float s1=z-lz(v+k),s2=z-lz(v-k);float c=max(0.,(s1+s2)*.5-.012*z*.5);o+=clamp(c*7.,0.,1.)*smoothstep(1.3,.3,abs(s1)+abs(s2));}return 1.-o/10.*.95*smoothstep(60.,25.,z);}` : 'float ao(){return 1.;}'}
void main(){vec2 c=v-.5;float r2=dot(c,c);vec2 u=v+c*r2*(-.03+fear*.05*sin(T*2.));float ca=.0012+hurt*.006+fear*.002;vec3 col=vec3(texture2D(t,u+c*ca*2.).r,texture2D(t,u).g,texture2D(t,u-c*ca*2.).b);col*=ao();col+=texture2D(b,u).rgb*.16;
col*=ex;float l=dot(col,vec3(.2126,.7152,.0722));vec3 nc=vec3(l*.72,l*.9,l*1.2);col=mix(col,mix(col,nc,.5),nt*smoothstep(.12,.0,l));col=mix(vec3(l),col,sat);col=aces(col);col=pow(col,vec3(1./2.2));col=mix(col,col*col*(3.-2.*col),.28);col=mix(col,col*vec3(1.03,1.,.93)+vec3(-.004,.002,.01),.8);
float g=(h(gl_FragCoord.xy+fract(T*7.)*vec2(311.,173.))-.5);col+=g*(.055-.03*l);col*=1.-smoothstep(.12,.62,r2)*(.72+fear*.35);col=mix(col,vec3(.22,.0,.0),hurt*smoothstep(.05,.45,r2)*.85);gl_FragColor=vec4(col*(1.-fade),1.);}`);
  }
  size(w, h) { this.main.setSize(w, h); let x = w, y = h; for (let i = 0; i < 5; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.mips[i].setSize(x, y); if (i < 4) this.ups[i].setSize(x, y); } this.U.asp.value = w / h; }
  pass(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  render(scene, cam, dt) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, cam); const auto = r.shadowMap.autoUpdate; let s = this.main; for (let i = 0; i < 5; i++) { this.down.uniforms.t.value = s.texture; this.down.uniforms.p.value.set(1 / s.width, 1 / s.height); this.down.uniforms.th.value = i ? 0 : 1; this.pass(this.down, this.mips[i]); s = this.mips[i]; }
    let b = this.mips[4]; for (let i = 3; i >= 0; i--) { this.up.uniforms.a.value = this.mips[i].texture; this.up.uniforms.b.value = b.texture; this.up.uniforms.p.value.set(1 / b.width, 1 / b.height); this.pass(this.up, this.ups[i]); b = this.ups[i]; }
    const U = this.U; U.t.value = this.main.texture; U.b.value = b.texture; U.d.value = this.main.depthTexture; U.T.value = (U.T.value + dt) % 1000; U.nf.value.set(cam.near, cam.far); this.pass(this.fin, null);
  }
}
