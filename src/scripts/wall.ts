/**
 * Le mur : des centaines de touches noires, et la lumière derrière.
 *
 * Une unité = une case du mur. x va vers la droite, y vers le fond, z vers l'œil ; le sol lumineux est à z = 0 et les
 * touches montent à H0. Les touches ordinaires sont dessinées en une fois (une instance par case) ; leur hauteur et la
 * lumière sous elles sont calculées ici, case par case, et envoyées au GPU dans une petite texture (« champ »). Les
 * touches qui portent quelque chose (le trou où l'on écrit, un logiciel, les repères) sont des `Key`.
 *
 * Rendu : scène en couleurs HDR anticrénelée → halo de lumière et profondeur de champ → écran. Aucune bibliothèque.
 */

export interface Key {
  /** Centre, en cases. */
  x: number;
  y: number;
  /** Demi-largeur et demi-profondeur, en cases. */
  w: number;
  d: number;
  /** Hauteur du dessus, au centre. */
  z: number;
  /** Pente du dessus : le fond se lève, l'écran se tourne vers le visiteur. */
  slope: number;
  radius: number;
  /** Lumière qui s'échappe autour d'elle, et faisceau qui monte du trou (1 : grand ouvert). */
  light: number;
  beam: number;
  /** Pendant qu'elle grandit (0 à 1), ses voisines s'enfoncent avant qu'elle les recouvre. */
  grow: number;
  /** Écran allumé (0 à 1) : sa lueur, sous l'image du logiciel que la page pose dessus. */
  screen: number;
}

export const H0 = 0.8;
const TAU = Math.PI * 2;
/** Part du halo dans l'image finale. */
const HALO = 0.045;

const VERT = `#version 300 es
precision highp float;precision highp sampler2D;
layout(location=0)in vec2 aD;layout(location=1)in vec2 aS;layout(location=2)in float aR;
uniform mat4 M;uniform sampler2D F;uniform vec4 G;uniform vec4 K,Q;uniform float S,BV;
out vec3 vP,vN;out vec2 vL;flat out vec4 vB;flat out vec2 vC;
void main(){
  vec2 c,b;float h,sl=0.,r=.22;
  if(S>1.5){vP=vec3(K.xy+K.zw*(aR<.5?vec2(0):aS),0.);vN=vec3(0,0,1);vL=vec2(0);vB=vec4(1);vC=vec2(0);gl_Position=M*vec4(vP,1);return;}
  if(S>.5){c=K.xy;b=K.zw-.03;h=Q.x;sl=Q.y;r=Q.z;}
  else{
    ivec2 i=ivec2(gl_InstanceID%int(G.z),gl_InstanceID/int(G.z));vec4 f=texelFetch(F,i,0);
    if(f.r<0.){gl_Position=vec4(2,2,2,1);return;}
    c=G.xy+vec2(i)+.5;b=vec2(.47);h=f.r;
  }
  float v=S>.5?BV*1.6:BV;
  float inset=aR<1.5?v:aR<2.5?v*.3:0.,drop=aR<1.5?0.:aR<2.5?v*.3:v;
  vec2 l=aR<.5?vec2(0):aS*(b-r)+aD*(r-inset);
  vec3 up=normalize(vec3(0,-sl,1));
  vN=aR<1.5?up:aR<2.5?normalize(up+vec3(aD,0)):vec3(aD,0);
  float z=h+l.y*sl;vP=vec3(c+l,aR>3.5?0.:z-drop);vL=l;vB=vec4(b,h,r);vC=c;gl_Position=M*vec4(vP,1);
}`;

const COMMON = `
const vec3 CY=vec3(.012,.60,.88);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 lum(float e){return CY*e+vec3(.75,.95,1.)*max(e-.75,0.)*.30;}`;

