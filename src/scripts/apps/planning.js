/**
 * Le planning vivant. Un planning entre (des jours, des lignes, des lieux), une équipe sort : les lieux sont des cercles
 * de verre, les gens des pastilles qui les éclairent. Un lieu sans personne s'éteint. Aucune bibliothèque.
 *
 *   monter(element, donnees, { regles: [["Karim", "Paul"]], jouer: true })
 */

// ---------- Comprendre ----------

const simple = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Ce qui veut dire « pas là », et de quelle façon. */
const ABSENCES = {
  conge: /^(cp|conges?( payes?)?|vacances?|vac|leave|annual leave|holidays?|pto|年假|请假|休假|假)$/,
  rtt: /^rtt$/,
  repos: /^(off|repos|rest|day off|rh|recup|休|休息|轮休)$/,
  arret: /^(mal|maladie|am|arret( maladie)?|at|sick|sick leave|病假)$/,
  absent: /^(abs|absente?|absence|away|缺勤)$/,
};
/** Ce qui met un lieu ou une machine hors d'usage. */
const PANNE = /travaux|maintenance|panne|hors service|^h\.?s\.?$|ferme|indispo|bloque|^service$|closed|out of|repair|保养|维修|停/;
/** Des lignes qui ne bougent pas : une chambre, une salle, une machine-outil, une heure. */
const FIXE =
  /^(ch\b|chambre|salle|box|gite|studio|appart|villa|room|desk|bay|poste|quai|terrain|court|bureau|emplacement|mobil|cabine|laser|plieu|soud|presse|frais|tour |four|atelier|ligne|line|machine|注塑机|冲床|房|车间)|\b(room|desk|court|line)$|^\d{1,4}$|^\d{1,2} ?[:h]/;
/** Des lignes qui sont des choses, pas des gens. */
const CHOSE = /^(van|camion|fourgon|vehicule|nacelle|mini|pelle|beton|groupe|plaque|chariot|remorque|truck|car )/;

