/*
 * Le voile : un tissu de soie posé sur un écran, tiré d'un geste pour dévoiler un logiciel, puis reposé.
 *
 * - Le tissu est simulé (intégration de Verlet, 66 × 36 points, 60 pas par seconde), puis lissé et éclairé
 *   par la carte graphique (WebGL 2, sans bibliothèque).
 * - L'écran lui-même est une vraie image de la page, placée sous le canvas avec la même perspective : nette,
 *   chargée par le navigateur dans son meilleur format, présente même si WebGL manque.
 * - Unités : l'écran fait 1,6 de large, son centre est l'origine, y monte, z vient vers le spectateur.
 */

export interface Veil {
  /** Tire le voile ; la promesse aboutit quand il a quitté la page. */
  lift(): Promise<void>;
  /** Laisse retomber le voile ; la promesse aboutit quand il cache l'écran. */
  cover(): Promise<void>;
}
interface Parts {
  canvas: HTMLCanvasElement;
  slab: HTMLElement;
  floor: HTMLElement;
  stage: HTMLElement;
  /** Le voile s'efface sous le bas de cet élément. */
  above: () => { bottom: number; soft: number };
  tall: () => boolean;
  lost: () => void;
}

const HALF_WIDTH = 0.8;
const HALF_HEIGHT = 0.5;
const THICKNESS = 0.028;
const EYE = 5.2;
const PITCH = 0.045;

const NX = 66;
const NY = 36;
const N = NX * NY;
const GAP = 2.04 / (NX - 1);
const SKIN = 0.012;
/** Colonne par laquelle on saisit le voile, et durée de la chute (en pas de simulation). */
const GRIP = Math.round(NX * 0.69);
const FALL = 84;
const STEP = 1000 / 60;
/** Au-delà de ce nombre de pas sans rien de neuf, le voile posé cesse d'être calculé. */
const ASLEEP = 900;

/** Liens entre points voisins : [colonnes, rangées, raideur]. Trame, diagonales, puis résistance au pli. */
const LINKS = [[1, 0, 1], [0, 1, 1], [1, 1, 0.55], [-1, 1, 0.55], [2, 0, 0.32], [0, 2, 0.32]] as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));
const column = (i: number) => i - (NX - 1) / 2;
/** Position au repos d'une colonne sur l'arête : légèrement irrégulière, comme un tissu posé à la main. */
const railX = (i: number) => {
  const x = column(i) * GAP;
  return x * 0.972 + 0.011 * Math.sin(x * 7 + 0.8) + 0.006 * Math.sin(x * 15.5);
};
/** Les trois premières rangées passent à cheval sur l'arête du haut : derrière, dessus, devant. */
const RAIL_Z = [-THICKNESS - 0.004, 0.004, THICKNESS + 0.012];

