/**
 * Le verre. Un seul triangle plein écran ; pour chaque pixel, on suit le rayon à travers des plaques parallèles aux coins
 * arrondis : entrée, réfraction, sortie, plaque suivante… Les intersections sont exactes (pas de pas successifs), donc
 * le calcul reste léger. Ce que le rayon atteint à la fin : la lumière du studio, la lueur, et le titre de la page.
 * Repère : x à droite, y vers le bas, z vers le regard, comme en CSS. Unité : celle de la scène.
 */
export const MAX = 9;

export const VERTEX = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
#define MAX ${MAX}
uniform vec2 uRes, uCenter;
uniform float uU, uCam, uEnergy, uLight;
uniform mat4 uInv, uWorld;
uniform mat3 uRot;
uniform int uN, uSamples;
uniform vec4 uRect[MAX];   // centre x, y, demi-largeur, demi-hauteur
uniform vec4 uGeo[MAX];    // z du dessus, épaisseur, rayon, présence
uniform vec4 uMat[MAX];    // couleur, opacité (0 verre, 1 plein)
uniform vec3 uGlow, uGlow2, uMin, uMax;
uniform sampler2D uText;
uniform vec4 uTextBox;     // le titre à l'écran : x, y, largeur, hauteur (pixels)
uniform float uTextK;
out vec4 outColor;

const float IOR = 1.46;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float roundRect(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }

// Le studio : une grande boîte à lumière douce au-dessus, un tube net à gauche, un panneau coloré à droite, un liseré
// derrière et la seconde teinte qui remonte du sol. Tout est en dégradé : une face plane n'est jamais un aplat.
vec3 studio(vec3 d){
  vec3 c = vec3(0.);
  if (d.y < -.02) {
    vec2 q = d.xz / -d.y;
    c += vec3(1., .985, .96) * (4.2 * exp(-dot(q - vec2(-.38, -.55), q - vec2(-.38, -.55)) * 3.2) + 3.6 * smoothstep(1.5, .9, abs(q.x)) * smoothstep(.12, .05, abs(q.y - .95)));
  }
  if (d.x < -.02) { vec2 q = d.yz / -d.x; c += vec3(.9, .96, 1.) * 4.6 * smoothstep(1.5, 1., abs(q.x)) * smoothstep(.13, .06, abs(q.y - .62)); }
  if (d.x > .02) { vec2 q = d.yz / d.x; c += mix(uGlow, vec3(1.), .3) * 2.6 * exp(-dot(q - vec2(-.25, .1), q - vec2(-.25, .1)) * 4.5); }
  if (d.z < 0.) { vec2 q = d.xy / -d.z; c += vec3(2.2) * smoothstep(.16, .06, abs(length(q) - 2.1)); }
  c += mix(uGlow, uGlow2, .75) * .65 * smoothstep(.1, 1., d.y);
  return c * uLight;
}

// L'arrière-plan à un endroit de l'écran : la même lueur que .halo (styles/stage.css), puis le titre de la page.
vec3 halo(vec2 px){
  vec2 p = (px - uCenter) / uU;
  float r = length(p / vec2(74., 47.)), r2 = length((p - vec2(-24., 10.)) / vec2(50., 34.));
  float g = (exp(-r * r * 3.4) * .17 + exp(-r * r * 11.) * .13) * smoothstep(1.25, .35, r);
  return uGlow * g + uGlow2 * exp(-r2 * r2 * 4.) * .12 * (1. - g);
}
float ink(vec2 px){
  vec2 uv = (px - uTextBox.xy) / uTextBox.zw;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return 0.;
  return texture(uText, uv).r * uTextK;
}
vec3 behind(vec2 px, vec2 bend){
  float spread = min(.045, .5 * uU / (length(bend) + 1.));
  vec3 a = vec3(ink(px + bend * (1. - spread)), ink(px + bend), ink(px + bend * (1. + spread)));
  return halo(px + bend) * (1. - a.g) + a * vec3(.96, .96, .97);
}