const FRAG = `#version 300 es
precision highp float;precision highp sampler2D;
in vec3 vP,vN;in vec2 vL;flat in vec4 vB;flat in vec2 vC;out vec4 O;
uniform sampler2D F;uniform vec4 G;uniform vec3 E;uniform vec3 Z;uniform float S,BV;uniform vec4 K,Q;uniform vec4 Y;uniform vec4 T;
${COMMON}
float rr(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec3 env(vec3 r){
  float a=exp(-pow((r.z-.52)*3.4,2.))*smoothstep(0.,.6,r.y)*exp(-pow((r.x-T.x)*1.5,2.));
  return vec3(.72,.86,1.)*(a*.17+exp(-pow((r.z-.97)*4.,2.))*.010);
}
void main(){
  vec3 v=vP-E;float d=length(v);v/=d;vec3 n=normalize(vN),c;vec2 p=vP.xy;
  vec4 f=texture(F,(p-G.xy)/G.zw);float e=f.g,fog=length((p-Y.xy)*vec2(.62,.8));
  if(S>1.5){c=lum(e*1.7);}
  else if(n.z>.35){
    vec2 b=vB.xy;float r=vB.w,edge=-rr(vL,b,r),h=vB.z;
    vec2 q=vec2(.004,0);vec2 g=normalize(vec2(rr(vL+q.xy,b,r)-rr(vL-q.xy,b,r),rr(vL+q.yx,b,r)-rr(vL-q.yx,b,r))+1e-6);
    n=normalize(n+vec3(-vL/b*(S>.5?.02:.05),0.));
    float bev=1.-smoothstep(.45,.999,n.z);
    vec3 re=reflect(v,n);float fr=.045+.955*pow(1.-max(dot(n,-v),0.),5.);
    c=vec3(.0011,.0012,.0014)+env(re)*fr*1.8*(.86+.28*hash(floor(p*90.)))+env(re)*bev*.22;
    vec2 dl=b-abs(vL);
    if(S<.5){
      ivec2 id=ivec2(floor(vC-G.xy));
      float ox=max(texelFetch(F,id+ivec2(sign(vL.x),0),0).a-h,0.),oy=max(texelFetch(F,id+ivec2(0,sign(vL.y)),0).a-h,0.);
      float a=ox*exp(-dl.x*4.)+oy*exp(-dl.y*4.);c*=1.-min(a*1.1,.8);c+=lum(e)*a*.09;
    }
    vec2 to=normalize(K.xy-p+1e-4);
    c+=CY*f.b*(S>.5?.18:1.+5.*bev*max(dot(g,to),0.));
    c+=lum(e)*smoothstep(.045,0.,edge)*.12;
    if(S>.5)c+=lum(e*smoothstep(.62,.35,vB.z))*exp(-edge*7.)*.55;
    // Écran allumé : une lueur blanche sous l'image que la page pose dessus.
    if(S>.5&&Q.w>0.)c=mix(c,vec3(.62,.72,.80)*Q.w,smoothstep(.05,.14,edge));
  }else{
    float hn=texelFetch(F,ivec2(floor(p+n.xy*.5-G.xy)),0).a,top=vB.z+vL.y*Q.y*step(.5,S),up=vP.z-min(hn,top);
    float li=up>0.?exp(-up*3.6):1.+min(-up,.7)*1.4;
    c=vec3(.0014)+lum(e*li)+env(reflect(v,n))*(.04+.96*pow(1.-max(dot(n,-v),0.),5.))*.6;
  }
  c+=Z*exp(-max(rr(p-K.xy,K.zw,.3),0.)*.42)*(n.z>.35&&S<.5?1.:0.)*(.4+.6*smoothstep(1.,-3.,p.y-K.y));
  c*=exp(-pow(max(fog-3.5,0.)*Y.z,1.9))*Y.w;
  // Écrit compressé : les bords très lumineux restent lisses après l'anticrénelage.
  O=vec4(c/(1.+max(c.r,max(c.g,c.b))),d);
}`;

const SCREEN = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;

/** Réduction de moitié ; au premier passage, décompresse les couleurs. */
const DOWN = `#version 300 es
precision highp float;out vec4 O;uniform sampler2D A;uniform vec2 D;uniform float first;
vec3 g(vec2 u){vec3 c=texture(A,u).rgb;return first>.5?c/max(1.-max(c.r,max(c.g,c.b)),.02):c;}
void main(){vec2 u=gl_FragCoord.xy*D,p=D*.5;O=vec4((g(u)*4.+g(u-p)+g(u+p)+g(u+p*vec2(1,-1))+g(u+p*vec2(-1,1)))/8.,1);}`;

const UP = `#version 300 es
precision highp float;out vec4 O;uniform sampler2D A,B;uniform vec2 D;
void main(){vec2 u=gl_FragCoord.xy*D,p=1./vec2(textureSize(A,0));vec4 a=texture(A,u)*4.;
a+=2.*(texture(A,u+vec2(p.x,0))+texture(A,u-vec2(p.x,0))+texture(A,u+vec2(0,p.y))+texture(A,u-vec2(0,p.y)));
a+=texture(A,u+p)+texture(A,u-p)+texture(A,u+p*vec2(1,-1))+texture(A,u+p*vec2(-1,1));O=a/16.*.92+texture(B,u);}`;