/* ------------------------------------------------------------------ Nuanceurs */

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
const float HALF_HEIGHT = ${HALF_HEIGHT.toFixed(3)};`;
/** Points du tissu affiché : trois fois plus fin que le tissu simulé. */
const FINE_X = (NX - 1) * 3 + 1;
const FINE_Y = (NY - 1) * 3 + 1;

/** Surface lissée (B-splines cubiques) à partir des points simulés, rangés dans une texture. */
const CLOTH_VERTEX = `${HEAD}
uniform sampler2D points; uniform mat4 camera; uniform bool mask;
out vec3 p, n; out vec2 uv; out float curve;
vec4 at(ivec2 i){ return texelFetch(points, clamp(i, ivec2(0), ivec2(${NX - 1}, ${NY - 1})), 0); }
vec4 basis(float x){ float y = x*x, z = y*x; return vec4(1.-3.*x+3.*y-z, 4.-6.*y+3.*z, 1.+3.*x+3.*y-3.*z, z) / 6.; }
vec4 slope(float x){ float y = x*x; return vec4(-1.+2.*x-y, 3.*y-4.*x, 1.+2.*x-3.*y, y) * .5; }
void main(){
  vec2 s = vec2(gl_VertexID % ${FINE_X}, gl_VertexID / ${FINE_X}) / 3.;
  ivec2 i = min(ivec2(s), ivec2(${NX - 2}, ${NY - 2}));
  vec2 f = s - vec2(i);
  vec4 bx = basis(f.x), by = basis(f.y), dx = slope(f.x), dy = slope(f.y), q = vec4(0), u = vec4(0), v = vec4(0);
  for (int j = 0; j < 4; j++) {
    vec4 r = vec4(0), e = vec4(0);
    for (int k = 0; k < 4; k++) { vec4 w = at(i + ivec2(k-1, j-1)); r += w * bx[k]; e += w * dx[k]; }
    q += r * by[j]; u += e * by[j]; v += r * dy[j];
  }
  p = q.xyz; curve = q.w; n = cross(v.xyz, u.xyz); uv = s;
  gl_Position = mask ? vec4(p.x, p.y / (HALF_HEIGHT * 1.25), 0, 1) : camera * vec4(p, 1);
}`;

/** Satin noir : reflet principal, liseré froid à droite, lueur à gauche, creux assombris. */
const CLOTH_FRAGMENT = `${HEAD}
in vec3 p, n; in vec2 uv; in float curve;
uniform vec3 eye, lamp; uniform vec2 fade; uniform bool mask;
out vec4 color;
float hash(vec2 q){ return fract(sin(dot(q, vec2(12.99, 78.23))) * 43758.5); }
float noise(vec2 q){
  vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+1.), f.x), f.y);
}
void main(){
  if (mask) { color = vec4(exp(-max(p.z - .04, 0.) * 3.5)); return; }
  vec3 V = normalize(eye - p), N = normalize(n);
  float side = dot(N, V) < 0. ? -1. : 1.;
  N *= side;
  vec2 w = uv * vec2(.55, .16);
  N = normalize(N + .05 * vec3(noise(w + .35) - noise(w), noise(w.yx * 1.3 + .35) - noise(w.yx * 1.3), 0));
  float facing = max(dot(N, V), 0.);
  float hollow = clamp(1. - curve * side * ${(9 / GAP).toFixed(1)}, .12, 1.35);
  vec3 L = normalize(lamp - p), right = normalize(vec3(2.6, .5, -.9) - p * .3), left = normalize(vec3(-2.8, -.2, .1) - p * .3);
  float a = max(dot(N, normalize(V + L)), 0.), r = max(dot(N, normalize(V + right)), 0.), s = max(dot(N, normalize(V + left)), 0.);
  vec3 c = vec3(.96, .98, 1.) * (pow(a, 9.) * .12 + pow(a, 34.) * .34 + pow(a, 160.) * .22);
  c += vec3(.55, .86, 1.) * (pow(r, 12.) * .2 + pow(r, 60.) * .25) + vec3(.8, .9, 1.) * pow(s, 14.) * .13;
  c += vec3(.5, .6, .68) * pow(1. - facing, 3.) * .16 + vec3(.012, .013, .015);
  c *= hollow * hollow * smoothstep(-HALF_HEIGHT - .02, -HALF_HEIGHT + .05, p.y) * smoothstep(-1.1, -.85, p.x);
  c *= 1. - smoothstep(fade.x, fade.y, gl_FragCoord.y);
  c *= .92 + .08 * hash(floor(uv * vec2(26, 26)));
  // L'écran transparaît à peine là où la soie est tendue face à nous.
  float sheer = .085 * pow(facing, 3.) * step(abs(p.x), .8) * step(abs(p.y), HALF_HEIGHT);
  c = c / (1. + c * .35) + (hash(gl_FragCoord.xy) - .5) / 255.;
  color = vec4(max(c, 0.), 1. - sheer);
}`;

const SLAB_VERTEX = `${HEAD}
layout(location=0) in vec3 a; layout(location=1) in vec3 b;
uniform mat4 camera; out vec3 p, n;
void main(){ p = a; n = b; gl_Position = camera * vec4(a, 1); }`;

/** Le chant et le verre de l'écran. Au centre, le canvas reste transparent : l'image de la page est dessous. */
const SLAB_FRAGMENT = `${HEAD}
in vec3 p, n;
uniform sampler2D shade; uniform vec3 eye, lamp; uniform float veiled;
out vec4 color;
float box(vec2 q, vec2 b, float r){ q = abs(q) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec3 V = normalize(eye - p), N = normalize(n), H = normalize(V + normalize(lamp - p));
  if (N.z < .5) {
    float z = smoothstep(-.03, .03, p.z);
    vec3 c = vec3(.035, .038, .042) + vec3(.8, .9, 1.) * (pow(max(dot(N, H), 0.), 6.) * .5 + smoothstep(.024, .028, p.z) * .35) * (.35 + .65 * z);
    if (N.x < -.5) c += vec3(.1, .5, .58) * .35 * z;
    color = vec4(c * .8, 1);
    return;
  }
  float d = box(p.xy, vec2(.8, HALF_HEIGHT), .026), w = fwidth(d), g = box(p.xy, vec2(.812, HALF_HEIGHT + .012), .036);
  if (g > 0.) discard;
  // L'ombre douce du voile sur l'écran.
  float k = 0.;
  if (veiled > 0.) for (int i = 0; i < 32; i++) {
    float f = float(i) + .5, r = sqrt(f / 32.) * .12, a = f * 2.4;
    vec2 q = p.xy + vec2(-.035, .045) + r * vec2(cos(a), sin(a));
    k += texture(shade, vec2(q.x, q.y / (HALF_HEIGHT * 1.25)) * .5 + .5).r;
  }
  k = min(k / 32. * .7, .7);
  float bezel = smoothstep(-w, w, d), rim = smoothstep(-.0035, -.001, g);
  vec2 q = p.xy - vec2(lamp.x * .25, 0);
  float glass = pow(max(H.z, 0.), 420.) * .05 + smoothstep(0., .5, q.x * .8 + q.y * .6 + .1) * .022;
  vec3 c = mix(vec3(glass), vec3(.012) + rim * vec3(.3, .34, .37) * (.45 + .55 * smoothstep(-HALF_HEIGHT, HALF_HEIGHT, p.y)), bezel);
  color = vec4(c, mix(k, 1., bezel));
}`;

/* ------------------------------------------------------------------ Le voile */

type Phase = "rest" | "lift" | "gone" | "fall";

/** `null` si WebGL 2 manque : la page garde alors son image, sans voile. */
export function createVeil({ canvas, slab, floor, stage, above, tall, lost }: Parts): Veil | null {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: "high-performance",
    // Sans vraie carte graphique, le voile saccaderait : mieux vaut la page immobile.
    failIfMajorPerformanceCaveat: true,
  });
  if (!context) return null;
  const gl = context;

  /* ---------- Caméra ---------- */
  let width = 0;
  let height = 0;
  let dpr = 1;
  let centerX = 0;
  let centerY = 0;
  let scale = 1;
  let yaw = -0.24;
  let fade = [0, 1];
  const camera = new Float32Array(16);
  /** Ce que le pointeur a bougé : inclinaison de l'écran, place de la lampe. */
  const tilt = { yaw: 0, pitch: 0, lampX: -4.2, lampY: 2.6 };
  let slabWidth = 1;
  let slabHeight = 1;

  function aim() {
    const a = yaw + tilt.yaw;
    const b = PITCH + tilt.pitch;
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    const X = [ca, 0, sa, 0];
    const Y = [sb * sa, cb, -sb * ca, 0];
    const Z = [-cb * sa, sb, cb * ca, 0];
    const W = Z.map((v, i) => (i === 3 ? 1 : 0) - v / EYE);
    const SX = X.map((v, i) => scale * v + centerX * W[i]!);
    const SY = Y.map((v, i) => -scale * v + centerY * W[i]!);
    for (let i = 0; i < 4; i++) {
      camera[i * 4] = (2 * SX[i]!) / width - W[i]!;
      camera[i * 4 + 1] = W[i]! - (2 * SY[i]!) / height;
      camera[i * 4 + 2] = -0.18 * Z[i]!;
      camera[i * 4 + 3] = W[i]!;
    }
    // La même projection, écrite en matrix3d, pour l'image et son reflet au sol.
    const u = (2 * HALF_WIDTH) / slabWidth;
    const v = (2 * HALF_HEIGHT) / slabHeight;
    for (const [element, sign] of [[slab, 1], [floor, -1]] as const) {
      const top = sign > 0 ? HALF_HEIGHT : -3 * HALF_HEIGHT - 0.03;
      const row = (r: number[]) => [r[0]! * u, -sign * r[1]! * v, -HALF_WIDTH * r[0]! + top * r[1]! + THICKNESS * r[2]! + r[3]!];
      const [x, y, w] = [row(SX), row(SY), row(W)];
      element.style.transform = `matrix3d(${x[0]},${y[0]},0,${w[0]},${x[1]},${y[1]},0,${w[1]},0,0,1,0,${x[2]},${y[2]},0,${w[2]})`;
    }
  }

  function layout() {
    if (broken) return;
    const page = canvas.parentElement!.getBoundingClientRect();
    width = page.width;
    height = page.height;
    // Net jusqu'à l'écran Retina ; au-delà de 6 millions de pixels, on ménage la mémoire.
    dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(6e6 / (width * height)));
    const area = stage.getBoundingClientRect();
    const upright = tall();
    yaw = upright ? -0.2 : -0.24;
    const room = upright ? area.width * 0.99 : Math.min(area.width * 0.97, (area.height * 0.9 * HALF_WIDTH) / HALF_HEIGHT);
    scale = Math.min(room / 1.6, (area.height * 0.92) / (2 * HALF_HEIGHT));
    centerX = area.left - page.left + area.width / 2 + (upright ? 0 : area.width * 0.01);
    centerY = area.top - page.top + area.height / 2;
    slabWidth = Math.round(scale * 1.62);
    slabHeight = Math.round((slabWidth * HALF_HEIGHT) / HALF_WIDTH);
    for (const element of [slab, floor]) {
      element.style.width = `${slabWidth}px`;
      element.style.height = `${slabHeight}px`;
      element.style.borderRadius = `${scale * 0.026}px`;
    }
    const { bottom, soft } = above();
    fade = [height - bottom - soft, height - bottom + soft * 0.8];
    // Changer la taille d'un canvas l'efface : seulement si besoin, et on redessine aussitôt.
    const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    idle = 0;
    if (warmup > 0) aim();
    else draw(1);
    wake();
  }

  /* ---------- Tissu ---------- */
  /** Position (x, y, z) et courbure de chaque point ; puis sa position un pas plus tôt. */
  const now = new Float64Array(N * 4);
  const before = new Float64Array(N * 3);
  const held = new Uint8Array(NX);
  const HAND = railX(GRIP);
  const rowGap = (2 * HALF_HEIGHT + 0.075) / (NY - 3);
  let phase: Phase = "rest";
  let k = 0;
  let idle = 0;
  /** Passes de résolution par pas ; moins sur un appareil lent. */
  let passes = 8;
  let spent = 0;
  let timed = 0;
  const hand = { x: 9, y: 9, vx: 0, vy: 0 };

  /** Le voile tel qu'il pend, à `up` au-dessus de l'écran : une forme de départ, que la simulation finit. */
  function drape(up = 0, speed = 0, ahead = 0) {
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const n = j * NX + i;
        const x = column(i) * GAP;
        const over = Math.max(0, Math.abs(x) - HALF_WIDTH);
        const down = j * rowGap;
        now[n * 4] = railX(i) - Math.sign(x) * over * 0.55;
        now[n * 4 + 1] = Math.max(-HALF_HEIGHT - 0.02, HALF_HEIGHT + 0.024 - Math.max(0, down - rowGap * 2) - over * 0.8) + up;
        now[n * 4 + 2] =
          (j < 3 ? RAIL_Z[j]! : THICKNESS + 0.016) + over * 0.35 * Math.sin(down * 5 + x * 9) + 0.007 * (Math.sin(x * 17 + 1) + Math.sin(x * 29.3 + down * 2)) + ahead;
        before[n * 3] = now[n * 4]!;
        before[n * 3 + 1] = now[n * 4 + 1]! + speed;
        before[n * 3 + 2] = now[n * 4 + 2]!;
      }
    for (let i = 0; i < NX; i++) held[i] = Math.abs(railX(i)) < HALF_WIDTH - 0.002 ? 1 : 0;
  }

  /** Un soixantième de seconde. Renvoie vrai quand le voile tiré a quitté la page. */
  function step(time: number): boolean {
    k++;
    const wind = Math.sin(time * 1.7) * 0.35;
    const drag = phase === "fall" ? 0.05 : 0.15;
    const push = Math.hypot(hand.vx, hand.vy) * 0.03;

    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const n = j * NX + i;
        const a = n * 4;
        const b = n * 3;
        const l = i ? a - 4 : a;
        const r = i < NX - 1 ? a + 4 : a;
        const u = j ? a - NX * 4 : a;
        const d = j < NY - 1 ? a + NX * 4 : a;
        const ax = now[r]! - now[l]!, ay = now[r + 1]! - now[l + 1]!, az = now[r + 2]! - now[l + 2]!;
        const bx = now[u]! - now[d]!, by = now[u + 1]! - now[d + 1]!, bz = now[u + 2]! - now[d + 2]!;
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const unit = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= unit;
        ny *= unit;
        nz *= unit;
        // Courbure : elle assombrit les creux au rendu.
        now[a + 3] =
          ((now[l]! + now[r]! + now[u]! + now[d]!) / 4 - now[a]!) * nx +
          ((now[l + 1]! + now[r + 1]! + now[u + 1]! + now[d + 1]!) / 4 - now[a + 1]!) * ny +
          ((now[l + 2]! + now[r + 2]! + now[u + 2]! + now[d + 2]!) / 4 - now[a + 2]!) * nz;
        // L'air freine le tissu de face, pas de profil.
        let vx = now[a]! - before[b]!, vy = now[a + 1]! - before[b + 1]!, vz = now[a + 2]! - before[b + 2]!;
        const slow = (vx * nx + vy * ny + (vz - wind * 0.004) * nz) * drag;
        vx = (vx - slow * nx) * 0.988;
        vy = (vy - slow * ny) * 0.988;
        vz = (vz - slow * nz) * 0.988;
        if (push > 1e-5) {
          const qx = now[a]! - hand.x, qy = now[a + 1]! - hand.y;
          const near = Math.exp(-(qx * qx + qy * qy) * 16);
          vx += hand.vx * near * 0.05;
          vy += hand.vy * near * 0.05;
          vz += push * near;
        }
        before[b] = now[a]!;
        before[b + 1] = now[a + 1]!;
        before[b + 2] = now[a + 2]!;
        now[a]! += vx;
        now[a + 1]! += vy - 4.2 / 3600;
        now[a + 2]! += vz;
      }
    hand.vx *= 0.85;
    hand.vy *= 0.85;

    // La main invisible : elle tire vers le haut à droite, ou accompagne la chute.
    let hx = 0, hy = 0, hz = 0;
    if (phase === "fall") {
      const e = 1 - Math.min(1, k / FALL);
      hx = -0.05 * e * e;
      hy = e * e * 2.6;
      hz = 0.2 * Math.min(1, e * e * 3);
    } else if (phase === "lift") {
      const s = k / 84;
      hx = 0.1 * s * s + 1.2 * s * s * s;
      hy = 0.5 * s * s + 0.5 * s * s * s;
      hz = 0.5 * smooth(s * 1.1);
      if (k === 1) for (let i = 0; i < NX; i++) held[i] = Math.abs(i - GRIP) < 6 ? 1 : 0;
    }
    const heldRows = phase === "lift" ? 1 : 3;
    const grip = () => {
      for (let j = 0; j < heldRows; j++)
        for (let i = 0; i < NX; i++) {
          if (!held[i]) continue;
          const a = (j * NX + i) * 4;
          let x = railX(i);
          let y = HALF_HEIGHT + SKIN + (j ? 0.012 : 0.006);
          let z = RAIL_Z[j]!;
          if (phase === "lift") {
            const g = i - GRIP, q = Math.min(1, k / 40);
            x = HAND + g * GAP * (0.97 - 0.5 * q);
            z += q * 0.035 * Math.sin(g * 1.9);
          } else if (phase === "fall") y -= hy * 0.05 * Math.cos(x * 2.2);
          now[a] = x + hx;
          now[a + 1] = y + hy;
          now[a + 2] = z + hz;
        }
    };

    for (let pass = 0; pass < passes; pass++) {
      grip();
      for (const [di, dj, stiff] of LINKS) {
        const bend = di > 1 || dj > 1;
        if (bend && pass & 1) continue;
        const rest = Math.hypot(di * GAP, dj * rowGap);
        const o = (dj * NX + di) * 4;
        for (let jj = 0; jj < NY - dj; jj++) {
          const j = pass & 1 ? NY - dj - 1 - jj : jj;
          for (let i = di < 0 ? 1 : 0; i < NX - (di > 0 ? di : 0); i++) {
            const a = (j * NX + i) * 4, b = a + o;
            const x = now[b]! - now[a]!, y = now[b + 1]! - now[a + 1]!, z = now[b + 2]! - now[a + 2]!;
            const d = Math.sqrt(x * x + y * y + z * z) || 1e-6;
            if (bend && d > rest) continue;
            const f = ((d - rest) / d) * 0.5 * stiff;
            now[a]! += x * f;
            now[a + 1]! += y * f;
            now[a + 2]! += z * f;
            now[b]! -= x * f;
            now[b + 1]! -= y * f;
            now[b + 2]! -= z * f;
          }
        }
      }
    }
    grip();

    // Longueur maximale jusqu'à la prise, puis contacts avec l'écran et le sol.
    let out = phase === "lift";
    const skin = SKIN * 1.6;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const n = j * NX + i;
        const a = n * 4;
        const b = n * 3;
        if (!(j < heldRows && held[i])) {
          let g = i;
          if (phase === "lift") g = GRIP;
          else {
            while (g < NX / 2 && !held[g]) g++;
            while (g > NX / 2 && !held[g]) g--;
          }
          const p = g * 4;
          const x = now[a]! - now[p]!, y = now[a + 1]! - now[p + 1]!, z = now[a + 2]! - now[p + 2]!;
          const max = Math.hypot((i - g) * GAP, j * rowGap) * 1.015 + (phase === "lift" ? 0.02 : 0);
          const d = Math.sqrt(x * x + y * y + z * z);
          if (d > max) {
            const f = max / d;
            now[a] = now[p]! + x * f;
            now[a + 1] = now[p + 1]! + y * f;
            now[a + 2] = now[p + 2]! + z * f;
          }
        }
        if (Math.abs(now[a]!) < HALF_WIDTH + skin && now[a + 1]! < HALF_HEIGHT + skin && now[a + 2]! < THICKNESS + skin && now[a + 2]! > -0.12) {
          const front = THICKNESS + skin - now[a + 2]!, top = HALF_HEIGHT + skin - now[a + 1]!, side = HALF_WIDTH + skin - Math.abs(now[a]!);
          if (top < front && top < side) now[a + 1]! += top;
          else if (side < front) now[a]! += Math.sign(now[a]!) * side;
          else now[a + 2]! += front;
          before[b]! += (now[a]! - before[b]!) * 0.25;
          before[b + 1]! += (now[a + 1]! - before[b + 1]!) * 0.25;
          before[b + 2] = now[a + 2]!;
        }
        if (now[a + 1]! < -HALF_HEIGHT - 0.022) {
          now[a + 1] = -HALF_HEIGHT - 0.022;
          before[b]! += (now[a]! - before[b]!) * 0.5;
          before[b + 2]! += (now[a + 2]! - before[b + 2]!) * 0.5;
        }
        if (out) {
          const w = 1 - now[a + 2]! / EYE;
          if (centerX + (scale * now[a]!) / w < width + 60 && centerY - (scale * now[a + 1]!) / w > -60) out = false;
        }
      }
    return out;
  }
  function covered() {
    for (let i = 8; i < NX - 8; i++) if (now[(N - NX + i) * 4 + 1]! > 0.07 - HALF_HEIGHT) return false;
    return true;
  }

  /* ---------- Rendu ---------- */
  type Program = { use: () => (name: string) => WebGLUniformLocation | null };
  function program(vertex: string, fragment: string): Program {
    const p = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
    const cache = new Map<string, WebGLUniformLocation | null>();
    const find = (name: string) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
      return cache.get(name)!;
    };
    return { use: () => (gl.useProgram(p), find) };
  }
  function texture(format: number, w: number, h: number, filter: number) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    return t;
  }

  const clothProgram = program(CLOTH_VERTEX, CLOTH_FRAGMENT);
  const slabProgram = program(SLAB_VERTEX, SLAB_FRAGMENT);
  const points = texture(gl.RGBA32F, NX, NY, gl.NEAREST);
  const shade = texture(gl.R8, 96, 64, gl.LINEAR);
  const shadeBuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadeBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shade, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const clothMesh = gl.createVertexArray();
  const triangles = new Uint32Array((FINE_X - 1) * (FINE_Y - 1) * 6);
  for (let j = 0, at = 0; j < FINE_Y - 1; j++)
    for (let i = 0; i < FINE_X - 1; i++, at += 6) {
      const a = j * FINE_X + i;
      triangles.set([a, a + FINE_X, a + 1, a + 1, a + FINE_X, a + FINE_X + 1], at);
    }
  gl.bindVertexArray(clothMesh);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);

  const slabMesh = gl.createVertexArray();
  const slabBuffer = gl.createBuffer();
  let slabCount = 0;
  gl.bindVertexArray(slabMesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, slabBuffer);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  /** L'écran : un chant arrondi et une face avant. */
  function frameMesh() {
    const v: number[] = [];
    const w = HALF_WIDTH + SKIN;
    const h = HALF_HEIGHT + SKIN;
    const r = 0.036;
    const outline: number[][] = [];
    for (let c = 0; c < 4; c++)
      for (let s = 0; s <= 8; s++) {
        const a = ((c + s / 8) * Math.PI) / 2;
        const sx = c === 0 || c === 3 ? 1 : -1;
        const sy = c < 2 ? 1 : -1;
        outline.push([sx * (w - r) + r * Math.cos(a), sy * (h - r) + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
      }
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]!;
      const put = (p: number[], z: number) => v.push(p[0]!, p[1]!, z, p[2]!, p[3]!, 0);
      put(a, THICKNESS), put(a, -THICKNESS), put(b, THICKNESS), put(b, THICKNESS), put(a, -THICKNESS), put(b, -THICKNESS);
    });
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]] as const) v.push(x * w, y * h, THICKNESS, 0, 0, 1);
    slabCount = v.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, slabBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  }

  const upload = new Float32Array(N * 4);
  function draw(blend: number) {
    aim();
    const veiled = phase !== "gone";
    if (veiled) {
      for (let n = 0; n < N; n++) {
        for (let c = 0; c < 3; c++) upload[n * 4 + c] = now[n * 4 + c]! - (now[n * 4 + c]! - before[n * 3 + c]!) * (1 - blend);
        upload[n * 4 + 3] = now[n * 4 + 3]!;
      }
      gl.bindTexture(gl.TEXTURE_2D, points);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NY, gl.RGBA, gl.FLOAT, upload);
    }
    const a = yaw + tilt.yaw;
    const b = PITCH + tilt.pitch;
    const eye = [-Math.sin(a) * Math.cos(b) * EYE, Math.sin(b) * EYE, Math.cos(a) * Math.cos(b) * EYE] as const;
    const set = (p: Program) => {
      const u = p.use();
      gl.uniformMatrix4fv(u("camera"), false, camera);
      gl.uniform3f(u("eye"), ...eye);
      gl.uniform3f(u("lamp"), tilt.lampX, tilt.lampY, 2.5);
      return u;
    };
    const cloth = () => gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_INT, 0);

    gl.disable(gl.DEPTH_TEST);
    if (veiled) {
      // Première passe : la silhouette du voile, pour son ombre.
      gl.uniform1i(set(clothProgram)("mask"), 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadeBuffer);
      gl.viewport(0, 0, 96, 64);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendEquation(gl.MAX);
      gl.bindVertexArray(clothMesh);
      cloth();
      gl.blendEquation(gl.FUNC_ADD);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(set(slabProgram)("veiled"), veiled ? 1 : 0);
    gl.bindTexture(gl.TEXTURE_2D, shade);
    gl.bindVertexArray(slabMesh);
    gl.drawArrays(gl.TRIANGLES, 0, slabCount);
    if (veiled) {
      const u = set(clothProgram);
      gl.uniform1i(u("mask"), 0);
      gl.uniform2f(u("fade"), fade[0]! * dpr, fade[1]! * dpr);
      gl.bindTexture(gl.TEXTURE_2D, points);
      gl.bindVertexArray(clothMesh);
      // Profondeur d'abord, couleur ensuite : les plis se cachent entre eux sans se mélanger.
      gl.colorMask(false, false, false, false);
      cloth();
      gl.colorMask(true, true, true, true);
      gl.depthFunc(gl.LEQUAL);
      cloth();
      gl.depthFunc(gl.LESS);
    }
  }

  /* ---------- Déroulé ---------- */
  let raf = 0;
  let last = 0;
  let owed = 0;
  let broken = false;
  /** Le geste en cours, et de quoi l'achever. */
  let gesture = Promise.resolve();
  let settle: (() => void) | undefined;
  /** Temps passé, sans répit, sous onze images par seconde : le mouvement n'en vaut plus la peine. */
  let sluggish = 0;
  /** Pas d'amorce : le tissu trouve sa forme avant d'être montré, sans bloquer le chargement. */
  let warmup = 14;
  const aimAt = { x: 0, y: 0 };

  function wake() {
    if (raf || broken) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  }
  function move(to: Phase) {
    gesture = new Promise<void>((done) => {
      settle = done;
      phase = to;
      k = idle = 0;
      wake();
    });
    return gesture;
  }
  function arrive() {
    const done = settle;
    settle = undefined;
    done?.();
  }
  function frame(time: number) {
    raf = 0;
    if (broken) return;
    if (warmup > 0) {
      for (let i = 0; i < 2; i++, warmup--) step(0);
      if (warmup <= 0) canvas.dataset.ready = "";
      raf = requestAnimationFrame(frame);
      return;
    }
    sluggish = last && time - last > 90 ? sluggish + Math.min(time - last, 400) : 0;
    if (sluggish > 1500) return fail();
    const elapsed = Math.min(34, last ? time - last : STEP);
    last = time;
    let live = false;
    if (phase === "gone" || (phase === "rest" && idle > ASLEEP)) owed = 0;
    else {
      live = true;
      owed += elapsed;
      while (owed >= STEP) {
        owed -= STEP;
        idle++;
        const started = performance.now();
        const out = step(time / 1000);
        if (timed < 40) {
          spent += performance.now() - started;
          if (++timed === 40 && spent / 40 > 7) passes = 5;
        }
        if (phase === "fall" && k > FALL && (covered() || k > 170)) {
          phase = "rest";
          k = idle = 0;
          arrive();
        } else if (phase === "lift" && (out || k > 200)) {
          phase = "gone";
          arrive();
          break;
        }
      }
    }
    // L'écran et la lampe suivent le pointeur, puis tout s'arrête.
    const ease = 1 - Math.exp(-elapsed / 220);
    let rest = 0;
    const follow = (key: keyof typeof tilt, to: number, weight: number) => {
      rest += Math.abs(to - tilt[key]) * weight;
      tilt[key] += (to - tilt[key]) * ease;
    };
    follow("yaw", aimAt.x * 0.07, 20);
    follow("pitch", aimAt.y * 0.035, 20);
    follow("lampX", -1.4 + aimAt.x * 2.2, 1);
    follow("lampY", 1.9 - aimAt.y * 1.1, 1);
    if (rest > 4e-3) live = true;
    draw(Math.min(1, owed / STEP));
    if (live) raf = requestAnimationFrame(frame);
  }

  addEventListener(
    "pointermove",
    (e) => {
      // Au doigt, on défile ou on tape : l'écran ne bouge que sous une souris.
      if (e.pointerType === "touch") return;
      aimAt.x = (e.clientX / width) * 2 - 1;
      aimAt.y = (e.clientY / height) * 2 - 1;
      const x = (e.clientX - centerX) / scale;
      const y = (centerY - e.clientY) / scale;
      if (hand.x < 8) {
        hand.vx = clamp(hand.vx + x - hand.x, -0.6, 0.6);
        hand.vy = clamp(hand.vy + y - hand.y, -0.6, 0.6);
      }
      hand.x = x;
      hand.y = y;
      idle = 0;
      wake();
    },
    { passive: true },
  );
  /** La carte graphique a lâché, ou ne suit pas : la page continue sans voile. */
  function fail() {
    if (broken) return;
    broken = true;
    canvas.hidden = true;
    lost();
    arrive();
  }
  canvas.addEventListener("webglcontextlost", fail);

  if (gl.isContextLost()) return null;
  drape();
  frameMesh();
  layout();
  new ResizeObserver(layout).observe(stage);
  addEventListener("resize", layout);

  // Un geste ne coupe jamais l'autre : il attend sa fin, ou le rejoint s'il est déjà en cours.
  return {
    async lift() {
      if (phase === "fall") await gesture;
      if (broken || phase === "gone") return;
      return phase === "lift" ? gesture : move("lift");
    },
    async cover() {
      if (phase === "lift") await gesture;
      if (broken || phase === "rest") return;
      if (phase === "fall") return gesture;
      drape(2.6, 5.2 / FALL, 0.2);
      return move("fall");
    },
  };
}