// Le segment du rayon à l'intérieur d'un prisme aux coins arrondis. Faux si le rayon passe à côté.
bool prism(vec3 o, vec3 d, vec2 h, float z0, float z1, float r, out float tn, out float tf){
  vec3 inv = 1. / d;
  vec3 a = (vec3(-h, z0) - o) * inv, b = (vec3(h, z1) - o) * inv;
  vec3 lo = min(a, b), hi = max(a, b);
  float n2 = max(lo.x, lo.y), f2 = min(hi.x, hi.y);
  if (n2 >= f2) return false;
  float A = dot(d.xy, d.xy);
  vec2 q = o.xy + d.xy * n2, c = h - r;
  if (abs(q.x) > c.x && abs(q.y) > c.y) {
    vec2 m = o.xy - sign(q) * c; float B = dot(m, d.xy), D = B * B - A * (dot(m, m) - r * r);
    if (D < 0.) return false; n2 = (-B - sqrt(D)) / A;
  }
  q = o.xy + d.xy * f2;
  if (abs(q.x) > c.x && abs(q.y) > c.y) {
    vec2 m = o.xy - sign(q) * c; float B = dot(m, d.xy), D = B * B - A * (dot(m, m) - r * r);
    if (D < 0.) return false; f2 = (-B + sqrt(D)) / A;
  }
  tn = max(n2, lo.z); tf = min(f2, hi.z);
  return tn < tf;
}

// La normale, avec une arête adoucie : c'est elle qui accroche les reflets.
vec3 normalAt(vec3 p, vec2 h, float z0, float z1, float r, float bevel){
  vec2 q = abs(p.xy) - (h - r), s = sign(p.xy);
  vec2 side = q.x > 0. && q.y > 0. ? normalize(q) : (q.x > q.y ? vec2(1., 0.) : vec2(0., 1.));
  side *= s;
  float e = -roundRect(p.xy, h, r), zm = .5 * (z0 + z1), dz = .5 * (z1 - z0) - abs(p.z - zm);
  float up = p.z > zm ? 1. : -1.;
  if (dz < e) { float k = clamp(1. - e / bevel, 0., 1.); return normalize(vec3(side * k * k * 1.1, up)); }
  float k = clamp(1. - dz / bevel, 0., 1.); return normalize(vec3(side, up * k * k * 1.1));
}

float fresnel(float c){ return .042 + .958 * pow(1. - clamp(c, 0., 1.), 5.); }