/** Le faisceau qui monte du trou : intégré le long du regard, il s'évase et s'éteint en montant. */
const BEAM = `#version 300 es
precision highp float;out vec4 O;uniform vec2 R;uniform vec3 E,L;uniform mat3 C;uniform vec4 K;uniform vec2 P;
${COMMON}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y-L.yz;vec3 rd=normalize(C*vec3(uv,L.x)),a=vec3(0);
  if(rd.z>-.02){O=vec4(0);return;}
  float t0=max((8.-E.z)/rd.z,0.),t1=(P.y-E.z)/rd.z,dt=(t1-t0)/22.,j=.4+.2*hash(gl_FragCoord.xy);
  for(int i=0;i<22;i++){vec3 s=E+rd*(t0+dt*(float(i)+j));float z=max(s.z-P.y,0.);
    vec2 d=max(abs(s.xy-K.xy)-vec2(K.z*(.92+z*.02),K.w*.6),0.)/(.18+z*.30);a+=CY*exp(-dot(d,d)-z*.42)/(1.+z*.13)*smoothstep(.1,1.5,z);}
  O=vec4(a*dt*P.x*.1,0);
}`;

const FINAL = `#version 300 es
precision highp float;out vec4 O;uniform sampler2D A,B;uniform vec2 R;uniform vec4 V;uniform float N,J;
${COMMON}
vec3 d(vec3 c){return c/max(1.-max(c.r,max(c.g,c.b)),.02);}
float coc(float z){return clamp(abs(z-V.x)/V.x-V.z,0.,1.)*V.y*R.y;}
void main(){
  vec2 u=gl_FragCoord.xy/R;vec4 s=texture(A,u);vec3 a=d(s.rgb);float r=coc(s.a),w=1.;
  if(r>.7){float j=hash(gl_FragCoord.xy)*6.283;
    for(int i=1;i<22;i++){float f=sqrt(float(i)/22.)*r,t=float(i)*2.39996+j;vec4 q=texture(A,u+vec2(cos(t),sin(t))*f/R);
      float k=smoothstep(f-1.5,f+.5,coc(q.a)+1.);a+=min(d(q.rgb),vec3(6))*k;w+=k;}a/=w;}
  a+=texture(B,u).rgb*V.w;float y=1.-(1.-u.y)*J;
  a*=1.2*(.05+.95*smoothstep(.02-.8*(J-1.),.19,y))*(.22+.78*smoothstep(1.,.80,y))*smoothstep(1.,.96,y);a=(a*(2.51*a+.03))/(a*(2.43*a+.59)+.14);
  a=pow(clamp(a,0.,1.),vec3(1./2.2));O=vec4(a+(hash(gl_FragCoord.xy+N)-.5)/170.,1);
}`;

interface Target {
  t: WebGLTexture;
  f: WebGLFramebuffer;
  w: number;
  h: number;
}
/** Une vague : d'où elle part (un point, ou le bord d'une touche), depuis quand, avec quelle force. */
interface Ring {
  x: number;
  y: number;
  w: number;
  d: number;
  age: number;
  force: number;
}
export interface View {
  /** Élévation de l'œil (degrés), focale (en hauteurs d'écran), distance, point visé. */
  el: number;
  focal: number;
  dist: number;
  tx: number;
  ty: number;
  /** Décalage de l'image, en hauteurs d'écran : place le point visé sans déformer. */
  sx: number;
  sy: number;
  /** Taille du flou loin du sujet, et portée de la vue avant le noir. */
  blur: number;
  fog: number;
}

type P2 = [number, number];

export class Wall {
  view: View = { el: 42, focal: 2.4, dist: 30, tx: 0, ty: 0, sx: 0, sy: -0.17, blur: 0.018, fog: 0.125 };
  /** Clarté générale : 0, noir ; 1, allumé. */
  power = 1;
  /** Anticrénelage : échantillons par pixel. */
  samples = 4;
  /** Où tombe le reflet du studio (gauche −1, droite +1) : suit le pointeur. */
  sheen = 0;
  /** La première touche est celle du visiteur. */
  keys: Key[] = [];
  /** Lumière d'un écran allumé sur le mur (rouge, vert, bleu). */
  spill: [number, number, number] = [0, 0, 0];
  width = 1;
  height = 1;
  /** Ce dont le mur dépasse la page en bas, en pixels CSS : il continue sous la barre du navigateur. */
  below = 0;
  time = 0;