const MOTS = {
  fr: {
    et: " et ", tous: "Tout le monde est là.", personne: "Personne ne travaille.", libre: "Libre", dehors: "Congés", absents: "Absents", presents: "Au travail",
    est: { conge: "en congé", rtt: "en RTT", repos: "de repos", arret: "en arrêt" }, pas: ["n’est pas là", "ne sont pas là"], etre: ["est", "sont"],
    dispo: ["est libre", "sont libres"], gens: (n) => `${n} personnes`, vide: (n, m) => (n ? `${n} libre${n > 1 ? "s" : ""} sur ${m}.` : "Tout est pris."),
    arrive: ["arrive", "arrivent"], part: ["part", "partent"], jusque: (j) => (/^\d/.test(j) ? `jusqu’au ${j}` : `jusqu’à ${j}`), puis: ", puis ", toujours: "tout le temps", semaine: "toute la semaine",
    jamais: (a, b) => `Jamais ${a} et ${b} ensemble.`, echange: (a, b) => `${a} et ${b} échangent.`, seul: (a, l) => `${a} : ${l}.`, prevenu: (a) => `${a} est au courant.`, a: " : ",
    longs: { lun: "Lundi", mar: "Mardi", mer: "Mercredi", jeu: "Jeudi", ven: "Vendredi", sam: "Samedi", dim: "Dimanche" }, bas: true,
  },
  en: {
    et: " and ", tous: "Everyone is in.", personne: "Nobody is working.", libre: "Free", dehors: "Off", absents: "Away", presents: "At work",
    est: { conge: "on leave", rtt: "off", repos: "off", arret: "off sick" }, pas: ["is away", "are away"], etre: ["is", "are"],
    dispo: ["is free", "are free"], gens: (n) => `${n} people`, vide: (n, m) => (n ? `${n} free out of ${m}.` : "Fully booked."),
    arrive: ["arrives", "arrive"], part: ["leaves", "leave"], jusque: (j) => `until ${j}`, puis: ", then ", toujours: "throughout", semaine: "all week",
    jamais: (a, b) => `Never ${a} and ${b} together.`, echange: (a, b) => `${a} and ${b} swap.`, seul: (a, l) => `${a}: ${l}.`, prevenu: (a) => `${a} knows.`, a: ": ",
    longs: { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" },
  },
  zh: {
    et: "和", tous: "全员到岗。", personne: "无人上班。", libre: "空闲", dehors: "休息", absents: "缺勤", presents: "在岗",
    est: { conge: "休假", rtt: "调休", repos: "休息", arret: "病假" }, pas: ["不在", "不在"], etre: ["", ""],
    dispo: ["空闲", "空闲"], gens: (n) => `${n}人`, vide: (n, m) => (n ? `${m} 个中有 ${n} 个空闲。` : "全部占用。"),
    arrive: ["入住", "入住"], part: ["离开", "离开"], jusque: (j) => `到${j}`, puis: "，然后", toujours: "一直", semaine: "整周",
    jamais: (a, b) => `${a}和${b}绝不同班。`, echange: (a, b) => `${a}和${b}对调。`, seul: (a, l) => `${a}：${l}。`, prevenu: (a) => `${a}已收到通知。`, a: "：",
    longs: {},
  },
};

/** Range un planning en trois choses : des lieux, des gens, et qui est où chaque jour. */
function lire(d, regles = []) {
  const N = d.jours.length;
  const mots = MOTS[(d.langue ?? "fr").slice(0, 2)] ?? MOTS.en;
  const part = (xs, f) => xs.filter(f).length / (xs.length || 1);
  const grille = d.lignes.map((l) => {
    const g = Array(N).fill(null);
    for (const b of l.blocs) for (let k = b.debut; k < Math.min(N, b.debut + b.duree); k++) g[k] = b.cle;
    return g;
  });
  const genre = new Map();
  for (const c of d.cles) {
    const n = simple(c.nom);
    genre.set(c.cle, Object.keys(ABSENCES).find((a) => ABSENCES[a].test(n)) ?? (PANNE.test(n) ? "panne" : "lieu"));
  }
  // « M » : maladie, mais seulement au milieu d'autres absences ; ailleurs, c'est le matin.
  const autres = d.cles.filter((c) => simple(c.nom) !== "m");
  if (autres.length < d.cles.length && autres.every((c) => c.cle && !/lieu|panne/.test(genre.get(c.cle)))) genre.set("m", "arret");
  const noms = new Map(d.cles.map((c) => [c.cle, c.nom]));
  const jours = d.jours.map((j) => {
    const nom = mots.longs[simple(j.nom).slice(0, 3)] && j.nom.length < 5 ? mots.longs[simple(j.nom).slice(0, 3)] : j.nom;
    return { nom: [nom, j.numero].filter(Boolean).join(" "), court: nom, numero: j.numero ?? "", lettre: (j.nom || j.numero || "").trim(), aujourdhui: j.aujourdhui, date: j.date };
  });

  // Qui bouge ? D'ordinaire les lignes (des gens) vont d'une clé à l'autre (des lieux). Mais dans un planning de chambres,
  // ce sont les lignes qui restent en place et les clés qui passent.
  const titre = simple(`${d.nom ?? ""} ${d.fichier ?? ""}`);
  const vraies = d.cles.filter((c) => genre.get(c.cle) === "lieu");
  const seules = part(vraies, (c) => d.lignes.filter((l) => l.blocs.some((b) => b.cle === c.cle)).length === 1);
  const sejours =
    !/equipe|personnel|staff|rota|排班/.test(titre) &&
    vraies.length > 0 &&
    (part(d.lignes, (l) => FIXE.test(simple(l.nom))) >= 0.5 || /chambre|salle|gite|room|occupation|hebergement/.test(titre) || (seules >= 0.6 && vraies.length >= d.lignes.length));

  if (sejours) {
    const lieux = d.lignes.map((l, i) => ({ nom: l.nom, genre: "lieu", ferme: grille[i].map((c) => (genre.get(c) === "panne" ? noms.get(c) : "")) }));
    const gens = [];
    for (const c of vraies) {
      // Un groupe sur deux chambres fait deux pastilles ; un client qui change de chambre n'en fait qu'une.
      const siens = [];
      for (let k = 0; k < N; k++) {
        const ou = grille.flatMap((g, i) => (g[k] === c.cle ? [i] : []));
        const pris = new Set();
        for (const l of ou) {
          let g = siens.find((s) => !pris.has(s) && s.place[k - 1] === l) ?? siens.find((s) => !pris.has(s) && !ou.includes(s.place[k - 1]));
          if (!g) siens.push((g = { nom: c.nom, place: Array(N).fill(-1) }));
          pris.add(g);
          g.place[k] = l;
        }
      }
      gens.push(...siens);
    }
    const duree = d.lignes.flatMap((l) => l.blocs).reduce((s, b, _, t) => s + b.duree / t.length, 0);
    return { mode: "sejours", mots, jours, lieux, gens, regles: [], choses: true, passages: duree > 1.2 };
  }

  const lieux = vraies.length ? d.cles.filter((c) => /lieu|panne/.test(genre.get(c.cle))).map((c) => ({ nom: c.nom, cle: c.cle, genre: genre.get(c.cle) })) : [];
  const rang = new Map(lieux.map((l, i) => [l.cle, i]));
  const vides = grille.some((g) => g.includes(null));
  let libre = -1, dehors = -1;
  if (!lieux.length) libre = lieux.push({ nom: mots.presents, genre: "lieu" }) - 1;
  else if (vides) libre = lieux.push({ nom: mots.libre, genre: "libre" }) - 1;
  const absences = d.cles.filter((c) => !rang.has(c.cle));
  if (absences.length) dehors = lieux.push({ nom: absences.some((c) => /arret|absent/.test(genre.get(c.cle))) ? mots.absents : mots.dehors, genre: "dehors" }) - 1;
  const gens = d.lignes.map((l, i) => ({
    nom: l.nom,
    place: grille[i].map((c) => (c === null ? libre : (rang.get(c) ?? dehors))),
    motif: grille[i].map((c) => (c !== null && !rang.has(c) ? genre.get(c) : "")),
  }));
  const index = (nom) => gens.findIndex((g) => simple(g.nom).split(/[ -]/).includes(simple(nom)));
  return {
    mode: "equipe", mots, jours, lieux, gens, libre, dehors,
    choses: part(d.lignes, (l) => CHOSE.test(simple(l.nom)) || FIXE.test(simple(l.nom))) >= 0.5,
    regles: regles.map((r) => r.map(index)).filter(([a, b]) => a >= 0 && b >= 0 && a !== b),
  };
}

// ---------- Dire ----------

/** Ce que l'appli dit d'un jour, en une phrase. */
function direLeJour(M, k) {
  const { mots, gens, lieux } = M;
  const liste = (xs) => (xs.length > 3 ? mots.gens(xs.length) : xs.length > 1 ? xs.slice(0, -1).join(", ") + mots.et + xs.at(-1) : xs[0]);
  const n = (xs) => (xs.length > 1 ? 1 : 0);
  const bout = [];
  if (M.mode === "sejours") {
    if (M.passages) {
      const noms = (f) => [...new Set(gens.filter(f).map((g) => g.nom))];
      const venus = k ? noms((g) => g.place[k] >= 0 && g.place[k - 1] < 0) : [];
      const partis = k ? noms((g) => g.place[k] < 0 && g.place[k - 1] >= 0) : [];
      if (venus.length) bout.push(`${liste(venus)} ${mots.arrive[n(venus)]}`);
      if (partis.length) bout.push(`${liste(partis)} ${mots.part[n(partis)]}`);
    }
    if (bout.length) return bout.join(", ") + (mots === MOTS.zh ? "。" : ".");
    return mots.vide(lieux.filter((l, i) => !l.ferme[k] && !gens.some((g) => g.place[k] === i)).length, lieux.length);
  }
  if (M.choses) return mots.vide(gens.filter((g) => g.place[k] === M.libre).length, gens.length);
  const motifs = new Map();
  for (const g of gens) if (g.motif[k]) motifs.set(g.motif[k], [...(motifs.get(g.motif[k]) ?? []), g.nom]);
  for (const [m, xs] of motifs) bout.push(mots.est[m] ? `${liste(xs)} ${mots.etre[n(xs)]} ${mots.est[m]}`.replace("  ", "") : `${liste(xs)} ${mots.pas[n(xs)]}`);
  const libres = lieux[M.libre]?.genre === "libre" ? gens.filter((g) => g.place[k] === M.libre).map((g) => g.nom) : [];
  if (gens.every((g) => g.motif[k])) return mots.personne;
  if (libres.length) bout.push(`${liste(libres)} ${mots.dispo[n(libres)]}`);
  return bout.length ? bout.slice(0, 2).join(", ") + (mots === MOTS.zh ? "。" : ".") : mots.tous;
}

/** La semaine d'une personne, en une phrase : « Port jusqu'à mercredi, puis Halles. » */
function direLaSuite(M, i, k) {
  const { mots, jours, gens, lieux } = M;
  const p = gens[i].place, court = jours.length > 7;
  const jour = (j) => (court ? jours[j].numero || jours[j].nom : mots.bas ? jours[j].court.toLowerCase() : jours[j].court);
  const suite = [];
  for (let j = court ? k : 0; j < p.length; j++) {
    if (suite.length && suite.at(-1).l === p[j]) suite.at(-1).fin = j;
    else suite.push({ l: p[j], fin: j });
  }
  const s = suite.filter((x) => x.l >= 0).slice(0, 3);
  if (!s.length) return "";
  if (s.length === 1) return `${lieux[s[0].l].nom} ${court ? mots.jusque(jour(s[0].fin)) : mots.semaine}.`;
  const [der, ...av] = s.reverse();
  return `${av.reverse().map((x) => `${lieux[x.l].nom} ${mots.jusque(jour(x.fin))}`).join(", ")}${mots.puis}${lieux[der.l].nom}.`;
}

// ---------- Le verre ----------

const FRAG = (K, N) => `#version 300 es
precision highp float;
uniform vec2 T; uniform float D;
uniform vec4 C[${K}]; uniform vec4 V[${K}]; uniform vec4 P[${N}]; uniform vec4 L[${N}]; uniform vec4 F; uniform vec4 G; uniform vec3 S;
out vec4 o;
const vec3 CYAN = vec3(.133, .827, .933);
float fondu(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float bruit(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, T.y * D - gl_FragCoord.y) / D;
  float d[${K}]; float seul = 1e5;
  for (int c = 0; c < ${K}; c++) {
    vec2 q = p - C[c].xy; float l = length(q) + 1e-4; vec2 u = q / l;
    d[c] = C[c].z < 1. ? 1e5 : l - C[c].z - dot(V[c].xy, vec2(u.x * u.x - u.y * u.y, 2. * u.x * u.y));
  }
  float lum = 0.; vec2 vers = vec2(0.);
  for (int i = 0; i < ${N}; i++) {
    vec2 q = P[i].xy - p; float l2 = dot(q, q), l = sqrt(l2), e = l - L[i].z;
    if (L[i].z > 1.) {
      int a = int(L[i].x), b = int(L[i].y);
      if (a >= 0) d[a] = fondu(d[a], e, 26.);
      if (b >= 0) d[b] = fondu(d[b], e, 26.);
      if (a < 0 && b < 0) seul = min(seul, e);
    }
    float g = P[i].w / (1. + l2 / (P[i].z * P[i].z * 1.1)); g *= g;
    lum += g; vers += q / (l + 1.) * g;
  }
  float m = seul, vif = 0., nuit = 0., chaud = 0.; float R = 40.;
  for (int c = 0; c < ${K}; c++) if (d[c] < m) { m = d[c]; vif = V[c].z; nuit = C[c].w; R = C[c].z; chaud = V[c].w; }
  vec2 n = vec2(dFdx(m), -dFdy(m)); n /= max(length(n), 1e-4);
  float e = -m, dedans = smoothstep(-.55, .55, e);
  float w = clamp(R * .34, 12., 26.), x = clamp(1. - e / w, 0., 1.), nz = sqrt(max(1. - x * x, 0.));
  // Le corps du verre : presque noir, éclairé par ceux qui sont dedans.
  vec3 teinte = mix(vec3(.045, .30, .345), vec3(.42, .20, .12), chaud);
  vec3 col = vec3(.012, .019, .022) + teinte * lum * .62;
  // La tranche : elle s'allume du côté des gens, et prend la lumière du haut.
  float cote = max(dot(n, -normalize(vers + 1e-4)), 0.);
  float bord = x * x * x;
  vec3 clair = mix(vec3(.62, .93, .98), vec3(1., .66, .5), chaud);
  col += clair * bord * cote * lum * .9;
  float haut = max(dot(n, normalize(vec2(-.42, -.9))), 0.), bas = max(dot(n, normalize(vec2(.5, .86))), 0.);
  float fil = smoothstep(1.7, .2, abs(e - .9));
  col += vec3(.75, .93, .96) * (fil * (.10 + .55 * haut * haut + .22 * bas * bas * bas) + bord * .05 * haut) * mix(1., .45, nuit);
  col += CYAN * vif * (fil * .9 + bord * .35);
  float s = S.z / (1. + dot(p - S.xy, p - S.xy) / 5200.);
  col += vec3(.7, .95, 1.) * fil * s * .5;
  col *= dedans;
  // Autour : la lueur qui passe au travers.
  col += (1. - dedans) * teinte * lum * exp(-max(m, 0.) / 22.) * .20;
  // La force : deux présences qui se refusent.
  if (G.x > .001) {
    float d1 = length(p - F.xy), d2 = length(p - F.zw), ent = length(F.zw - F.xy);
    float mur = exp(-pow((d1 - d2) / (3. + ent * .05), 2.)), tour = exp(-pow(max(d1 + d2 - ent, 0.) / (ent * .55), 1.6));
    float onde = 0.;
    for (int j = 1; j < 4; j++) { float r = G.y + float(j) * (ent * .5 - G.y) / 3.6; onde += exp(-pow((min(d1, d2) - r) / 1.1, 2.)) * (1.1 - float(j) * .2); }
    float zone = smoothstep(ent * .62, ent * .3, min(d1, d2)) * smoothstep(.2, 1., dot(normalize(p - (d1 < d2 ? F.xy : F.zw)), normalize(d1 < d2 ? F.zw - F.xy : F.xy - F.zw)));
    col += CYAN * G.x * (mur * tour * 1.5 + onde * zone * .55) + vec3(1.) * G.x * mur * mur * mur * tour * tour * .6;
  }
  col = 1. - exp(-col * 1.55);
  col = pow(col, vec3(1. / 1.12));
  o = vec4(col + (bruit(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

function verre(toile, K, N) {
  const g = toile.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!g) return null;
  const pro = g.createProgram();
  for (const [type, src] of [[g.VERTEX_SHADER, "#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(p,0,1);}"], [g.FRAGMENT_SHADER, FRAG(K, N)]]) {
    const s = g.createShader(type);
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s));
    g.attachShader(pro, s);
  }
  g.linkProgram(pro);
  g.useProgram(pro);
  const u = Object.fromEntries(["T", "D", "C", "V", "P", "L", "F", "G", "S"].map((n) => [n, g.getUniformLocation(pro, n)]));
  return (w, h, dpr, c, v, p, l, f, force, s) => {
    g.viewport(0, 0, toile.width, toile.height);
    g.uniform2f(u.T, w, h);
    g.uniform1f(u.D, dpr);
    g.uniform4fv(u.C, c);
    g.uniform4fv(u.V, v);
    g.uniform4fv(u.P, p);
    g.uniform4fv(u.L, l);
    g.uniform4fv(u.F, f);
    g.uniform4fv(u.G, force);
    g.uniform3fv(u.S, s);
    g.drawArrays(g.TRIANGLES, 0, 3);
  };
}

// ---------- Placer ----------

/** Le rayon qu'il faut pour ranger n cercles de rayon 1. */
const RANGE = [0, 1, 2, 2.155, 2.414, 2.701, 3, 3, 3.304, 3.613, 3.813, 3.924, 4.029, 4.236, 4.328, 4.521, 4.615, 4.792, 4.863, 4.863, 5.122];
const range = (n) => {
  const i = Math.floor(n), a = RANGE[i] ?? Math.sqrt(i / 0.76), b = RANGE[i + 1] ?? Math.sqrt((i + 1) / 0.76);
  return a + (b - a) * (n - i);
};
const borne = (x, a, b) => Math.min(b, Math.max(a, x));
const doux = (x) => ((x = borne(x, 0, 1)), x * x * x * (x * (x * 6 - 15) + 10));

/** Une place pour chaque lieu : on lâche les cercles au hasard, ils se poussent, on garde le plus bel arrangement. */
function placer(R, lieux, W, H, codes) {
  const K = R.length;
  let graine = 7;
  const hasard = () => ((graine = (graine * 16807) % 2147483647), graine / 2147483647);
  let mieux, note = Infinity;
  for (let essai = 0; essai < (codes ? 1 : 90); essai++) {
    const P = R.map((r, i) => {
      if (!codes) return { x: r + hasard() * (W - 2 * r), y: r + hasard() * (H - 2 * r) };
      const l = codes[i];
      return { x: (W * (l.x + 0.5 + (l.y % 2 ? 0.25 : -0.25) * (l.decale ? 1 : 0))) / l.n, y: (H * (l.y + 0.5)) / l.h };
    });
    for (let tour = 0; tour < 220; tour++) {
      for (let i = 0; i < K; i++) {
        const p = P[i], bord = lieux[i].genre === "dehors" ? 1 : 0;
        p.x += (W / 2 - p.x) * (codes ? 0 : 0.006);
        p.y += ((bord ? H : H / 2) - p.y) * (codes ? 0 : 0.012);
        for (let j = 0; j < i; j++) {
          const q = P[j], dx = p.x - q.x || 0.1, dy = p.y - q.y || 0.1, l = Math.hypot(dx, dy), m = R[i] + R[j] + 12;
          if (l < m) {
            const s = ((m - l) / l) * 0.5;
            p.x += dx * s; p.y += dy * s; q.x -= dx * s; q.y -= dy * s;
          }
        }
        p.x = borne(p.x, R[i] + 2, W - R[i] - 2);
        p.y = borne(p.y, R[i] + 2, H - R[i] - 2);
      }
    }
    // Un bel arrangement : rien ne se touche, tout est centré, et rien ne s'aligne comme dans un tableau.
    let n = 0;
    for (let i = 0; i < K; i++)
      for (let j = 0; j < i; j++) {
        const dx = P[i].x - P[j].x, dy = P[i].y - P[j].y;
        n += Math.max(0, R[i] + R[j] + 10 - Math.hypot(dx, dy)) * 40;
        n += Math.max(0, 14 - Math.abs(dy)) * 0.6 + Math.max(0, 14 - Math.abs(dx)) * 0.6;
      }
    const mx = P.reduce((s, p, i) => s + p.x * R[i] ** 2, 0) / R.reduce((s, r) => s + r * r, 0), my = P.reduce((s, p, i) => s + p.y * R[i] ** 2, 0) / R.reduce((s, r) => s + r * r, 0);
    n += Math.abs(mx - W / 2) * 0.5 + Math.abs(my - H / 2) * 0.5;
    if (n < note) [mieux, note] = [P, n];
  }
  return mieux;
}

// ---------- L'appli ----------

export function monter(racine, donnees, options = {}) {
  const M = lire(donnees, options.regles ?? donnees.regles);
  const { mots, jours, lieux, gens } = M;
  const N = jours.length, K = lieux.length, Q = gens.length;
  const faire = (nom, classe, parent) => {
    const e = document.createElement(nom);
    e.className = classe;
    parent?.append(e);
    return e;
  };
  racine.replaceChildren();
  racine.classList.add("pv");
  const dit = faire("p", "pv-dit", racine);
  dit.setAttribute("aria-live", "polite");
  const scene = faire("div", "pv-scene", racine);
  const toile = faire("canvas", "pv-verre", scene);
  const regle = faire("div", "pv-jours", racine);
  Object.assign(regle, { tabIndex: 0, role: "slider" });
  const peindre = verre(toile, K, Q);

  const C = lieux.map((l) => {
    const e = faire("span", "pv-lieu", scene);
    e.textContent = l.nom;
    return { ...l, e, x: 0, y: 0, vx: 0, vy: 0, R: 0, vR: 0, n: 0, ax: 0, ay: 0, w: [0, 0, 0, 0], vif: 0, ferme: l.ferme, panne: 0 };
  });
  const G = gens.map((g) => {
    const e = faire("button", "pv-gens", scene);
    e.type = "button";
    e.append(faire("span", "", null));
    return { ...g, e, x: 0, y: 0, vx: 0, vy: 0, lum: 0, la: 0, taille: 0, haut: 0, a: -1, b: -1, dans: -1 };
  });

  let W = 0, H = 0, dpr = 1, rp = 26, taille = 14;
  let t = options.jour ?? 0, but = t, vt = 0, tenu = null, choisi = -1, force = 0, paire = null;
  const S = [0, 0, 0];

  // ----- Les tailles -----
  const plume = document.createElement("canvas").getContext("2d");
  const largeur = (txt, px, gras = 600) => ((plume.font = `${gras} ${px}px ${getComputedStyle(racine).fontFamily}`), plume.measureText(txt).width);
  const compte = (c, k) => gens.filter((g) => g.place[k] === c).length;
  const rayon = (c, n) => {
    const vide = Math.max(rp * 0.95, C[c].lNom / 2 + 11);
    if (C[c].genre === "libre" || (C[c].genre === "dehors" && n < 0.02)) if (n < 0.02) return 0;
    const plein = Math.max(1.09 * rp * range(Math.max(1, n)) + (M.mode === "sejours" ? 15 : 21), vide);
    return n >= 1 ? plein : vide + (plein - vide) * n;
  };

  function mesurer() {
    const b = scene.getBoundingClientRect();
    [W, H] = [b.width, b.height];
    if (!W || !H) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    toile.width = Math.round(W * dpr);
    toile.height = Math.round(H * dpr);
    taille = W > 700 ? 15 : 13;
    C.forEach((c) => (c.lNom = largeur(c.nom, taille)));
    // La plus grande pastille qui tienne le jour le plus chargé.
    rp = W > 700 ? 46 : 31;
    let P;
    for (; rp > 11; rp -= 1) {
      let aire = 0, max = 0;
      for (let k = 0; k < N; k++) {
        const s = C.reduce((s, c, i) => s + (rayon(i, compte(i, k)) + 5) ** 2 * Math.PI, 0);
        aire = Math.max(aire, s);
        max = Math.max(max, ...C.map((_, i) => rayon(i, compte(i, k))));
      }
      if (aire < W * H * 0.6 && max < Math.min(W, H) / 2 - 4) {
        const R = C.map((_, i) => {
          const r = jours.map((_, k) => rayon(i, compte(i, k))).sort((a, b) => a - b);
          return r[Math.floor((r.length - 1) * 0.8)] || rp * 0.8;
        });
        P = placer(R, C, W, H, M.mode === "sejours" || K > 9 ? rangees(K, W, H, lieux) : null);
        break;
      }
    }
    C.forEach((c, i) => Object.assign(c, { ax: P?.[i].x ?? W / 2, ay: P?.[i].y ?? H / 2 }));
    nommer();
  }

  /** Beaucoup de lieux, ou des chambres numérotées : des rangées décalées, dans l'ordre. */
  function rangees(K, W, H, lieux) {
    const etages = [...new Set(lieux.map((l) => (/^\d{3}$/.test(l.nom) ? l.nom[0] : "")))].sort().reverse();
    if (etages.length > 1 && etages.length < 5) {
      return lieux.map((l) => {
        const f = lieux.filter((x) => x.nom[0] === l.nom[0]);
        return { x: f.indexOf(l), y: etages.indexOf(l.nom[0]), n: f.length, h: etages.length, decale: false };
      });
    }
    const h = Math.max(1, Math.round(Math.sqrt((K * H) / W)));
    const par = Math.ceil(K / h);
    return lieux.map((_, i) => {
      const y = Math.floor(i / par), n = Math.min(par, K - y * par);
      return { x: i % par, y, n: Math.max(n, 1), h, decale: n === par && h > 1 };
    });
  }

  /** Écrit chaque nom dans sa pastille, tous à la même taille ; s'ils n'y tiennent pas, leurs initiales. */
  function nommer() {
    const coupe = (nom) => {
      const m = nom.split(/(?<=-)| /);
      if (m.length < 2) return [[nom]];
      const deux = m.slice(1).map((_, i) => [m.slice(0, i + 1).join(" "), m.slice(i + 1).join(" ")]);
      return [[nom], ...deux];
    };
    const tient = (l) => {
      // La plus grande taille où chaque ligne tient dans la corde du cercle.
      for (let px = Math.min(17, rp * 0.56); px >= 8; px -= 0.5) {
        const h = px * 1.08;
        if (l.every((x, j) => { const y = Math.abs((j - (l.length - 1) / 2) * h) + px * 0.36; return largeur(x, px) / 2 < Math.sqrt(Math.max(0, (rp - 5) ** 2 - y * y)); })) return px;
      }
      return 0;
    };
    const choix = G.map((g) => coupe(g.nom).map((l) => [tient(l), l]).sort((a, b) => b[0] - a[0])[0]);
    const px = Math.min(...choix.map((c) => c[0]));
    G.forEach((g, i) => {
      const s = g.e.firstChild;
      const initiales = px < 10;
      const lignes = initiales ? [g.nom.replace(/^(mme|m\.|mr|mrs|famille|groupe|les?|la) /i, "").split(/[\s-]+/).map((m) => m[0]).join("").slice(0, 2).toUpperCase()] : choix[i][1];
      s.replaceChildren(...lignes.flatMap((l, j) => (j ? [document.createElement("br"), l] : [l])));
      Object.assign(g.e.style, { width: `${2 * rp}px`, height: `${2 * rp}px`, margin: `${-rp}px 0 0 ${-rp}px`, fontSize: `${initiales ? rp * 0.62 : px}px` });
      g.e.setAttribute("aria-label", g.nom);
    });
    C.forEach((c) => (c.e.style.fontSize = `${taille}px`));
  }

  // ----- La phrase -----
  let ditJour = -1, silence = 0;
  function dire(fort, suite, ms = 0) {
    const b = document.createElement("b");
    b.textContent = fort;
    dit.replaceChildren(b, ` ${suite}`);
    if (ms) dit.animate?.([{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    silence = ms ? performance.now() + ms : 0;
    ditJour = -1;
  }
  function direJour() {
    const k = Math.round(t);
    if (k === ditJour || performance.now() < silence || tenu) return;
    dire(`${jours[k].nom}.`, direLeJour(M, k));
    ditJour = k;
    regle.setAttribute("aria-valuetext", dit.textContent);
  }

  // ----- La règle : une force -----
  /** Un conflit ce jour-là : deux personnes que la règle sépare, au même endroit. */
  const conflit = (k) => M.regles.find(([a, b]) => gens[a].place[k] === gens[b].place[k] && lieux[gens[a].place[k]]?.genre === "lieu");
  let depuis = 0;
  function resoudre(k) {
    const r = conflit(k);
    if (!r) return;
    const [i, j] = r, P = gens[i].place[k];
    let fin = k;
    while (fin + 1 < N && gens[i].place[fin + 1] === gens[j].place[fin + 1] && gens[i].place[fin + 1] === P) fin++;
    const permis = (qui, ou) => M.regles.every(([a, b]) => (a !== qui && b !== qui) || !gens[a === qui ? b : a].place.slice(k, fin + 1).includes(ou));
    let mieux = null, prix = Infinity;
    gens.forEach((g, c) => {
      const q = g.place[k];
      if (c === i || c === j || lieux[q]?.genre !== "lieu" || q === P) return;
      if (!g.place.slice(k, fin + 1).every((x) => x === q) || !permis(i, q) || !permis(c, P)) return;
      const avant = (p, l) => (k && p[k - 1] !== l ? 1 : 0) + (fin + 1 < N && p[fin + 1] !== l ? 1 : 0);
      const x = avant(gens[i].place, q) * 1.01 + avant(g.place, P);
      if (x < prix) [mieux, prix] = [c, x];
    });
    const ou = mieux !== null ? gens[mieux].place[k] : lieux.findIndex((l, x) => l.genre === "lieu" && x !== P && permis(i, x));
    if (ou < 0) return;
    for (let d = k; d <= fin; d++) {
      gens[i].place[d] = ou;
      if (mieux !== null) gens[mieux].place[d] = P;
    }
    dire(mots.jamais(gens[i].nom, gens[j].nom), mieux !== null ? mots.echange(gens[i].nom, gens[mieux].nom) : mots.seul(gens[i].nom, lieux[ou].nom), 4200);
  }

  // ----- Un pas de physique -----
  function pas(h) {
    // Le jour suit le doigt, ou glisse vers son but.
    if (!glisse) {
      const a = (but - t) * 90 - vt * 19;
      vt += a * h;
      t = borne(t + vt * h, 0, N - 1);
    }
    const k = Math.min(N - 1, Math.floor(t)), f = t - k, k2 = Math.min(N - 1, k + 1);
    for (const c of C) c.n = 0;

    G.forEach((g, i) => {
      const a = gens[i].place[k], b = gens[i].place[k2], q = a === b ? 0 : doux((f - 0.18) / 0.64);
      Object.assign(g, { a, b, q });
      if (tenu?.g === g) return;
      if (a >= 0) C[a].n += 1 - q;
      if (b >= 0) C[b].n += q;
    });
    if (tenu?.sur >= 0) C[tenu.sur].n += 1;

    // Les lieux respirent.
    C.forEach((c, i) => {
      const cible = rayon(i, c.n);
      c.vR += ((cible - c.R) * 150 - c.vR * 17) * h;
      c.R = Math.max(0, c.R + c.vR * h);
      c.vx += ((c.ax - c.x) * 46 - c.vx * 12) * h;
      c.vy += ((c.ay - c.y) * 46 - c.vy * 12) * h;
      c.px = c.x; c.py = c.y;
      c.x += c.vx * h; c.y += c.vy * h;
      for (let z = 0; z < 2; z++) {
        c.w[z + 2] += (-c.w[z] * 420 - c.w[z + 2] * 9) * h;
        c.w[z] += c.w[z + 2] * h;
      }
      const vif = tenu?.sur === i ? 1 : 0;
      c.vif += (vif - c.vif) * Math.min(1, h * 12);
      const panne = c.genre === "panne" || c.ferme?.[Math.round(t)] ? 1 : 0;
      c.panne += (panne - c.panne) * Math.min(1, h * 9);
    });

    const maintenant = performance.now();
    G.forEach((g, i) => {
      let gx, gy, w = 62, z = 15.5;
      const la = (g.a >= 0 ? 1 - g.q : 0) + (g.b >= 0 ? g.q : 0);
      g.la += (la - g.la) * Math.min(1, h * 10);
      const nuit = (x) => (x >= 0 && lieux[x].genre === "dehors" ? 0 : 1);
      const lum = (g.a >= 0 ? nuit(g.a) * (1 - g.q) : 0) + (g.b >= 0 ? nuit(g.b) * g.q : 0);
      g.lum += (lum - g.lum) * Math.min(1, h * 7);
      if (tenu?.g === g) {
        [gx, gy, w, z] = [tenu.x, tenu.y, 900, 52];
      } else {
        const seuil = (x, autre) => (x >= 0 ? [C[x].x, C[x].y] : [autre >= 0 ? (C[autre].ax < W / 2 ? -rp * 1.6 : W + rp * 1.6) : W / 2, autre >= 0 ? C[autre].ay : H + rp]);
        const A = seuil(g.a, g.b), B = seuil(g.b, g.a);
        gx = A[0] + (B[0] - A[0]) * g.q;
        gy = A[1] + (B[1] - A[1]) * g.q;
        if (g.a < 0 && g.b < 0) { g.x = gx; g.y = gy; g.vx = g.vy = 0; }
        if (g.q > 0 && g.q < 1 && g.a >= 0 && g.b >= 0) {
          // En chemin, on contourne les autres lieux au lieu de les traverser.
          const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
          let ecart = 0;
          C.forEach((c, x) => {
            if (x === g.a || x === g.b || c.R < 4) return;
            const s = ((c.x - A[0]) * dx + (c.y - A[1]) * dy) / l / l;
            if (s < 0.05 || s > 0.95) return;
            const e = (c.x - A[0]) * nx + (c.y - A[1]) * ny, m = c.R + rp + 9 - Math.abs(e);
            if (m > 0 && m > Math.abs(ecart)) ecart = e > 0 ? -m : m;
          });
          const arc = Math.sin(Math.PI * g.q);
          gx += nx * ecart * arc; gy += ny * ecart * arc;
        } else gy -= g.a >= 0 && C[g.a].genre !== "libre" ? 7 : 0;
        // Dans un lieu, on se tasse plutôt en largeur : le nom du lieu est dessous.
        g.ty = 1.7;
      }
      const vie = Math.sin(maintenant / 1700 + i * 2.1) * 1.1, vie2 = Math.cos(maintenant / 2100 + i * 1.7) * 1.1;
      g.vx += ((gx + vie - g.x) * w - g.vx * z) * h;
      g.vy += ((gy + vie2 - g.y) * w * (tenu?.g === g ? 1 : g.q > 0 && g.q < 1 ? 1 : 1.5) - g.vy * z) * h;
      g.px = g.x; g.py = g.y;
      g.x += g.vx * h; g.y += g.vy * h;
      g.haut += ((tenu?.g === g ? 1 : 0) - g.haut) * Math.min(1, h * 14);
    });

    // Se faire de la place.
    let f2 = 0;
    for (let tour = 0; tour < 3; tour++) {
      for (let i = 0; i < Q; i++)
        for (let j = 0; j < i; j++) {
          const a = G[i], b = G[j];
          if (a.la < 0.1 || b.la < 0.1) continue;
          const dx = a.x - b.x || 0.01, dy = a.y - b.y || 0.01, l = Math.hypot(dx, dy);
          let m = 2.14 * rp * Math.min(a.la, b.la);
          const loi = M.regles.some(([x, y]) => (x === i && y === j) || (x === j && y === i));
          const ma = tenu?.g === a ? 0.12 : 0.5, mb = tenu?.g === b ? 0.12 : 1 - ma;
          if (loi) {
            const memes = tenu ? tenu.g === a || tenu.g === b : (a.q > 0.25 ? a.b : a.a) === (b.q > 0.25 ? b.b : b.a);
            const portee = 3.7 * rp;
            if (memes && l < portee * 1.25) {
              f2 = Math.max(f2, borne((portee * 1.25 - l) / (portee * 0.5), 0, 1));
              paire = [a, b];
              if (l < portee) {
                const s = ((portee - l) / l) * 0.5, pa = tenu?.g === a ? 0.92 : tenu?.g === b ? 0.08 : i === M.regles[0][0] ? 0.9 : 0.1;
                a.x += dx * s * pa; a.y += dy * s * pa; b.x -= dx * s * (1 - pa); b.y -= dy * s * (1 - pa);
              }
              continue;
            }
          }
          if (l < m) {
            const s = (m - l) / l;
            a.x += dx * s * ma; a.y += dy * s * ma; b.x -= dx * s * mb; b.y -= dy * s * mb;
          }
        }
      for (let i = 0; i < K; i++) {
        const c = C[i];
        for (let j = 0; j < i; j++) {
          const d = C[j];
          if (c.R < 3 || d.R < 3) continue;
          const dx = c.x - d.x || 0.01, dy = c.y - d.y || 0.01, l = Math.hypot(dx, dy), m = c.R + d.R + 9;
          if (l < m) {
            const s = ((m - l) / l) * 0.35, mc = d.R ** 2 / (c.R ** 2 + d.R ** 2);
            c.x += dx * s * mc; c.y += dy * s * mc; d.x -= dx * s * (1 - mc); d.y -= dy * s * (1 - mc);
          }
        }
        c.x = borne(c.x, c.R + 3, W - c.R - 3);
        c.y = borne(c.y, c.R + 3, H - c.R - 3);
      }
      for (const g of G) {
        if (tenu?.g === g || g.la < 0.5) continue;
        const pose = g.q <= 0 ? g.a : g.q >= 1 ? g.b : -1;
        if (pose >= 0) {
          const c = C[pose], dx = g.x - c.x, dy = g.y - c.y, l = Math.hypot(dx, dy) || 1, m = Math.max(0, c.R - rp - 6);
          if (l < m + rp * 1.2 && l > m && g.dans === pose) { const s = (l - m) / l; g.x -= dx * s; g.y -= dy * s; }
          if (l <= m + 3) {
            if (g.dans !== pose) {
              // L'arrivée fait onduler le verre.
              const v = Math.hypot(g.vx, g.vy) || 1, a = Math.atan2(g.vy, g.vx), e = Math.min(1, v / 420) * 62;
              c.w[2] += Math.cos(2 * a) * e; c.w[3] += Math.sin(2 * a) * e;
            }
            g.dans = pose;
          } else if (l > c.R + rp) g.dans = -1;
        } else g.dans = -1;
      }
    }
    for (const g of G) {
      g.vx = (g.x - g.px) / h; g.vy = (g.y - g.py) / h;
      const v = Math.hypot(g.vx, g.vy);
      if (v > 2600) { g.vx *= 2600 / v; g.vy *= 2600 / v; }
    }
    for (const c of C) { c.vx = (c.x - c.px) / h; c.vy = (c.y - c.py) / h; }
    force += (f2 - force) * Math.min(1, h * (f2 > force ? 16 : 7));
    S[2] += ((souris ? 1 : 0) - S[2]) * Math.min(1, h * 6);

    // La règle agit d'elle-même : elle sépare, puis elle arrange.
    const kr = Math.round(t);
    if (!tenu && Math.abs(t - kr) < 0.3 && conflit(kr)) {
      depuis += h;
      if (depuis > 0.62) { depuis = 0; resoudre(kr); }
    } else depuis = 0;
  }

  // ----- Dessiner -----
  const uC = new Float32Array(K * 4), uV = new Float32Array(K * 4), uP = new Float32Array(Q * 4), uL = new Float32Array(Q * 4), uF = new Float32Array(4), uG = new Float32Array(4);
  function dessiner() {
    C.forEach((c, i) => {
      const R = c.genre === "libre" ? 0 : c.R;
      uC.set([c.x, c.y, R, c.genre === "dehors" ? 1 : 0], i * 4);
      uV.set([c.w[0], c.w[1], c.vif, c.panne], i * 4);
      const plein = borne(c.n, 0, 1);
      const y = c.y + (c.genre === "libre" ? c.R - 6 : (c.R - taille * 0.5 - 9) * doux(plein));
      c.e.style.transform = `translate3d(${c.x}px,${y}px,0) translate(-50%,-50%)`;
      c.e.style.opacity = (c.R < 12 ? 0 : 0.42 + 0.4 * plein * (c.genre === "dehors" ? 0.3 : 1) + c.vif * 0.2) * borne((c.R - 8) / 14, 0, 1);
    });
    G.forEach((g, i) => {
      const e = 0.35 + 0.65 * g.la + g.haut * 0.12;
      uP.set([g.x, g.y - g.haut * 0, rp * e, g.lum * g.la], i * 4);
      let a = g.a, b = g.b === g.a ? -1 : g.b;
      if (tenu?.g === g || g.haut > 0.3) {
        // Tenue : elle colle aux deux lieux les plus proches.
        const o = C.map((c, j) => [Math.hypot(c.x - g.x, c.y - g.y) - c.R, j]).filter(([, j]) => C[j].genre !== "libre").sort((x, y) => x[0] - y[0]);
        a = o[0] && o[0][0] < rp * 2 ? o[0][1] : -1;
        b = o[1] && o[1][0] < rp * 2 ? o[1][1] : -1;
      }
      if (a >= 0 && C[a].genre === "libre") a = -1;
      if (b >= 0 && C[b].genre === "libre") b = -1;
      uL.set([a, b, g.la > 0.05 ? (rp + 7) * e : 0, 0], i * 4);
      g.e.style.transform = `translate3d(${g.x}px,${g.y}px,0) scale(${e})`;
      g.e.style.opacity = borne(g.la * 1.6 - 0.2, 0, 1);
      g.e.style.setProperty("--l", g.lum.toFixed(3));
      g.e.style.visibility = g.la < 0.02 ? "hidden" : "";
      g.e.style.zIndex = g.haut > 0.05 ? 3 : 2;
    });
    if (paire && force > 0.002) {
      uF.set([paire[0].x, paire[0].y, paire[1].x, paire[1].y]);
      uG.set([force, rp, 0, 0]);
    } else uG.fill(0);
    peindre?.(W, H, dpr, uC, uV, uP, uL, uF, uG, S);
    dessinerRegle();
  }

  // ----- La règle des jours -----
  const curseur = faire("i", "pv-curseur", regle);
  const marques = jours.map((j, k) => {
    const m = faire("span", "", regle);
    m.textContent = N <= 14 ? (/^s\d/i.test(j.lettre) || /[\u4e00-\u9fff]/.test(j.lettre) ? j.lettre.replace(/^(周|星期)/, "") : N <= 7 || !j.numero ? j.lettre[0]?.toUpperCase() : j.numero) : j.numero || j.lettre;
    m.dataset.k = k;
    return m;
  });
  const serre = N > 14;
  regle.classList.toggle("pv-serre", serre);
  let LR = 0, pasJ = 0;
  function mesurerRegle() {
    LR = regle.clientWidth;
    pasJ = Math.min((LR - 44) / Math.max(1, N - 1), 64);
  }
  const posJ = (k) => LR / 2 + (k - (N - 1) / 2) * pasJ;
  let vu = NaN;
  function dessinerRegle() {
    if (vu === t) return;
    vu = t;
    curseur.style.transform = `translate3d(${posJ(t)}px,0,0) translateX(-50%)`;
    marques.forEach((m, k) => {
      const d = k - t, pres = Math.max(0, 1 - Math.abs(d));
      const x = posJ(k) + (serre ? Math.sign(d) * Math.min(1, Math.abs(d)) * 15 * Math.exp(-Math.abs(d) / 7) : 0);
      m.style.transform = `translate3d(${x}px,0,0) translateX(-50%)`;
      m.style.setProperty("--p", pres.toFixed(3));
    });
    regle.setAttribute("aria-valuenow", Math.round(t));
  }

  // ----- Le doigt -----
  let glisse = null, souris = false, automate = null;
  const ici = (e) => { const b = scene.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const arreter = () => { automate = null; };
  const aller = (k) => { but = borne(k, 0, N - 1); };

  scene.addEventListener("pointerdown", (e) => {
    arreter();
    const [x, y] = ici(e);
    S[0] = x; S[1] = y; souris = true;
    const i = G.findIndex((g) => g.la > 0.5 && Math.hypot(g.x - x, g.y - y) < rp + 8);
    scene.setPointerCapture(e.pointerId);
    if (i >= 0) {
      const g = G[i];
      tenu = { g, i, x: g.x, y: g.y, dx: g.x - x, dy: g.y - y, x0: x, y0: y, bouge: false, sur: gens[i].place[Math.round(t)], de: gens[i].place[Math.round(t)] };
      dire(`${gens[i].nom}.`, direLaSuite(M, i, Math.round(t)), 60000);
    } else glisse = { x, t, d: performance.now(), v: 0, px: x, pt: performance.now(), scene: true };
  });
  scene.addEventListener("pointermove", (e) => {
    const [x, y] = ici(e);
    S[0] = x; S[1] = y; souris = e.pointerType === "mouse" || !!tenu || !!glisse;
    if (tenu) {
      if (!tenu.bouge && Math.hypot(x - tenu.x0, y - tenu.y0) < 5) return;
      tenu.bouge = true;
      tenu.x = borne(x + tenu.dx, rp * 0.6, W - rp * 0.6);
      tenu.y = borne(y + tenu.dy - (e.pointerType === "touch" ? 16 : 0), rp * 0.6, H - rp * 0.6);
      let sur = -1, pres = rp * 0.5;
      C.forEach((c, j) => { const d = Math.hypot(c.x - tenu.x, c.y - tenu.y) - c.R; if (c.genre !== "libre" && c.R > 8 && d < pres) [sur, pres] = [j, d]; });
      if (sur !== tenu.sur) {
        tenu.sur = sur;
        if (sur >= 0) dire(`${gens[tenu.i].nom}${mots.a}${lieux[sur].nom}.`, jours[Math.round(t)].nom + ".", 60000);
      }
    } else if (glisse?.scene) scrub(e, x);
  });
  function scrub(e, x) {
    const m = performance.now();
    const portee = glisse.scene ? W / Math.min(4, Math.max(2, N - 1)) : pasJ;
    const avant = t;
    t = borne(glisse.t + ((x - glisse.x) / portee) * (glisse.scene ? -1 : 1), 0, N - 1);
    const dt = Math.max(1, m - glisse.pt) / 1000;
    glisse.v = glisse.v * 0.6 + ((t - avant) / dt) * 0.4;
    glisse.pt = m;
    but = t; vt = 0;
  }
  function lacher() {
    souris = false;
    if (tenu) {
      const { g, i, bouge, sur, de } = tenu, k = Math.round(t);
      tenu = null;
      if (!bouge) { silence = performance.now() + 3200; choisi = i; return; }
      const interdit = sur >= 0 && M.regles.find(([a, b]) => (a === i && gens[b].place[k] === sur) || (b === i && gens[a].place[k] === sur));
      if (interdit && lieux[sur].genre === "lieu") return dire(mots.jamais(gens[interdit[0]].nom, gens[interdit[1]].nom), "", 3200);
      if (sur < 0 || sur === de) { silence = 0; ditJour = -1; return; }
      gens[i].place[k] = sur;
      if (gens[i].motif) gens[i].motif[k] = lieux[sur].genre === "dehors" ? "conge" : "";
      g.dans = -1;
      dire(`${gens[i].nom}${mots.a}${lieux[sur].nom}.`, M.mode === "sejours" || M.choses ? "" : mots.prevenu(gens[i].nom), 3600);
      options.change?.({ qui: gens[i].nom, ou: lieux[sur].nom, jour: jours[k].nom });
    } else if (glisse) {
      const loin = borne(glisse.v * 0.16, -2, 2);
      aller(Math.round(t + (Math.abs(loin) > 0.12 ? loin : 0)));
      vt = borne(glisse.v, -12, 12);
      glisse = null;
    }
  }
  scene.addEventListener("pointerup", lacher);
  scene.addEventListener("pointercancel", lacher);
  scene.addEventListener("pointerleave", () => { if (!tenu && !glisse) souris = false; });

  const surRegle = (e) => e.clientX - regle.getBoundingClientRect().left;
  regle.addEventListener("pointerdown", (e) => {
    arreter();
    regle.setPointerCapture(e.pointerId);
    const x = surRegle(e), k = borne((x - posJ(0)) / (pasJ || 1), 0, N - 1);
    glisse = { x, t, v: 0, pt: performance.now(), debut: performance.now(), k, bouge: false };
    if (Math.abs(x - posJ(t)) > 30) { glisse.saut = true; but = Math.round(k); glisse = { ...glisse, attente: true }; const g = glisse; glisse = null; saut = g; }
  });
  let saut = null;
  regle.addEventListener("pointermove", (e) => {
    const x = surRegle(e);
    if (saut && Math.abs(x - saut.x) > 6) { glisse = { x: saut.x, t: borne((saut.x - posJ(0)) / (pasJ || 1), 0, N - 1), v: 0, pt: performance.now() }; saut = null; }
    if (glisse && !glisse.scene) scrub(e, x);
  });
  const finRegle = () => { saut = null; lacher(); };
  regle.addEventListener("pointerup", finRegle);
  regle.addEventListener("pointercancel", finRegle);
  regle.addEventListener("keydown", (e) => {
    const s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -N, End: N }[e.key];
    if (!s) return;
    e.preventDefault();
    arreter();
    aller(Math.round(but) + s);
  });

  // ----- La vie -----
  let avant = 0, reste = 0, boucle = 0, montee = 0;
  const PAS = 1 / 120;
  function image(m) {
    boucle = requestAnimationFrame(image);
    const dt = Math.min(0.05, (m - avant) / 1000 || 0);
    avant = m;
    if (!W) return;
    if (automate) automate(m);
    for (reste += dt; reste >= PAS; reste -= PAS) pas(PAS);
    direJour();
    dessiner();
  }

  /** La semaine se joue toute seule, une fois, tant que personne n'y touche. */
  function jouer(m0) {
    const arret = options.repos ?? Math.max(0, jours.findIndex((_, k) => conflit(k)));
    const long = N > 8;
    let k = 0;
    automate = (m) => {
      const s = (m - m0) / 1000;
      if (long) {
        const d = Math.min(7, N * 0.3), u = borne((s - 0.9) / d, 0, 1);
        but = t = u < 1 ? (N - 1) * (u * u * (3 - 2 * u)) : t;
        if (u >= 1) { aller(options.repos ?? 0); automate = null; }
      } else {
        const j = Math.floor((s - 0.4) / 1.35);
        const dernier = arret > 0 ? arret : N - 1;
        if (j > k && j <= dernier) aller((k = j));
        if (j > dernier) { if (!arret) aller(options.repos ?? 0); automate = null; }
      }
    };
  }

  const taillee = new ResizeObserver(() => { mesurer(); mesurerRegle(); vu = NaN; if (!montee) poser(); });
  function poser() {
    if (!W) return;
    montee = 1;
    // Tout est déjà à sa place quand on arrive.
    C.forEach((c, i) => Object.assign(c, { x: c.ax, y: c.ay, R: rayon(i, compte(i, Math.round(t))) }));
    G.forEach((g, i) => { const c = C[gens[i].place[Math.round(t)]]; g.x = (c?.x ?? W / 2) + (i % 3 - 1) * 9; g.y = (c?.y ?? H + rp) + (i % 2) * 4; g.la = c ? 1 : 0; g.lum = c && c.genre !== "dehors" ? 1 : 0; g.dans = gens[i].place[Math.round(t)]; });
    for (let i = 0; i < 260; i++) pas(PAS);
    depuis = 0;
    direJour();
    dessiner();
  }
  mesurer();
  mesurerRegle();
  poser();
  taillee.observe(racine);
  boucle = requestAnimationFrame((m) => {
    avant = m;
    if (options.jouer && !matchMedia("(prefers-reduced-motion: reduce)").matches) jouer(m);
    image(m);
  });
  document.fonts?.ready.then(() => { mesurer(); mesurerRegle(); vu = NaN; });

  return {
    modele: M,
    aller: (k) => { arreter(); aller(k); },
    jouer: () => { t = but = 0; jouer(performance.now()); },
    detruire() { cancelAnimationFrame(boucle); taillee.disconnect(); racine.replaceChildren(); racine.classList.remove("pv"); },
  };
}