vec4 trace(vec2 px){
  vec2 s = (px - uCenter) / uU;
  vec3 o = (uInv * vec4(0., 0., uCam, 1.)).xyz;
  vec3 d = normalize((uInv * vec4(s, -uCam, 0.)).xyz);
  vec3 a = (uMin - o) / d, b = (uMax - o) / d, lo = min(a, b), hi = max(a, b);
  if (max(max(lo.x, lo.y), lo.z) > min(min(hi.x, hi.y), hi.z)) return vec4(0.);

  vec3 acc = vec3(0.), T = vec3(1.);
  float bent = 0., cover = 0., inner = 1.; // les reflets des plaques du dessous s'atténuent, sinon ils blanchissent tout
  bool down = d.z < 0.;
  for (int k = 0; k < uN; k++) {
    int i = down ? k : uN - 1 - k;
    float here = uGeo[i].w;
    if (here < .004) continue;
    vec2 h = uRect[i].zw; float z1 = uGeo[i].x, z0 = z1 - uGeo[i].y, r = min(uGeo[i].z, min(h.x, h.y) - .01);
    vec3 q = o - vec3(uRect[i].xy, 0.);
    float tn, tf;
    if (!prism(q, d, h, z0, z1, r, tn, tf) || tf < 0.) continue;
    cover += (1. - cover) * here;
    float bevel = min(.55, uGeo[i].y * .42);
    vec3 p = q + d * max(tn, 0.);
    vec3 n = normalAt(p, h, z0, z1, r, bevel);
    if (dot(n, d) > 0.) n = normalize(n - d * (dot(n, d) + .02));
    float F = fresnel(-dot(n, d));
    vec3 mirror = studio(uRot * reflect(d, n));
    // Un soupçon d'irisation, seulement là où l'arête tourne.
    float edge = 1. - max(abs(n.z), max(abs(n.x), abs(n.y)));
    vec3 film = 1. + .55 * smoothstep(.02, .3, edge) * cos(6.2832 * (dot(n, d) * 1.4 + vec3(0., .33, .67)));
    vec3 shine = (1. - exp(-mirror * F * 1.35 * film)) * inner;
    float solid = uMat[i].w;

    if (solid > .003) {
      // Plein : sa couleur, l'ombre des plaques du dessus d'autant plus floue qu'elles sont hautes, un reflet léger.
      vec3 wn = uRot * n;
      float lit = mix(.52, 1., smoothstep(-.35, .55, wn.z * .8 - wn.y * .45));
      float sh = 1.;
      for (int j = 0; j < uN; j++) {
        float gap = uGeo[j].x - uGeo[j].y - (p.z);
        if (j == i || gap < -.01) continue;
        vec2 w = p.xy + uRect[i].xy - uRect[j].xy - vec2(.18, .3) * (gap + .5);
        float soft = .5 + gap * .34;
        sh *= 1. - .34 * uGeo[j].w * mix(.45, 1., uMat[j].w) * smoothstep(soft, -soft, roundRect(w, uRect[j].zw, uGeo[j].z)) / (1. + gap * .035);
      }
      acc += T * here * solid * (uMat[i].rgb * lit * sh + shine * .35);
    }
    float clear = here * (1. - solid);
    if (clear > .003) {
      // Verre : reflet, puis traversée avec réfraction à l'entrée et à la sortie.
      acc += T * clear * (shine + smoothstep(.02, .3, edge) * film * mix(uGlow, vec3(1.), .35) * .3 * uLight);
      // La tranche d'un verre est toujours plus claire que sa face : la lumière y ressort.
      acc += T * clear * (1. - abs(n.z)) * mix(uGlow, uGlow2, .5 + .5 * sin(p.y * .09 + p.x * .06)) * .2 * inner * uLight;
      vec3 di = refract(d, n, 1. / IOR);
      float t0, t1 = 0.;
      vec3 pin = p + di * .002;
      prism(pin, di, h, z0, z1, r, t0, t1);
      t1 = max(t1, 0.);
      vec3 pe = pin + di * t1, ne = normalAt(pe, h, z0, z1, r, bevel);
      if (dot(ne, di) < 0.) ne = -ne;
      vec3 dx = refract(di, -ne, IOR);
      // Matière : une teinte qui se densifie avec l'épaisseur, et la lumière qu'on y fait entrer en écrivant.
      vec3 body = exp(-t1 * mix(vec3(.03, .014, .012), (1. - uGlow) * .034, .6));
      vec3 mid = pin + di * t1 * .5 + vec3(uRect[i].xy, 0.);
      float core = exp(-dot(mid, mid) * .011);
      acc += T * clear * t1 * uLight * (uGlow * .0014 + mix(mix(uGlow, uGlow2, .35), vec3(1.), core * .45) * uEnergy * .034 * core);
      float Fe = fresnel(dot(ne, di));
      if (dot(dx, dx) < .5) { dx = reflect(di, ne); Fe = .3; }
      acc += T * clear * (1. - F) * body * (1. - exp(-studio(uRot * reflect(di, ne)) * Fe * .8));
      T *= mix(vec3(1.), (1. - max(F - .03, 0.)) * (1. - max(Fe - .03, 0.)) * body, clear);
      vec3 out3 = pe + vec3(uRect[i].xy, 0.);
      o = mix(o + d * max(tf, 0.), out3, clear); d = normalize(mix(d, dx, clear)); bent = max(bent, clear);
    }
    T *= 1. - here * solid;
    inner = mix(inner, inner * .55, here);
    if (max(T.r, max(T.g, T.b)) < .01) return vec4(acc, cover);
  }
  if (cover < .003) return vec4(0.);
  if (bent < .003) return vec4(acc + T * behind(px, vec2(0.)), cover);

  // Le rayon sort : il retombe sur le titre, loin derrière, ou file vers les lumières du studio.
  vec3 wd = uRot * d, wo = (uWorld * vec4(o, 1.)).xyz;
  vec3 far = vec3(0.);
  if (wd.z < -.08) {
    float t = (-26. - wo.z) / wd.z; vec3 w = wo + wd * t;
    vec2 at = w.xy * uCam / (uCam - w.z) * uU + uCenter;
    far = behind(px, at - px) * smoothstep(-.08, -.45, wd.z);
  }
  far += (1. - exp(-studio(wd) * .55)) * smoothstep(-.93, -.55, wd.z);
  return vec4(acc + T * far, cover);
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec4 c = vec4(0.);
  for (int k = 0; k < uSamples; k++) {
    vec2 j = uSamples == 1 ? vec2(0.) : fract(vec2(.7548777, .5698403) * float(k + 1)) - .5;
    vec4 t = trace(px + j);
    c += vec4(min(t.rgb, vec3(1.4)) * t.a, t.a);
  }
  c /= float(uSamples);
  if (c.a > 0.) c.rgb += (hash(gl_FragCoord.xy) - .5) / 255.;
  outColor = c;
}`;