  /** Absent : l'appareil ne sait pas dessiner le mur. Les calculs de perspective, eux, marchent toujours. */
  gl: WebGL2RenderingContext | null;
  private prog!: Record<"scene" | "down" | "up" | "beam" | "final", { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }>;
  private mesh!: { vao: WebGLVertexArrayObject; n: number };
  private field?: WebGLTexture;
  private half = true;
  private multi?: { f: WebGLFramebuffer; c: WebGLRenderbuffer; d: WebGLRenderbuffer; w: number; h: number };
  private scene?: Target;
  private chain: Target[] = [];
  private ups: Target[] = [];

  private x0 = 0;
  private y0 = 0;
  private nx = 0;
  private ny = 0;
  private z = new Float32Array(0);
  private v = new Float32Array(0);
  private out = new Float32Array(0);
  private noise = new Float32Array(0);
  /** 1 : la petite touche est en place ; 0 : enfoncée, une grande a pris la place. */
  private rise = new Float32Array(0);
  private under = new Uint8Array(0);
  private rings: Ring[] = [];
  private pointer = { x: 0, y: 0, on: 0, want: 0 };
  private left = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false });
    try {
      this.init();
    } catch (e) {
      // Un pilote refuse un shader : la page se passe du mur.
      console.warn(e);
      this.gl = null;
    }
  }

  /** (Re)crée tout ce qui vit dans le GPU : au départ, et après une perte de contexte. */
  init() {
    const { gl } = this;
    if (!gl) return;
    // Des couleurs sur 16 bits quand l'appareil sait en faire (presque tous) ; sinon 8 bits, avec un peu de grain.
    this.half = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = (vs: string, fs: string) => {
      const p = gl.createProgram();
      const a = shader(gl.VERTEX_SHADER, vs);
      const b = shader(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, a);
      gl.attachShader(p, b);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
        throw new Error(gl.getProgramInfoLog(p) || gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || "shader");
      const u: Record<string, WebGLUniformLocation | null> = {};
      for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
        const name = gl.getActiveUniform(p, i)!.name;
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    this.prog = {
      scene: program(VERT, FRAG),
      down: program(SCREEN, DOWN),
      up: program(SCREEN, UP),
      beam: program(SCREEN, BEAM),
      final: program(SCREEN, FINAL),
    };

    // Une touche : un carré aux coins ronds, une arête douce, quatre flancs.
    const seg = 5;
    const ring: number[] = [];
    for (let q = 0; q < 4; q++)
      for (let i = 0; i <= seg; i++) {
        const a = ((q + i / seg) * TAU) / 4;
        ring.push(Math.cos(a), Math.sin(a), q === 0 || q === 3 ? 1 : -1, q < 2 ? 1 : -1);
      }
    const per = ring.length / 4;
    const data: number[] = [0, 0, 0, 0, 0];
    for (let r = 1; r <= 4; r++) for (let i = 0; i < per; i++) data.push(...ring.slice(i * 4, i * 4 + 4), r);
    const index: number[] = [];
    for (let i = 0; i < per; i++) {
      const j = (i + 1) % per;
      index.push(0, 1 + i, 1 + j);
      for (let r = 0; r < 3; r++) {
        const a = 1 + r * per;
        const b = a + per;
        index.push(a + i, b + i, a + j, a + j, b + i, b + j);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    for (const [i, size, at] of [[0, 2, 0], [1, 2, 8], [2, 1, 16]] as const) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 20, at);
    }
    gl.bindVertexArray(null);
    this.mesh = { vao, n: index.length };

    this.field = undefined;
    this.multi = undefined;
    this.scene = undefined;
    this.chain = [];
    this.ups = [];
    this.nx = 0;
  }

  // ---------- L'œil ----------

  private camera() {
    const { el, focal, dist, tx, ty, sx, sy } = this.view;
    const a = (el * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { eye: [tx, ty - c * dist, H0 + s * dist] as const, u: [0, s, c] as const, f: [0, c, -s] as const, focal, sx, sy };
  }

  /** Point du mur → pixels CSS. */
  project(x: number, y: number, z: number): P2 {
    const { eye, u, f, focal, sx, sy } = this.camera();
    const dx = x - eye[0];
    const dy = y - eye[1];
    const dz = z - eye[2];
    const depth = f[1] * dy + f[2] * dz;
    return [
      this.width / 2 + ((dx * focal) / depth + sx) * this.height,
      this.height / 2 - (((u[1] * dy + u[2] * dz) * focal) / depth + sy) * this.height,
    ];
  }

  /** Pixels CSS → point du mur, à la hauteur z. */
  locate(px: number, py: number, z = H0): P2 {
    const { eye, u, f, focal, sx, sy } = this.camera();
    const a = (px - this.width / 2) / this.height - sx;
    const b = -(py - this.height / 2) / this.height - sy;
    const dy = u[1] * b + f[1] * focal;
    const dz = u[2] * b + f[2] * focal;
    const t = dz < -1e-3 ? (z - eye[2]) / dz : 1e3;
    return [eye[0] + a * t, eye[1] + dy * t];
  }

  /** Les quatre coins du dessus d'une touche, en pixels CSS : haut gauche, haut droite, bas droite, bas gauche. */
  corners(k: Key): [P2, P2, P2, P2] {
    const far = k.z + k.d * k.slope;
    const near = k.z - k.d * k.slope;
    return [
      this.project(k.x - k.w, k.y + k.d, far),
      this.project(k.x + k.w, k.y + k.d, far),
      this.project(k.x + k.w, k.y - k.d, near),
      this.project(k.x - k.w, k.y - k.d, near),
    ];
  }

  /** Pose un élément de la page sur le dessus d'une touche : son rectangle (w × h px) épouse la perspective. */
  lay(el: HTMLElement, k: Key, w: number, h: number) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = this.corners(k);
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const sx = x0 - x1 + x2 - x3;
    const sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / den;
    const i = (dx1 * sy - sx * dy1) / den;
    const m = [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + i * x3) / h, (y3 - y0 + i * y3) / h, 0, i / h, 0, 0, 1, 0, x0, y0, 0, 1];
    el.style.transform = `matrix3d(${m.map((n) => +n.toFixed(7)).join()})`;
    // Loin du centre, la perspective penche les lettres : on en redresse les deux tiers.
    const lean = ((x0 + x1 - x2 - x3) / 2 / h) * ((2 * w) / (x1 - x0 + x2 - x3));
    el.style.setProperty("--skew", `${((Math.atan(lean * 0.68) * 180) / Math.PI).toFixed(2)}deg`);
  }

  // ---------- Le mouvement ----------

  /** Une vague part d'un point, ou du tour d'une touche. */
  wave(x: number, y: number, force: number, w = 0, d = 0) {
    this.rings.push({ x, y, w, d, age: 0, force });
    if (this.rings.length > 5) this.rings.shift();
  }

  /** Le doigt ou le pointeur se pose sur le mur (en pixels CSS), ou s'en va. */
  touch(at?: P2, force = 1) {
    this.pointer.want = at ? force : 0;
    if (at) {
      const [x, y] = this.locate(...at);
      if (this.pointer.on < 0.02) Object.assign(this.pointer, { x, y });
      Object.assign(this.pointer, { tx: x, ty: y });
    }
  }

  /** Le mur bouge-t-il encore ? */
  get busy() {
    return this.left > 0 || this.rings.length > 0 || this.pointer.on > 0.01 || this.pointer.want > 0;
  }

  /** Une case par touche visible, aux mesures de l'écran. */
  private fit() {
    const margin = 1.5;
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    const bottom = this.height + this.below;
    for (const [px, py] of [[0, 0], [this.width, 0], [0, bottom], [this.width, bottom]] as P2[])
      for (const z of [0, H0 + 1]) {
        const [x, y] = this.locate(px, py, z);
        const far = this.view.ty + 26;
        const k = y > far || y < -1e3 ? 26 / Math.max(1, Math.abs(y)) : 1;
        x0 = Math.min(x0, x * k);
        x1 = Math.max(x1, x * k);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, Math.min(y, far));
      }
    x0 = Math.max(-34, Math.floor(x0 - margin));
    x1 = Math.min(34, Math.ceil(x1 + margin));
    y0 = Math.max(-24, Math.floor(y0 - margin));
    y1 = Math.min(30, Math.ceil(y1 + margin));
    if (this.nx && x0 >= this.x0 && y0 >= this.y0 && x1 <= this.x0 + this.nx && y1 <= this.y0 + this.ny) return;
    this.x0 = x0;
    this.y0 = y0;
    this.nx = x1 - x0;
    this.ny = y1 - y0;
    const n = this.nx * this.ny;
    this.z = new Float32Array(n);
    this.v = new Float32Array(n);
    this.out = new Float32Array(n * 4);
    this.rise = new Float32Array(n).fill(1);
    this.under = new Uint8Array(n);
    this.noise = Float32Array.from({ length: n }, (_, i) => {
      const s = Math.sin((i % this.nx) * 127.1 + ((i / this.nx) | 0) * 311.7 + x0 * 7.3 + y0 * 3.1) * 43758.5453;
      return (s - Math.floor(s) - 0.5) * 0.014;
    });
    const { gl } = this;
    if (!gl) return;
    if (this.field) gl.deleteTexture(this.field);
    this.field = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, this.nx, this.ny, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }

  /** Avance de `dt` secondes : chaque touche est un ressort, tiré par ses voisines, enfoncé par le doigt. */
  step(dt: number) {
    if (!this.nx) this.fit();
    this.time += dt;
    const { z, v, nx, ny, x0, y0, pointer: p } = this;
    p.on += (p.want - p.on) * Math.min(1, dt * (p.want ? 14 : 7));
    const at = p as typeof p & { tx?: number; ty?: number };
    if (at.tx !== undefined) {
      p.x += (at.tx - p.x) * Math.min(1, dt * 18);
      p.y += (at.ty! - p.y) * Math.min(1, dt * 18);
    }
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < 3.4);
    const n = Math.max(1, Math.ceil(dt * 120));
    const h = Math.min(dt / n, 1 / 60);
    let energy = 0;
    for (let s = 0; s < n; s++) {
      energy = 0;
      for (let j = 0, k = 0; j < ny; j++)
        for (let i = 0; i < nx; i++, k++) {
          const c = z[k]!;
          const lap = (i ? z[k - 1]! : 0) + (i < nx - 1 ? z[k + 1]! : 0) + (j ? z[k - nx]! : 0) + (j < ny - 1 ? z[k + nx]! : 0) - 4 * c;
          let a = 42 * lap - 60 * c - 7 * v[k]!;
          if (p.on > 0.004) {
            const dx = x0 + i + 0.5 - p.x;
            const dy = y0 + j + 0.5 - p.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 14) a -= 190 * p.on * Math.exp(-d2 * 0.42);
          }
          v[k] = v[k]! + a * h;
          energy += Math.abs(a) * 0.002 + Math.abs(v[k]!);
        }
      for (let k = 0; k < z.length; k++) z[k] = z[k]! + v[k]! * h;
    }
    // Une grande touche arrive : les petites plongent. Elle s'en va : elles remontent.
    for (let k = 0; k < this.rise.length; k++) {
      const goal = this.under[k] ? 0 : 1;
      const gap = goal - this.rise[k]!;
      if (gap) {
        this.rise[k] = Math.abs(gap) < 0.004 ? goal : this.rise[k]! + gap * Math.min(1, dt * (goal ? 7 : 22));
        energy += 1;
      }
    }
    this.left = energy > 0.6 ? 0.3 : Math.max(0, this.left - dt);
  }

  /** Hauteur et lumière de chaque case, pour le GPU : hauteur dessinée (−1, cachée), lumière, halo, hauteur vue par ses voisines. */
  private fill() {
    const { nx, ny, x0, y0, z, v, out, noise, rise, under, rings, keys, time: t, pointer: p } = this;
    for (let j = 0, k = 0; j < ny; j++) {
      const y = y0 + j + 0.5;
      const sy = Math.sin(y * 0.27 - t * 0.5);
      const w1 = t * 0.7 + Math.sin(y * 0.21 + t * 0.3) * 1.3;
      for (let i = 0; i < nx; i++, k++) {
        const x = x0 + i + 0.5;
        let h = H0 + noise[k]! + z[k]! + 0.05 * Math.sin(x * 0.35 + w1) * sy + 0.03 * Math.sin(x * 0.2 - y * 0.33 + t * 0.9);
        let e = 0.005 + Math.min(1.4, Math.abs(z[k]!) * 0.9 + Math.abs(v[k]!) * 0.05);
        let halo = 0;
        for (const r of rings) {
          const d = Math.hypot(Math.max(0, Math.abs(x - r.x) - r.w), Math.max(0, Math.abs(y - r.y) - r.d) * 1.04);
          const f = d - r.age * 13;
          if (f > 7 || f < -14) continue;
          // Au ras de la touche, la vague naît : elle ne passe pas devant ce qui y est écrit.
          const env = Math.exp(-d * 0.028) * r.force * Math.min(1, r.age * 9) * (r.w ? Math.min(1, 0.12 + d * 0.24) : 1);
          const crest = Math.exp(-f * f * 0.13);
          h += env * (crest * 0.95 - 0.55 * Math.exp(-(f + 4) * (f + 4) * 0.1));
          e += env * (0.34 + 0.66 * Math.exp(-d * 0.16)) * (crest * 1.15 + 0.4 * Math.exp(-(f + 3) * (f + 3) * 0.06));
        }
        if (p.on > 0.01) e += p.on * 0.42 * Math.exp(-((x - p.x) ** 2 + (y - p.y) ** 2) * 0.16);
        let seen = -1;
        for (const q of keys) {
          if (q.z < 0.03) continue;
          const dx = Math.max(Math.abs(x - q.x) - q.w, 0);
          const dy = Math.max(Math.abs(y - q.y) - q.d, 0);
          const d = Math.hypot(dx, dy);
          if (!d) seen = Math.max(seen, q.z);
          else if (q.grow && d < 1.2) h -= q.grow * 0.7 * (1 - d / 1.2);
          if (q.light && d < 9) {
            e += q.light * Math.exp(-Math.max(0, d - 0.25) * 1.5);
            halo += q.light * 0.03 * Math.exp(-d * 0.62) * (y > q.y ? 1 : 0.6);
          }
        }
        const o = k * 4;
        const up = rise[k]!;
        under[k] = seen < 0 ? 0 : 1;
        h = Math.max(0.05, h * up);
        if (seen >= 0) h = Math.min(h, seen - 0.05);
        out[o] = h < 0.09 ? -1 : h;
        out[o + 1] = e;
        out[o + 2] = halo;
        out[o + 3] = Math.max(h, seen);
      }
    }
  }

  // ---------- L'image ----------

  private target(w: number, h: number): Target {
    const gl = this.gl!;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.half ? gl.RGBA16F : gl.RGBA8, w, h);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }

  /** Taille de l'image : `scale` pixels calculés par pixel CSS. */
  resize(width: number, height: number, scale: number, below = 0) {
    this.width = width;
    this.height = height;
    this.below = below;
    this.fit();
    const w = Math.max(2, Math.round(width * scale));
    const h = Math.max(2, Math.round((height + below) * scale));
    if (this.canvas.width === w && this.canvas.height === h && this.scene) return;
    this.canvas.width = w;
    this.canvas.height = h;
    const { gl } = this;
    if (!gl || gl.isContextLost()) return;
    for (const t of [this.scene, ...this.chain, ...this.ups]) if (t) (gl.deleteTexture(t.t), gl.deleteFramebuffer(t.f));
    if (this.multi) (gl.deleteFramebuffer(this.multi.f), gl.deleteRenderbuffer(this.multi.c), gl.deleteRenderbuffer(this.multi.d));
    const format = this.half ? gl.RGBA16F : gl.RGBA8;
    const samples = Math.min(this.samples, (gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array)[0] ?? 0);
    const c = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, c);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
    const d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    this.multi = { f, c, d, w, h };
    this.scene = this.target(w, h);
    this.chain = [];
    this.ups = [];
    for (let i = 0, cw = w >> 1, ch = h >> 1; i < 7 && Math.min(cw, ch) > 6; i++, cw >>= 1, ch >>= 1) {
      this.chain.push(this.target(cw, ch));
      this.ups.push(this.target(cw, ch));
    }
  }

  draw() {
    const { gl, scene, multi, prog } = this;
    if (!gl || !scene || !multi || gl.isContextLost()) return;
    this.fit();
    this.fill();
    const { eye, u, f, ...lens } = this.camera();
    // L'image est plus haute que la page : même perspective, dans un cadre qui descend plus bas.
    const tall = this.height + this.below;
    const k = this.height / tall;
    const [focal, sx, sy] = [lens.focal * k, lens.sx * k, lens.sy * k + (1 - k) / 2];
    const aspect = this.width / tall;
    const to = (t: { f: WebGLFramebuffer; w: number; h: number } | null) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null);
      gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height);
    };
    const bind = (t: WebGLTexture, unit = 0) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    };

    // 1. Le mur
    bind(this.field!, 0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.nx, this.ny, gl.RGBA, gl.FLOAT, this.out);
    to(multi);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 200);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const S = prog.scene.u;
    gl.useProgram(prog.scene.p);
    const near = 2;
    const far = 160;
    const A = (far + near) / (far - near);
    const B = (-2 * far * near) / (far - near);
    // Colonnes de la matrice : (x, y, z, 1) → espace de découpe, avec le décalage de l'objectif.
    const col = (r: number, up: number, fw: number, w: number) => [
      (2 * (focal * r + sx * fw)) / aspect,
      2 * (focal * up + sy * fw),
      A * fw + (w ? B : 0),
      fw,
    ];
    const e = [-eye[0], -eye[1], -eye[2]] as const;
    gl.uniformMatrix4fv(S.M!, false, [
      ...col(1, 0, 0, 0),
      ...col(0, u[1], f[1], 0),
      ...col(0, u[2], f[2], 0),
      ...col(e[0], u[1] * e[1] + u[2] * e[2], f[1] * e[1] + f[2] * e[2], 1),
    ]);
    const hero = this.keys[0];
    gl.uniform1i(S.F!, 0);
    gl.uniform4f(S.G!, this.x0, this.y0, this.nx, this.ny);
    gl.uniform3f(S.E!, ...eye);
    gl.uniform3f(S.Z!, ...this.spill);
    gl.uniform1f(S.BV!, 0.05);
    gl.uniform4f(S.Y!, 0, 0, this.view.fog, this.power);
    gl.uniform4f(S.T!, this.sheen, 0, 0, 0);
    gl.uniform4f(S.K!, hero?.x ?? 0, hero?.y ?? 0, hero?.w ?? 0, hero?.d ?? 0);
    gl.uniform4f(S.Q!, 0, 0, 0, 0);
    gl.uniform1f(S.S!, 0);
    gl.bindVertexArray(this.mesh.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.mesh.n, gl.UNSIGNED_SHORT, 0, this.nx * this.ny);
    // Le sol de lumière, au fond des interstices
    gl.uniform1f(S.S!, 2);
    gl.uniform4f(S.K!, this.x0 + this.nx / 2, this.y0 + this.ny / 2, this.nx / 2, this.ny / 2);
    gl.drawElements(gl.TRIANGLES, this.mesh.n, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(S.S!, 1);
    for (const k of this.keys) {
      if (k.z < 0.03) continue;
      gl.uniform4f(S.K!, k.x, k.y, k.w, k.d);
      gl.uniform4f(S.Q!, k.z, k.slope, k.radius, k.screen);
      gl.drawElements(gl.TRIANGLES, this.mesh.n, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multi.f);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.f);
    gl.blitFramebuffer(0, 0, scene.w, scene.h, 0, 0, scene.w, scene.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

    // 2. Le halo : l'image réduite, puis agrandie en s'additionnant
    gl.useProgram(prog.down.p);
    gl.uniform1i(prog.down.u.A!, 0);
    let from = scene;
    this.chain.forEach((t, i) => {
      bind(from.t);
      to(t);
      gl.uniform2f(prog.down.u.D!, 1 / t.w, 1 / t.h);
      gl.uniform1f(prog.down.u.first!, i ? 0 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      from = t;
    });
    gl.useProgram(prog.up.p);
    gl.uniform1i(prog.up.u.A!, 0);
    gl.uniform1i(prog.up.u.B!, 1);
    for (let i = this.chain.length - 2; i >= 0; i--) {
      const t = this.ups[i]!;
      bind(from.t, 0);
      bind(this.chain[i]!.t, 1);
      to(t);
      gl.uniform2f(prog.up.u.D!, 1 / t.w, 1 / t.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      from = t;
    }

    // 3. Le faisceau, ajouté au halo
    const lit = this.keys.filter((k) => k.beam > 0.004);
    if (lit.length) {
      const b = prog.beam;
      gl.useProgram(b.p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      to(from);
      gl.uniform2f(b.u.R!, from.w, from.h);
      gl.uniform3f(b.u.E!, ...eye);
      gl.uniform3f(b.u.L!, focal, sx, sy);
      gl.uniformMatrix3fv(b.u.C!, false, [1, 0, 0, ...u, ...f]);
      for (const k of lit) {
        gl.uniform4f(b.u.K!, k.x, k.y, k.w, k.d);
        gl.uniform2f(b.u.P!, (k.beam * this.power) / HALO, Math.max(0, k.z - 0.1));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
    }

    // 4. L'objectif : flou loin du sujet, halo, pellicule
    const F = prog.final;
    gl.useProgram(F.p);
    bind(scene.t, 0);
    bind(from.t, 1);
    to(null);
    gl.uniform1i(F.u.A!, 0);
    gl.uniform1i(F.u.B!, 1);
    gl.uniform2f(F.u.R!, this.canvas.width, this.canvas.height);
    // La profondeur est rangée dans la transparence : sur 8 bits, elle ne tient pas, et tout serait flou.
    gl.uniform4f(F.u.V!, this.view.dist, this.half ? this.view.blur * k : 0, 0.05, HALO);
    gl.uniform1f(F.u.N!, (this.time * 7.31) % 1);
    gl.uniform1f(F.u.J!, 1 / k);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
