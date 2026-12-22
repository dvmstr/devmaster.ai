/**
 * Le planning vivant. Un planning entre (des jours, des lignes, des lieux), une équipe sort : les lieux sont des bulles de
 * verre liquide, les gens des pastilles qui les éclairent. Un lieu sans personne s'éteint. Une règle écrite en rouge dans le
 * tableau (« jamais Karim et Paul ensemble ») devient une force. Aucune bibliothèque, aucun cas particulier par fichier.
 *
 *   const app = monter(element, donnees, options)
 *     langue   « fr », « en », « zh » : la langue des phrases ; sans elle, celle du fichier
 *     calme    rien ne bouge tout seul
 *     regles   [["Karim", "Paul"]] : ceux qui ne vont jamais ensemble
 *     notes    ou bien les textes qui traînent dans la feuille : l'appli y trouve ses règles toute seule
 *     jour     le jour montré à l'arrivée (0 par défaut)
 *     depart   (ligne, jour) => { x, y, l, h, couleur } : la case d'où part une personne, en points, depuis le coin de l'élément
 *   app.liberer(ligne)  la pastille de cette ligne quitte sa case et rejoint son lieu (avec `depart` seulement)
 *   app.fermer()        rend l'élément vide
 */

// ---------- Les mots ----------

const MOTS = {
  fr: {
    et: " et ", virgule: ", ", espace: " ", tous: "Tout le monde est là.", personne: "Personne ne travaille.", libre: "Libre", dehors: "Congés", absents: "Absents", presents: "Au travail",
    est: { conge: "en congé", rtt: "en RTT", repos: "de repos", arret: "en arrêt" }, pas: ["n’est pas là", "ne sont pas là"], etre: ["est", "sont"],
    dispo: ["est libre", "sont libres"], gens: (n) => `${n} personnes`, vide: (n, m) => (n ? `${n} libre${n > 1 ? "s" : ""} sur ${m}.` : "Tout est pris."),
    arrive: ["arrive", "arrivent"], part: ["part", "partent"], jusque: (j) => (/^\d/.test(j) ? `jusqu’au ${j}` : `jusqu’à ${j}`), puis: ", puis ", semaine: "toute la semaine",
    jamais: (a, b) => `Jamais ${a} et ${b} ensemble.`, echange: (a, b) => `${a} et ${b} échangent.`, prevenu: (a) => `${a} est au courant.`, prevenus: "Ils sont au courant.", a: " : ", fin: ".",
    longs: { lun: "Lundi", mar: "Mardi", mer: "Mercredi", jeu: "Jeudi", ven: "Vendredi", sam: "Samedi", dim: "Dimanche" }, bas: true, jours: "Jour",
  },
  en: {
    et: " and ", virgule: ", ", espace: " ", tous: "Everyone is in.", personne: "Nobody is working.", libre: "Free", dehors: "Off", absents: "Away", presents: "At work",
    est: { conge: "on leave", rtt: "off", repos: "off", arret: "off sick" }, pas: ["is away", "are away"], etre: ["is", "are"],
    dispo: ["is free", "are free"], gens: (n) => `${n} people`, vide: (n, m) => (n ? `${n} free out of ${m}.` : "Fully booked."),
    arrive: ["arrives", "arrive"], part: ["leaves", "leave"], jusque: (j) => `until ${j}`, puis: ", then ", semaine: "all week",
    jamais: (a, b) => `Never ${a} and ${b} together.`, echange: (a, b) => `${a} and ${b} swap.`, prevenu: (a) => `${a} has been told.`, prevenus: "They have been told.", a: ": ", fin: ".",
    longs: { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" }, jours: "Day",
  },
  zh: {
    et: "和", virgule: "、", espace: "", tous: "全员到岗。", personne: "无人上班。", libre: "空闲", dehors: "休息", absents: "缺勤", presents: "在岗",
    est: { conge: "休假", rtt: "调休", repos: "休息", arret: "病假" }, pas: ["不在", "不在"], etre: ["", ""],
    dispo: ["空闲", "空闲"], gens: (n) => `${n}人`, vide: (n, m) => (n ? `${m}个中有${n}个空闲。` : "全部占用。"),
    arrive: ["到达", "到达"], part: ["离开", "离开"], jusque: (j) => `到${j}`, puis: "，然后", semaine: "整周",
    jamais: (a, b) => `${a}和${b}不能同班。`, echange: (a, b) => `${a}和${b}对调。`, prevenu: (a) => `已通知${a}。`, prevenus: "已通知两人。", a: "：", fin: "。",
    longs: {}, jours: "日期",
  },
};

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
const NON = /jamais|ne pas|pas (mettre|avec|ensemble)|eviter|interdit|separer|never|not |don'?t|avoid|≠|不|别|勿/;

/** Range un planning en trois choses : des lieux, des gens, et qui est où chaque jour. */
function comprendre(d, options) {
  const N = d.jours.length;
  const mots = MOTS[(options.langue ?? d.langue ?? "fr").slice(0, 2)] ?? MOTS.en;
  const part = (xs, f) => xs.filter(f).length / (xs.length || 1);
  const grille = d.lignes.map((l) => {
    const g = Array(N).fill(null);
    for (const b of l.blocs) for (let k = b.debut; k < Math.min(N, b.debut + b.duree); k++) g[k] = b.cle;
    return g;
  });
  const genre = new Map(d.cles.map((c) => [c.cle, Object.keys(ABSENCES).find((a) => ABSENCES[a].test(simple(c.nom))) ?? (PANNE.test(simple(c.nom)) ? "panne" : "lieu")]));
  // « M » : maladie, mais seulement au milieu d'autres absences ; ailleurs, c'est le matin.
  const m = d.cles.find((c) => simple(c.nom) === "m");
  if (m && d.cles.length > 1 && d.cles.every((c) => c === m || !/lieu|panne/.test(genre.get(c.cle)))) genre.set(m.cle, "arret");
  const noms = new Map(d.cles.map((c) => [c.cle, c.nom]));
  const jours = d.jours.map((j) => {
    const nom = (j.nom.length < 5 && mots.longs[simple(j.nom).slice(0, 3)]) || j.nom.trim();
    const nu = (j.numero ?? "").trim();
    const jour = j.date === undefined ? -1 : (Math.floor(j.date) + 6) % 7;
    return { nom: [nom, nu].filter(Boolean).join(" "), court: nom || nu, numero: nu, marque: nom || nu, repos: jour === 0 || jour === 6 };
  });

  // Qui bouge ? D'ordinaire les lignes (des gens) vont d'une clé à l'autre (des lieux). Mais dans un planning de chambres,
  // ce sont les lignes qui restent en place et les clés qui passent.
  const titre = simple(`${d.nom ?? ""} ${d.fichier ?? ""}`);
  const vraies = d.cles.filter((c) => genre.get(c.cle) === "lieu");
  const seules = part(vraies, (c) => d.lignes.filter((l) => l.blocs.some((b) => b.cle === c.cle)).length === 1);
  const passages =
    !/equipe|personnel|staff|rota|排班/.test(titre) &&
    vraies.length > 0 &&
    (part(d.lignes, (l) => FIXE.test(simple(l.nom))) >= 0.5 || /chambre|salle|gite|room|occupation|hebergement/.test(titre) || (seules >= 0.6 && vraies.length >= d.lignes.length));

  if (passages) {
    const lieux = d.lignes.map((l, i) => ({ nom: l.nom, genre: "lieu", ligne: i, ferme: grille[i].map((c) => (genre.get(c) === "panne" ? noms.get(c) : "")) }));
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
    const blocs = d.lignes.flatMap((l) => l.blocs);
    return { passages, mots, jours, lieux, gens, regles: [], choses: true, sejours: blocs.reduce((s, b) => s + b.duree, 0) / (blocs.length || 1) > 1.2, libre: -1 };
  }

  const lieux = vraies.length ? d.cles.filter((c) => /lieu|panne/.test(genre.get(c.cle))).map((c) => ({ nom: c.nom, cle: c.cle, genre: genre.get(c.cle) })) : [];
  const rang = new Map(lieux.map((l, i) => [l.cle, i]));
  let libre = -1, dehors = -1;
  if (!lieux.length) libre = lieux.push({ nom: mots.presents, genre: "lieu" }) - 1;
  else if (grille.some((g) => g.includes(null))) libre = lieux.push({ nom: mots.libre, genre: "libre" }) - 1;
  const absences = d.cles.filter((c) => !rang.has(c.cle));
  if (absences.length) dehors = lieux.push({ nom: absences.some((c) => /arret|absent/.test(genre.get(c.cle))) ? mots.absents : mots.dehors, genre: "dehors" }) - 1;
  const gens = d.lignes.map((l, i) => ({
    nom: l.nom,
    ligne: i,
    place: grille[i].map((c) => (c === null ? libre : (rang.get(c) ?? dehors))),
    motif: grille[i].map((c) => (c !== null && !rang.has(c) ? genre.get(c) : "")),
  }));
  // Une note comme « JAMAIS Karim et Paul ensemble !!! » : deux noms de l'équipe, et un non.
  const nomme = (nom) => gens.findIndex((g) => simple(g.nom) === simple(nom)) + 1 || gens.findIndex((g) => simple(g.nom).split(/[ -]/).includes(simple(nom))) + 1;
  const regles = (options.regles ?? []).map((r) => r.map((nom) => nomme(nom) - 1)).filter(([a, b]) => a >= 0 && b >= 0 && a !== b);
  for (const note of options.notes ?? []) {
    const t = simple(note);
    if (!NON.test(t)) continue;
    const cites = gens.map((g, i) => [t.search(new RegExp(`(^|[^a-z])${simple(g.nom).split(/[ -]/)[0].replace(/[^a-z0-9\u3400-\u9fff]/g, ".")}($|[^a-z])`)), i]).filter(([x]) => x >= 0).sort((a, b) => a[0] - b[0]);
    if (cites.length === 2 && !regles.some((r) => cites.every(([, i]) => r.includes(i)))) regles.push([cites[0][1], cites[1][1]]);
  }
  return { mots, jours, lieux, gens, libre, dehors, choses: part(d.lignes, (l) => CHOSE.test(simple(l.nom)) || FIXE.test(simple(l.nom))) >= 0.5, regles };
}

// ---------- Dire ----------

/** Ce que l'appli dit d'un jour, en une phrase. */
function direLeJour(M, k) {
  const { mots, gens, lieux } = M;
  const liste = (xs) => (xs.length > 2 && xs.join("").length > 16 ? mots.gens(xs.length) : xs.length > 1 ? xs.slice(0, -1).join(mots.virgule) + mots.et + xs.at(-1) : xs[0]);
  const n = (xs) => (xs.length > 1 ? 1 : 0);
  const bout = [];
  if (M.passages) {
    if (M.sejours) {
      const noms = (f) => [...new Set(gens.filter(f).map((g) => g.nom))];
      const venus = k ? noms((g) => g.place[k] >= 0 && g.place[k - 1] < 0) : [];
      const partis = k ? noms((g) => g.place[k] < 0 && g.place[k - 1] >= 0) : [];
      if (venus.length) bout.push(liste(venus) + mots.espace + mots.arrive[n(venus)]);
      else if (partis.length) bout.push(liste(partis) + mots.espace + mots.part[n(partis)]);
      if (bout.length) return bout[0] + mots.fin;
    }
    return mots.vide(lieux.filter((l, i) => !l.ferme[k] && !gens.some((g) => g.place[k] === i)).length, lieux.length);
  }
  if (M.choses) return mots.vide(gens.filter((g) => g.place[k] === M.libre).length, gens.length);
  const motifs = new Map();
  for (const g of gens) if (g.motif[k]) motifs.set(g.motif[k], [...(motifs.get(g.motif[k]) ?? []), g.nom]);
  if (gens.every((g) => g.motif[k])) return mots.personne;
  for (const [m, xs] of motifs) bout.push(liste(xs) + mots.espace + (mots.est[m] ? `${mots.etre[n(xs)]} ${mots.est[m]}`.trim() : mots.pas[n(xs)]));
  const libres = lieux[M.libre]?.genre === "libre" ? gens.filter((g) => g.place[k] === M.libre).map((g) => g.nom) : [];
  if (libres.length) bout.push(liste(libres) + mots.espace + mots.dispo[n(libres)]);
  return bout.length ? bout.slice(0, 2).join(mots.virgule === "、" ? "，" : ", ") + mots.fin : mots.tous;
}

/** La semaine d'une personne, en une phrase : « Port jusqu'à mercredi, puis Halles. » */
function direLaSuite(M, i, k) {
  const { mots, jours, gens, lieux } = M;
  const p = gens[i].place, long = jours.length > 7;
  const jour = (j) => (long ? jours[j].numero || jours[j].nom : mots.bas ? jours[j].court.toLowerCase() : jours[j].court);
  const suite = [];
  for (let j = long ? k : 0; j < p.length; j++) {
    if (suite.length && suite.at(-1).l === p[j]) suite.at(-1).fin = j;
    else suite.push({ l: p[j], fin: j });
  }
  const s = suite.filter((x) => x.l >= 0).slice(0, 2);
  if (!s.length) return "";
  if (s.length === 1) return `${lieux[s[0].l].nom} ${long || s[0].fin < p.length - 1 ? mots.jusque(jour(s[0].fin)) : mots.semaine}${mots.fin}`;
  return `${lieux[s[0].l].nom} ${mots.jusque(jour(s[0].fin))}${mots.puis}${lieux[s[1].l].nom}${mots.fin}`;
}

// ---------- Le verre ----------

const FRAG = (K, N) => `#version 300 es
precision highp float;
uniform vec2 T; uniform float D, Z;
uniform vec4 C[${K}], V[${K}], P[${N}], L[${N}], F, G; uniform vec3 S;
out vec4 o;
const vec3 CYAN = vec3(.133, .827, .933);
float fondu(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
void main() {
  vec2 p = vec2(gl_FragCoord.x, T.y * D - gl_FragCoord.y) / D;
  float d[${K}];
  for (int c = 0; c < ${K}; c++) {
    vec2 q = p - C[c].xy; float l = length(q) + 1e-4; vec2 u = q / l;
    d[c] = C[c].z < 1. ? 1e4 : l - C[c].z - dot(V[c].xy, vec2(u.x * u.x - u.y * u.y, 2. * u.x * u.y));
  }
  float m = 1e4, lum = 0.; vec2 vers = vec2(0.);
  for (int i = 0; i < ${N}; i++) {
    vec2 q = P[i].xy - p; float l2 = dot(q, q), l = sqrt(l2), e = l - L[i].z;
    if (L[i].z > 1.) {
      int a = int(L[i].x), b = int(L[i].y);
      if (a >= 0) d[a] = fondu(d[a], e, 26.);
      if (b >= 0) d[b] = fondu(d[b], e, 26.);
      if (a < 0 && b < 0) m = min(m, e);
    }
    float g = P[i].w / (1. + l2 / (P[i].z * P[i].z * 1.75)); g *= g;
    lum += g; vers += q / (l + 1.) * g;
  }
  float som = 1e-9, vif = 0., nuit = 0., chaud = 0., R = 0.;
  for (int c = 0; c < ${K}; c++) if (d[c] < 60.) {
    m = fondu(m, d[c], 12.);
    float w = exp(-max(d[c], -40.) * .22);
    som += w; vif += V[c].z * w; nuit += C[c].w * w; chaud += V[c].w * w; R += C[c].z * w;
  }
  vif /= som; nuit /= som; chaud /= som; R = som < 1e-8 ? 40. : R / som;
  vec2 n = vec2(dFdx(m), -dFdy(m)); n /= max(length(n), 1e-4);
  float e = -m, aa = .62 / D + .12, dedans = smoothstep(-aa, aa, e);
  float w = clamp(R * .34, 11., 30.), x = clamp(1. - e / w, 0., 1.), bord = x * x * x;
  // Le corps du verre : presque noir, éclairé par ceux qui sont dedans.
  vec3 teinte = mix(vec3(.045, .30, .345), vec3(.46, .20, .11), chaud);
  vec3 col = vec3(.011, .017, .020) + teinte * (lum * .62 + chaud * .05);
  // La tranche s'allume du côté des gens, prend la lumière du haut, et la rend en bas.
  float cote = max(dot(n, -normalize(vers + 1e-4)), 0.);
  float haut = max(dot(n, normalize(vec2(-.42, -.9))), 0.), bas = max(dot(n, normalize(vec2(.46, .88))), 0.);
  vec3 clair = mix(vec3(.62, .93, .98), vec3(1., .57, .44), chaud), blanc = mix(vec3(.75, .93, .96), vec3(1., .66, .54), chaud);
  col += clair * bord * cote * lum * 1.05;
  float fil = smoothstep(1.55, .25, abs(e - .85));
  col += blanc * (fil * (.13 + .72 * haut * haut + .30 * bas * bas * bas + chaud * .22) + bord * .08 * haut) * mix(1., .42, nuit);
  col += clair * exp(-pow((e - w * .42) / (w * .30), 2.)) * bas * bas * bas * bas * (.035 + .10 * min(lum, 1.)) * (1. - nuit);
  col += CYAN * vif * (fil * .85 + bord * .32);
  col += vec3(.7, .95, 1.) * fil * S.z * .45 / (1. + dot(p - S.xy, p - S.xy) / 5200.);
  col *= dedans;
  // Autour, la lueur qui passe au travers.
  col += (1. - dedans) * teinte * lum * exp(-max(m, 0.) / 20.) * .16;
  // La force : deux présences qui se refusent. Une lame de lumière entre elles, et des ondes qui y meurent.
  if (G.x > .002) {
    vec2 ab = F.zw - F.xy; float ent = length(ab), h = ent * .9; vec2 u = ab / ent, q = p - (F.xy + F.zw) * .5;
    float s = dot(q, u), v = dot(q, vec2(-u.y, u.x)) / h, t = max(1. - v * v, 0.), f = G.x;
    float lame = exp(-pow(s / (.5 + 3.4 * t * t), 2.)) * t, halo = exp(-abs(s) / (2. + 17. * t * t)) * t * t;
    float d1 = length(p - F.xy), d2 = length(p - F.zw), r = min(d1, d2), face = max(dot((p - (d1 < d2 ? F.xy : F.zw)) / max(r, 1.), d1 < d2 ? u : -u), 0.);
    float onde = 0., champ = max(ent * .5 - G.y, 1.);
    for (int j = 0; j < 3; j++) {
      float a = fract(Z * .8 + float(j) / 3.);
      onde += exp(-pow((r - G.y - 2. - a * champ) / 1.15, 2.)) * sin(a * 3.1416);
    }
    col += (vec3(.80, .97, 1.) * lame * lame * 1.9 + CYAN * (lame * .7 + halo * .85) + CYAN * onde * smoothstep(.35, 1., face) * 1.05) * f;
  }
  col = 1. - exp(-col * 1.55);
  col = pow(col, vec3(1. / 1.12));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  o = vec4(col + grain / 255., 1.);
}`;

/** Peint les bulles sur la carte graphique, ou rien si elle n'est pas là. */
function verre(toile, K, N) {
  const g = toile.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  if (!g) return null;
  const pro = g.createProgram();
  const pieces = [[g.VERTEX_SHADER, "#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1),0,1);}"], [g.FRAGMENT_SHADER, FRAG(K, N)]];
  for (const [type, source] of pieces) {
    const s = g.createShader(type);
    g.shaderSource(s, source);
    g.compileShader(s);
    g.attachShader(pro, s);
  }
  g.linkProgram(pro);
  if (!g.getProgramParameter(pro, g.LINK_STATUS)) return null;
  g.useProgram(pro);
  const u = Object.fromEntries([..."TDZCVPLFGS"].map((n) => [n, g.getUniformLocation(pro, n)]));
  const peindre = (v) => {
    g.viewport(0, 0, toile.width, toile.height);
    g.uniform2f(u.T, v.W, v.H);
    g.uniform1f(u.D, v.dpr);
    g.uniform1f(u.Z, v.t);
    for (const n of "CVPLFG") g.uniform4fv(u[n], v[n]);
    g.uniform3fv(u.S, v.S);
    g.drawArrays(g.TRIANGLES, 0, 3);
  };
  peindre.fermer = () => g.getExtension("WEBGL_lose_context")?.loseContext();
  return peindre;
}

/** Sans carte graphique : les mêmes bulles, plus simples. */
function crayon(toile, K, N) {
  const c = toile.getContext("2d");
  const peindre = ({ W, H, dpr, C, V, P, L, F, G }) => {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = "#000";
    c.fillRect(0, 0, W, H);
    const rond = (x, y, r) => (c.beginPath(), c.arc(x, y, Math.max(0, r), 0, 7));
    const bulle = (x, y, r, lum, vif, chaud) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r), f = chaud > 0.5 ? "120 62 40" : "20 104 118";
      g.addColorStop(0, `rgb(${f}/${0.34 * lum})`);
      g.addColorStop(1, `rgb(${f}/${0.1 * lum})`);
      rond(x, y, r);
      c.fillStyle = "#06090a";
      c.fill();
      c.fillStyle = g;
      c.fill();
      const b = c.createLinearGradient(x - r * 0.4, y - r, x + r * 0.4, y + r), t = vif > 0.3 ? "34 211 238" : chaud > 0.5 ? "255 146 112" : "190 228 235";
      b.addColorStop(0, `rgb(${t}/${0.35 + 0.4 * Math.max(lum, vif)})`);
      b.addColorStop(0.5, `rgb(${t}/.1)`);
      b.addColorStop(1, `rgb(${t}/.28)`);
      c.strokeStyle = b;
      c.lineWidth = 1.3;
      c.stroke();
    };
    for (let i = 0; i < N; i++) if (L[i * 4 + 2] > 1) bulle(P[i * 4], P[i * 4 + 1], L[i * 4 + 2], 0.4 * P[i * 4 + 3], 0, 0);
    for (let k = 0; k < K; k++) {
      const [x, y, r, nuit] = C.subarray(k * 4, k * 4 + 4);
      if (r > 1) bulle(x, y, r, 1 - nuit, V[k * 4 + 2], V[k * 4 + 3]);
    }
    if (G[0] > 0.01) {
      const [x1, y1, x2, y2] = F, mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = (x2 - x1) * 0.8, dy = (y2 - y1) * 0.8;
      const g = c.createLinearGradient(mx - dy, my + dx, mx + dy, my - dx);
      for (const [a, o] of [[0, 0], [0.5, G[0]], [1, 0]]) g.addColorStop(a, `rgb(150 241 255/${o})`);
      c.strokeStyle = g;
      c.lineCap = "round";
      for (const l of [16, 7, 2.5]) {
        c.globalAlpha = l > 10 ? 0.12 : l > 5 ? 0.3 : 1;
        c.lineWidth = l;
        c.beginPath();
        c.moveTo(mx - dy, my + dx);
        c.lineTo(mx + dy, my - dx);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
  };
  peindre.fermer = () => {};
  return peindre;
}

// ---------- Placer ----------

/** Le rayon qu'il faut pour ranger n cercles de rayon 1. */
const RANGE = [0, 1, 2, 2.155, 2.414, 2.701, 3, 3, 3.304, 3.613, 3.813, 3.924, 4.029, 4.236, 4.328, 4.521, 4.615, 4.792, 4.863, 4.863, 5.122];
const range = (n) => {
  const i = Math.floor(n), v = (j) => RANGE[j] ?? Math.sqrt(j / 0.76);
  return v(i) + (v(i + 1) - v(i)) * (n - i);
};
const borne = (x, a, b) => Math.min(b, Math.max(a, x));
const doux = (x) => ((x = borne(x, 0, 1)), x * x * x * (x * (x * 6 - 15) + 10));
const JEU = 12;

/** Pousse les cercles jusqu'à ce qu'ils ne se touchent plus ; rend ce qui se chevauche encore. */
function pousser(P, R, W, H, tours, tirer) {
  let reste = 0;
  for (let t = 0; t < tours; t++) {
    reste = 0;
    P.forEach((p, i) => {
      if (tirer) tirer(p, i);
      for (let j = 0; j < i; j++) {
        if (!R[i] || !R[j]) continue;
        const q = P[j], dx = p.x - q.x || 0.1, dy = p.y - q.y || 0.1, l = Math.hypot(dx, dy), m = R[i] + R[j] + JEU;
        if (l >= m) continue;
        const s = ((m - l) / l) * 0.5;
        reste = Math.max(reste, m - l);
        p.x += dx * s; p.y += dy * s; q.x -= dx * s; q.y -= dy * s;
      }
      p.x = borne(p.x, R[i] + 2, Math.max(R[i] + 2, W - R[i] - 2));
      p.y = borne(p.y, R[i] + 2, Math.max(R[i] + 2, H - R[i] - 2));
    });
  }
  return reste;
}

/** Peu de lieux : on lâche les cercles au hasard, ils se poussent, on garde le plus bel arrangement. */
function semer(R, dehors, W, H) {
  let graine = 7, mieux, note = Infinity;
  const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let essai = 0; essai < 36; essai++) {
    const P = R.map((r) => ({ x: r + hasard() * (W - 2 * r), y: r + hasard() * (H - 2 * r) }));
    let n = pousser(P, R, W, H, 130, (p, i) => {
      p.x += (W / 2 - p.x) * 0.007;
      p.y += ((i === dehors ? H : H / 2) - p.y) * 0.013;
    }) * 60;
    // Rien ne s'aligne comme dans un tableau, et le tout est au centre.
    P.forEach((p, i) => P.slice(0, i).forEach((q) => (n += Math.max(0, 14 - Math.abs(p.y - q.y)) + Math.max(0, 14 - Math.abs(p.x - q.x)))));
    const s = R.reduce((a, r) => a + r * r, 0), mil = (c) => P.reduce((a, p, i) => a + p[c] * R[i] ** 2, 0) / s;
    n += Math.abs(mil("x") - W / 2) + Math.abs(mil("y") - H / 2);
    if (n < note) [mieux, note] = [P, n];
  }
  return mieux;
}

/** Écarte les cercles d'un même jour jusqu'à ce que tous les vides se valent, entre eux comme avec les bords. */
function aerer(P, R, W, H) {
  const A = P.map((p) => ({ ...p })), la = A.map((_, i) => i).filter((i) => R[i]), pas = Math.min(W, H) * 0.2;
  const f = (g) => 1 / (Math.max(g, 0) + 9);
  pousser(A, R, W, H, 40);
  for (let z = 0; z < 140; z++) {
    const F = la.map((i) => {
      const p = A[i], r = R[i];
      let x = f(p.x - r) - f(W - p.x - r), y = f(p.y - r) - f(H - p.y - r);
      for (const j of la) {
        if (j === i) continue;
        const dx = p.x - A[j].x, dy = p.y - A[j].y, l = Math.hypot(dx, dy) || 1, g = f(l - r - R[j]);
        x += (dx / l) * g; y += (dy / l) * g;
      }
      return [x, y];
    });
    la.forEach((i, n) => {
      A[i].x = borne(A[i].x + F[n][0] * pas * (1 - z / 180), R[i] + 2, W - R[i] - 2);
      A[i].y = borne(A[i].y + F[n][1] * pas * (1 - z / 180), R[i] + 2, H - R[i] - 2);
    });
  }
  pousser(A, R, W, H, 30);
  return A;
}

/** Beaucoup de lieux : des rangées décalées, dans l'ordre, comme un nid d'abeilles. */
function ruche(K, W, H) {
  let mieux, rayon = 0;
  for (let n = 1; n <= K; n++)
    for (const pair of [n, n - 1]) {
      if (!pair) continue;
      const rangs = [];
      for (let reste = K, y = 0; reste > 0; y++) rangs.push(Math.min(reste, y % 2 ? pair : n)), (reste -= rangs.at(-1));
      const h = rangs.length, decale = h > 1 && pair === n ? 0.5 : 0;
      const r = Math.min(W / (2 * (n + decale)), H / (2 + (h - 1) * 1.732));
      if (r <= rayon * 1.02) continue;
      const px = Math.min((W - 2 * r) / Math.max(1, n - 1 + decale), 2.5 * r), py = Math.min((H - 2 * r) / Math.max(1, h - 1), 2.1 * r);
      rayon = r;
      mieux = rangs.flatMap((m, y) => {
        const glisse = decale ? (y % 2 ? 0.25 : -0.25) : 0;
        const debut = decale && m < n ? -(n - 1) / 2 : -(m - 1) / 2;
        return Array.from({ length: m }, (_, x) => ({ x: W / 2 + (debut + x + glisse) * px, y: H / 2 + (y - (h - 1) / 2) * py }));
      });
    }
  return [mieux, rayon];
}

// ---------- L'appli ----------

const CYAN = "#22d3ee";
const el = (nom, classe, parent) => {
  const e = document.createElement(nom);
  if (classe) e.className = classe;
  parent?.append(e);
  return e;
};

export function monter(racine, donnees, options = {}) {
  const M = comprendre(donnees, options);
  const { mots, jours, lieux, gens } = M;
  const N = jours.length, K = lieux.length, Q = gens.length, NQ = borne(Q, 1, 90);
  const calme = options.calme ?? matchMedia("(prefers-reduced-motion: reduce)").matches;

  racine.replaceChildren();
  const boite = el("div", "pv", racine);
  let toile = el("canvas", "pv-verre", boite);
  const dit = el("p", "pv-dit", boite);
  const scene = el("div", "pv-scene", boite);
  const regle = el("div", "pv-jours", boite);
  const cadran = el("canvas", "", regle);
  dit.setAttribute("aria-live", "polite");
  Object.assign(regle, { tabIndex: 0, role: "slider", ariaLabel: mots.jours, ariaValueMin: "0", ariaValueMax: String(N - 1) });
  regle.hidden = N < 2;

  let peindre = verre(toile, K, NQ);
  if (!peindre) {
    // Un canevas qui a servi à la carte graphique ne sait plus dessiner : on en prend un neuf.
    const neuf = el("canvas", "pv-verre");
    toile.replaceWith(neuf);
    peindre = crayon((toile = neuf), K, NQ);
  }

  const debut = borne(options.jour ?? Math.max(0, jours.findIndex((_, k) => gens.some((g) => g.place[k] >= 0))), 0, N - 1);
  const nait = !!options.depart && !calme;
  const C = lieux.map((l) => {
    const e = el("span", "pv-lieu", scene);
    e.textContent = l.nom;
    return { ...l, e, x: 0, y: 0, vx: 0, vy: 0, R: 0, vR: 0, n: 0, ax: 0, ay: 0, w: [0, 0, 0, 0], vif: 0, panne: 0, ne: !nait };
  });
  const G = gens.map((g) => {
    const e = el("button", "pv-gens", scene);
    e.type = "button";
    el("span", "", e);
    // `la` : présent sur la scène ; `lum` : allumé ; `haut` : soulevé ; `forme` : encore une case de tableau (1) ou déjà une pastille (0).
    return { ...g, e, x: 0, y: 0, vx: 0, vy: 0, lum: 0, la: 0, haut: 0, peau: 0, tard: 0, a: -1, b: -1, q: 0, dans: -1, ne: !nait, forme: 0, case: null };
  });

  // La scène : W × H, à partir de `sol` sous le haut de l'élément.
  let ancres = [], LT = 0, HT = 0, W = 0, H = 0, sol = 0, dpr = 1, marge = 0, rp = 26, corps = 13, grand = false;
  let t = debut, but = debut, vt = 0;
  let tenu = null, glisse = null, saut = null, souris = false, force = 0, paire = null, depuis = 0, automate = null;
  const S = [0, 0, 0];

  // ----- Les tailles -----
  const plume = document.createElement("canvas").getContext("2d");
  let police = "sans-serif";
  const largeur = (texte, px) => ((plume.font = `600 ${px}px ${police}`), plume.measureText(texte).width);
  const compte = (c, k) => gens.reduce((s, g) => s + (g.place[k] === c ? 1 : 0), 0);
  const sous = () => (M.passages ? corps * 0.8 + 7 : Math.max(corps * 0.8 + 11, rp * 0.6));
  /** Où s'écrit le nom d'un lieu occupé, et la largeur du verre à cette hauteur. */
  const pied = (R) => R - corps * 0.5 - (M.passages ? 6 : 9);
  const corde = (R) => 2 * Math.sqrt(Math.max(0, R * R - (pied(R) + corps * 0.36) ** 2)) - 6;
  function rayon(i, n) {
    const c = C[i], seul = c.genre === "libre" || c.genre === "dehors" || (K > 8 && !M.passages);
    if (n < 0.02 && seul) return 0;
    const vide = Math.max(rp * (M.passages ? 0.82 : 0.95), Math.min(c.l / 2 + 10, rp * 1.5));
    const plein = Math.max(1.09 * rp * range(Math.max(1, n)) + sous() * (1 - 0.5 * borne(n - 1, 0, 1) * borne(3 - n, 0, 1)), vide);
    return n >= 1 ? plein : (seul ? 0 : vide) + (plein - (seul ? 0 : vide)) * n;
  }

  function mesurer() {
    LT = racine.clientWidth; HT = racine.clientHeight;
    if (!LT || !HT) return;
    grand = LT >= 620 && HT >= 380;
    const petit = LT < 330 || HT < 280;
    boite.classList.toggle("grand", grand);
    boite.classList.toggle("petit", petit);
    police = getComputedStyle(boite).fontFamily;
    corps = grand ? borne(H * 0.044, 15, 20) : petit ? 11.5 : 13;
    dpr = Math.min(devicePixelRatio || 1, 3);
    // La lueur a le droit de dépasser un peu, jamais d'élargir la page.
    const b = racine.getBoundingClientRect();
    marge = Math.floor(borne(Math.min(b.left, document.documentElement.clientWidth - b.right), 0, 22));
    Object.assign(toile, { width: Math.round((LT + 2 * marge) * dpr), height: Math.round(HT * dpr) });
    Object.assign(toile.style, { left: `${-marge}px`, width: `${LT + 2 * marge}px`, height: `${HT}px` });
    sol = scene.offsetTop; W = scene.clientWidth; H = scene.clientHeight;
    cadran.width = regle.clientWidth * dpr; cadran.height = regle.clientHeight * dpr;
    C.forEach((c) => (c.l = largeur(c.nom, corps)));
    disposer();
    nommer();
    vu = NaN;
  }

  /** La plus grande pastille qui tienne tous les jours, et une place fixe pour chaque lieu. */
  function disposer() {
    if (!W) return;
    const abeilles = M.passages || K > 7;
    const [nid, r0] = abeilles ? ruche(K, W, H) : [];
    const vus = new Set();
    const types = jours.map((_, k) => C.map((_, i) => compte(i, k))).filter((n) => !vus.has(n.join()) && vus.add(n.join()));
    let P;
    for (rp = Math.round(borne(Math.min(W, H * 1.6) * 0.1, 26, 76)); rp >= 9; rp--) {
      const parJour = types.map((n) => n.map((x, i) => rayon(i, x)));
      const max = Math.max(...parJour.flat());
      if (2 * max > Math.min(W, H) - 6) continue;
      if (M.passages && max > r0 - 3) continue;
      if (parJour.some((R) => R.reduce((s, r) => s + (r ? (r + JEU / 2) ** 2 * Math.PI : 0), 0) > W * H * 0.8)) continue;
      const R = C.map((_, i) => parJour.map((p) => p[i]).sort((a, b) => a - b)[Math.floor((parJour.length - 1) * 0.75)] || rp);
      P = nid?.map((p) => ({ ...p })) ?? semer(R, M.dehors ?? -1, W, H);
      const serre = parJour.some((R) => pousser(P.map((p) => ({ ...p })), R, W, H, 50) > 5);
      if (!serre) break;
    }
    P ??= nid ?? semer(C.map(() => rp), -1, W, H);
    // Chaque lieu garde sa place dans l'ensemble ; mais chaque jour, l'ensemble prend ses aises.
    const faits = new Map();
    ancres = jours.map((_, k) => {
      const n = C.map((_, i) => compte(i, k)), cle = n.join();
      if (!faits.has(cle)) faits.set(cle, nid ? P : aerer(P, n.map((x, i) => rayon(i, x)), W, H));
      return faits.get(cle);
    });
  }

  /** Écrit chaque nom dans sa pastille, tous à la même taille ; s'ils n'y tiennent pas, leurs initiales. */
  function nommer() {
    const tient = (l) => {
      for (let px = Math.min(grand ? 32 : 15.5, rp * (grand ? 0.4 : 0.52)); px >= 8; px -= 0.5) {
        const h = px * 1.06;
        if (l.every((x, j) => largeur(x, px) / 2 < Math.sqrt(Math.max(0, (rp - rp * 0.13) ** 2 - (Math.abs((j - (l.length - 1) / 2) * h) + px * 0.34) ** 2)))) return px;
      }
      return 0;
    };
    const choix = G.map((g) => {
      const m = g.nom.split(/(?<=-)|\s+/), coupes = [[g.nom], ...m.slice(1).map((_, i) => [m.slice(0, i + 1).join(" "), m.slice(i + 1).join(" ")])];
      if (m.length > 2) coupes.push([m[0], m.slice(1, -1).join(" "), m.at(-1)]);
      return coupes.map((l) => [tient(l), l]).sort((a, b) => b[0] - a[0])[0];
    });
    const px = Math.min(...choix.map((c) => c[0])), court = px < 10;
    const initiales = G.map((g) => g.nom.replace(/^(mme|m\.|mr|mrs|famille|groupe|les?|la) /i, "").split(/[\s-]+/).map((m) => m[0]).join("").slice(0, 2).toUpperCase());
    const pxi = rp * (initiales.some((x) => x.length > 1) ? 0.8 : 1);
    G.forEach((g, i) => {
      const lignes = court ? [initiales[i]] : choix[i][1];
      g.e.firstChild.replaceChildren(...lignes.flatMap((l, j) => (j ? [el("br"), l] : [l])));
      g.e.style.fontSize = `${court ? pxi : px}px`;
      g.e.setAttribute("aria-label", g.nom);
      g.e.tabIndex = i ? -1 : 0;
      forme(g);
    });
    // Le nom d'un lieu tient dans sa bulle ; trop long, il s'abrège.
    C.forEach((c, i) => {
      const place = Math.max(corde(rayon(i, 1)) / 0.76, corps * 3.4);
      c.e.style.fontSize = `${corps}px`;
      c.titre = c.nom;
      for (let n = c.nom.length - 1; n > 2 && c.genre !== "libre" && largeur(c.titre, corps) > place; n--) c.titre = `${c.nom.slice(0, n).trim()}…`;
      c.l = largeur(c.titre, corps);
    });
  }
  function forme(g) {
    const f = g.forme, c = g.case, l = f ? 2 * rp + (c.l - 2 * rp) * f : 2 * rp, h = f ? 2 * rp + (c.h - 2 * rp) * f : 2 * rp;
    Object.assign(g.e.style, { width: `${l}px`, height: `${h}px`, margin: `${-h / 2}px 0 0 ${-l / 2}px`, borderRadius: f ? `${rp * (1 - f)}px` : "" });
    g.e.style.background = f > 0.01 ? `color-mix(in srgb, ${c.couleur ?? "#fff"} ${100 * f}%, #fff)` : "";
    g.e.firstChild.style.opacity = f > 0.01 ? borne(1 - 1.6 * f, 0, 1) : "";
  }

  // ----- La phrase -----
  let ditJour = -1, silence = 0, dernier = -1e9, ensuite = null;
  function dire(fort, suite = "", ms = 0, apres = null) {
    const s = el("span"), b = el("b", "", s), m = performance.now();
    b.textContent = fort;
    if (suite) s.append(" ", suite);
    // Vite, on remplace ; sinon l'un s'efface et l'autre arrive.
    const vite = calme || m - dernier < 260;
    for (const o of [...dit.children]) {
      if (vite) o.remove();
      else o.animate({ opacity: [getComputedStyle(o).opacity, 0], filter: ["blur(0)", "blur(5px)"] }, { duration: 160, fill: "both" }).onfinish = () => o.remove();
    }
    dit.append(s);
    s.style.fontSize = "";
    const trop = s.scrollWidth / dit.clientWidth;
    if (trop > 1) s.style.fontSize = `${Math.max(74, 98 / trop)}%`;
    if (!vite) s.animate({ opacity: [0, 1], filter: ["blur(5px)", "blur(0)"] }, { duration: 280, delay: 80, fill: "backwards" });
    dernier = m;
    silence = ms ? m + ms : 0;
    ensuite = apres;
    ditJour = -1;
  }
  function parler() {
    if (performance.now() < silence || (tenu && !ensuite)) return;
    if (ensuite) return ensuite();
    const k = Math.round(t);
    if (k === ditJour || (nait && !G.some((g) => g.ne) && Q)) return;
    dire(jours[k].nom + mots.fin, direLeJour(M, k));
    ditJour = k;
    Object.assign(regle, { ariaValueNow: String(k), ariaValueText: dit.textContent });
  }

  // ----- La règle : une force -----
  /** Un conflit ce jour-là : deux personnes que la règle sépare, au même endroit. */
  const conflit = (k) => M.regles.find(([a, b]) => gens[a].place[k] === gens[b].place[k] && lieux[gens[a].place[k]]?.genre === "lieu");
  /** L'appli s'en charge : quelqu'un prend la place, et personne ne perd la sienne. */
  function resoudre(k) {
    const [i, j] = conflit(k), P = gens[i].place[k];
    let fin = k;
    while (fin + 1 < N && gens[i].place[fin + 1] === P && gens[j].place[fin + 1] === P) fin++;
    const jourLa = (g) => g.place.slice(k, fin + 1);
    const permis = (qui, ou) => M.regles.every(([a, b]) => (a !== qui && b !== qui) || !jourLa(gens[a === qui ? b : a]).includes(ou));
    const change = (p, l) => (k && p[k - 1] !== l ? 1 : 0) + (fin + 1 < N && p[fin + 1] !== l ? 1 : 0);
    let mieux = -1, prix = Infinity;
    gens.forEach((g, c) => {
      const q = g.place[k];
      if (c === i || c === j || lieux[q]?.genre !== "lieu" || q === P || !jourLa(g).every((x) => x === q) || !permis(i, q) || !permis(c, P)) return;
      const x = change(gens[i].place, q) * 1.01 + change(g.place, P);
      if (x < prix) [mieux, prix] = [c, x];
    });
    const ou = mieux >= 0 ? gens[mieux].place[k] : lieux.findIndex((l, x) => l.genre === "lieu" && x !== P && permis(i, x));
    if (ou < 0) return void (silence = 0);
    for (let d = k; d <= fin; d++) {
      gens[i].place[d] = ou;
      if (mieux >= 0) gens[mieux].place[d] = P;
    }
    disposer();
    const [a, b] = [gens[i].nom, gens[mieux]?.nom];
    dire(mieux >= 0 ? mots.echange(a, b) : `${a}${mots.a}${lieux[ou].nom}${mots.fin}`, mieux >= 0 ? "" : mots.prevenu(a), mieux >= 0 ? 1900 : 3000, mieux >= 0 ? () => dire(mots.prevenus, "", 1900) : null);
  }

  // ----- Un pas de temps -----
  let vie = calme ? 0 : 1, repos = 0;
  function pas(h, m) {
    if (!glisse) {
      vt += ((but - t) * 78 - vt * 17.5) * h;
      t = borne(t + vt * h, 0, N - 1);
    }
    const k = Math.min(N - 1, Math.floor(t)), f = t - k, k2 = Math.min(N - 1, k + 1);
    for (const c of C) c.n = 0;
    G.forEach((g, i) => {
      const a = gens[i].place[k], b = gens[i].place[k2], q = a === b ? 0 : doux((f - 0.16) / 0.68);
      Object.assign(g, { a, b, q });
      if (tenu?.g === g || !g.ne) return;
      if (a >= 0) C[a].n += 1 - q;
      if (b >= 0) C[b].n += q;
    });
    if (tenu?.sur >= 0) C[tenu.sur].n += 1;

    // Les lieux respirent.
    const fd = doux(f);
    C.forEach((c, i) => {
      const [u, v] = [ancres[k][i], ancres[k2][i]];
      c.ax = u.x + (v.x - u.x) * fd;
      c.ay = u.y + (v.y - u.y) * fd + sol;
      const cible = c.ne ? rayon(i, c.n) : 0;
      c.vR += ((cible - c.R) * 130 - c.vR * 16.5) * h;
      c.R = Math.max(0, c.R + c.vR * h);
      c.vx += ((c.ax - c.x) * 46 - c.vx * 12) * h;
      c.vy += ((c.ay - c.y) * 46 - c.vy * 12) * h;
      [c.px, c.py] = [c.x, c.y];
      c.x += c.vx * h; c.y += c.vy * h;
      for (const z of [0, 1]) {
        c.w[z + 2] += (-c.w[z] * 380 - c.w[z + 2] * 9.5) * h;
        c.w[z] += c.w[z + 2] * h;
      }
      c.vif += ((tenu?.sur === i ? 1 : 0) - c.vif) * Math.min(1, h * 12);
      c.panne += ((c.genre === "panne" || c.ferme?.[Math.round(t)] ? 1 : 0) - c.panne) * Math.min(1, h * 9);
    });

    // Les gens suivent.
    const nuit = (x) => (x >= 0 && lieux[x].genre !== "dehors" ? 1 : 0);
    G.forEach((g, i) => {
      const moi = tenu?.g === g, la = g.ne ? (g.a >= 0 ? 1 - g.q : 0) + (g.b >= 0 ? g.q : 0) : 0;
      let gx, gy, w = 58, z = 14.6;
      g.la += (la - g.la) * Math.min(1, h * (g.forme ? 60 : 10));
      g.lum += (nuit(g.a) * (1 - g.q) + nuit(g.b) * g.q - g.lum) * Math.min(1, h * 7);
      if (g.forme) {
        g.forme = Math.max(0, g.forme - h * 3.1);
        w = 30; z = 9.5;
      }
      if (moi) [gx, gy, w, z] = [tenu.x, tenu.y, 900, 52];
      else {
        // Sans lieu, on est dehors : au bord le plus proche de là où l'on va, ou d'où l'on vient.
        const ici = (x, autre) => (x >= 0 ? [C[x].x, C[x].y] : autre >= 0 ? [C[autre].ax < LT / 2 ? -rp * 1.4 : LT + rp * 1.4, C[autre].ay] : [LT / 2, HT + rp]);
        const A = ici(g.a, g.b), B = ici(g.b, g.a);
        gx = A[0] + (B[0] - A[0]) * g.q;
        gy = A[1] + (B[1] - A[1]) * g.q;
        if (g.a < 0 && g.b < 0) {
          // Parti : il s'efface là où il est, puis attend dehors.
          if (g.la < 0.02) [g.x, g.y] = [gx, gy];
          [gx, gy, g.vx, g.vy] = [g.x, g.y, 0, 0];
        }
        if (g.q > 0 && g.a >= 0 && g.b >= 0) {
          // En chemin, on contourne les autres lieux au lieu de les traverser.
          const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
          let ecart = 0;
          C.forEach((c, x) => {
            const s = ((c.x - A[0]) * dx + (c.y - A[1]) * dy) / l / l;
            if (x === g.a || x === g.b || c.R < 4 || s < 0.05 || s > 0.95) return;
            const e = (c.x - A[0]) * nx + (c.y - A[1]) * ny, m = c.R + rp + 9 - Math.abs(e);
            if (m > Math.abs(ecart)) ecart = e > 0 ? -m : m;
          });
          // Et chacun tient sa droite : deux personnes qui échangent leur place se croisent sans se gêner.
          const droite = rp * 1.15 * Math.min(1, l / (5 * rp)), arc = Math.sin(Math.PI * g.q) * (Math.abs(ecart) > droite ? ecart : droite);
          gx += nx * arc; gy += ny * arc;
        }
        // Le nom du lieu est dessous : on se tient un peu plus haut.
        const pose = g.q < 0.5 ? g.a : g.b;
        if (pose >= 0 && C[pose].genre !== "libre") gy -= sous() * 0.42;
      }
      gx += Math.sin(m / 1700 + i * 2.1) * 1.2 * vie;
      gy += Math.cos(m / 2100 + i * 1.7) * 1.2 * vie;
      g.vx += ((gx - g.x) * w - g.vx * z) * h;
      g.vy += ((gy - g.y) * w * (moi || (g.q > 0 && g.q < 1) || g.forme ? 1 : 1.5) - g.vy * z) * h;
      [g.px, g.py] = [g.x, g.y];
      g.x += g.vx * h; g.y += g.vy * h;
      g.haut += ((moi ? 1 : 0) - g.haut) * Math.min(1, h * 14);
      const route = moi || (g.q > 0 && g.q < 1) || g.dans < 0;
      g.peau += ((route ? 1 : 0) - g.peau) * Math.min(1, h * (route ? 16 : 5));
      // Depuis combien de temps elle devrait être arrivée : elle finit par se faufiler.
      g.tard = !moi && g.dans < 0 && (g.q <= 0 || g.q >= 1) ? g.tard + h : 0;
    });

    // Se faire de la place.
    let f2 = 0;
    for (let tour = 0; tour < 3; tour++) {
      for (let i = 0; i < Q; i++)
        for (let j = 0; j < i; j++) {
          const a = G[i], b = G[j];
          if (a.la < 0.1 || b.la < 0.1 || a.forme || b.forme) continue;
          const dx = a.x - b.x || 0.01, dy = a.y - b.y || 0.01, l = Math.hypot(dx, dy), m = 2.14 * rp * Math.min(a.la, b.la);
          const tient = tenu?.g === a ? 1 : tenu?.g === b ? -1 : 0;
          if (M.regles.some(([x, y]) => (x === i && y === j) || (x === j && y === i))) {
            const memes = tient || (a.q > 0.25 ? a.b : a.a) === (b.q > 0.25 ? b.b : b.a), portee = 3.7 * rp;
            if (memes && a.lum > 0.5 && b.lum > 0.5 && l < portee * 1.25) {
              f2 = Math.max(f2, borne((portee * 1.25 - l) / (portee * 0.5), 0, 1));
              paire = [a, b];
              if (l < portee) {
                const s = ((portee - l) / l) * 0.5, pa = tient ? (tient > 0 ? 0.92 : 0.08) : M.regles.some(([x]) => x === i) ? 0.9 : 0.1;
                a.x += dx * s * pa; a.y += dy * s * pa; b.x -= dx * s * (1 - pa); b.y -= dy * s * (1 - pa);
              }
              continue;
            }
          }
          if (l >= m) continue;
          const route = !tient && (a.dans < 0 || b.dans < 0), s = ((m - l) / l) * (route ? 0.3 * borne(1 - 2 * Math.max(a.tard, b.tard), 0, 1) : 1), pa = tient ? (tient > 0 ? 0.1 : 0.9) : 0.5;
          a.x += dx * s * pa; a.y += dy * s * pa; b.x -= dx * s * (1 - pa); b.y -= dy * s * (1 - pa);
        }
      for (let i = 0; i < K; i++) {
        const c = C[i];
        if (c.R < 3) continue;
        for (let j = 0; j < i; j++) {
          const d = C[j], dx = c.x - d.x || 0.01, dy = c.y - d.y || 0.01, l = Math.hypot(dx, dy), m = c.R + d.R + JEU;
          if (d.R < 3 || l >= m) continue;
          const s = ((m - l) / l) * 0.35, mc = d.R ** 2 / (c.R ** 2 + d.R ** 2);
          c.x += dx * s * mc; c.y += dy * s * mc; d.x -= dx * s * (1 - mc); d.y -= dy * s * (1 - mc);
        }
        if (c.genre !== "libre")
          for (const g of G) {
            if (g.peau < 0.5 || g.la < 0.5 || tenu?.g === g || g.a === i || g.b === i) continue;
            const dx = c.x - g.x || 0.01, dy = c.y - g.y || 0.01, l = Math.hypot(dx, dy), m = c.R + rp + 17;
            if (l < m) { const s = ((m - l) / l) * 0.03; c.x += dx * s; c.y += dy * s; }
          }
        c.x = borne(c.x, c.R + 2, LT - c.R - 2);
        c.y = borne(c.y, sol + c.R + 2, sol + H - c.R - 2);
      }
      for (const g of G) {
        if (tenu?.g === g || g.la < 0.5 || g.forme) continue;
        const pose = g.q <= 0 ? g.a : g.q >= 1 ? g.b : -1;
        if (pose < 0) { g.dans = -1; continue; }
        const c = C[pose], dx = g.x - c.x, dy = g.y - c.y, l = Math.hypot(dx, dy) || 1, m = Math.max(0, c.R - rp - 6);
        if (l > m && g.dans === pose && l < m + rp * 1.2) {
          const s = (l - m) / l;
          g.x -= dx * s; g.y -= dy * s;
        }
        if (l <= m + 3) {
          if (g.dans !== pose && c.genre !== "libre") {
            // L'arrivée fait onduler le verre.
            const v = Math.hypot(g.vx, g.vy), a = 2 * Math.atan2(g.vy, g.vx), e = Math.min(1, v / 420) * 58;
            c.w[2] += Math.cos(a) * e; c.w[3] += Math.sin(a) * e;
          }
          g.dans = pose;
        } else if (l > c.R + rp) g.dans = -1;
      }
    }
    let agite = 0;
    for (const x of [...G, ...C]) {
      x.vx = (x.x - x.px) / h; x.vy = (x.y - x.py) / h;
      const v = Math.hypot(x.vx, x.vy);
      if (v > 2600) { x.vx *= 2600 / v; x.vy *= 2600 / v; }
      if (x.la !== 0) agite = Math.max(agite, v);
    }
    force += (f2 - force) * Math.min(1, h * (f2 > force ? 16 : 7));
    S[2] += ((souris ? 1 : 0) - S[2]) * Math.min(1, h * 6);
    const bouge = agite > 1.5 || Math.abs(but - t) > 0.002 || force > 0.003 || Math.abs(S[2] - (souris ? 1 : 0)) > 0.01 || C.some((c) => Math.abs(c.vR) > 0.5 || Math.abs(c.w[2]) + Math.abs(c.w[3]) > 0.5);

    // La règle agit d'elle-même : elle sépare, puis elle arrange.
    const kr = Math.round(t);
    if (!tenu && Math.abs(t - kr) < 0.3 && G.every((g) => g.ne) && conflit(kr)) {
      const [a, b] = conflit(kr);
      if (!depuis && force < 0.5) return true;
      if (!depuis) dire(mots.jamais(gens[a].nom, gens[b].nom), "", 6e4);
      depuis += h;
      if (depuis > 1.5) { depuis = 0; resoudre(kr); }
      return true;
    }
    if (depuis) depuis = silence = 0;
    return bouge;
  }

  // ----- Dessiner -----
  const v4 = (n) => new Float32Array(n * 4);
  const U = { C: v4(K), V: v4(K), P: v4(NQ), L: v4(NQ), F: v4(1), G: v4(1), S: new Float32Array(3) };
  function dessiner(m) {
    C.forEach((c, i) => {
      U.C.set([c.x + marge, c.y, c.genre === "libre" ? 0 : c.R, c.genre === "dehors" ? 1 : 0], i * 4);
      U.V.set([c.w[0], c.w[1], c.vif, c.panne], i * 4);
      const plein = borne(c.n, 0, 1), ferme = c.ferme?.[Math.round(t)];
      const nom = ferme || c.titre || c.nom;
      if (c.e.textContent !== nom) c.e.textContent = nom;
      const y = c.y + (c.genre === "libre" ? c.R - corps : pied(c.R) * doux(plein));
      const serre = c.genre === "libre" ? 1 : Math.min(1, (plein > 0.5 ? corde(c.R) : 2 * c.R - 10) / c.l);
      c.e.style.transform = `translate3d(${c.x}px,${y}px,0) translate(-50%,-50%) scale(${Math.max(0.6, serre)})`;
      c.e.style.opacity = ((ferme ? 0.95 : 0.46 + 0.36 * plein * (c.genre === "dehors" ? 0.2 : 1)) + c.vif * 0.2) * borne((c.R - 8) / 14, 0, 1);
      c.e.classList.toggle("pv-panne", !!ferme || (c.genre === "panne" && c.n > 0.5));
    });
    G.forEach((g, i) => {
      const e = g.forme ? 1 : (0.35 + 0.65 * g.la) * (1 + g.haut * 0.12);
      g.e.style.transform = `translate3d(${g.x}px,${g.y}px,0) scale(${e})`;
      g.e.style.opacity = g.ne ? borne(g.la * 1.6 - 0.2, 0, 1) : 0;
      g.e.style.visibility = g.la < 0.02 ? "hidden" : "";
      g.e.style.zIndex = g.haut > 0.05 ? 3 : 2;
      g.e.style.setProperty("--l", borne(g.lum + g.forme, 0, 1).toFixed(3));
      if (g.forme || g.case) forme(g);
      if (!g.forme) g.case = null;
      if (i >= NQ) return;
      U.P.set([g.x + marge, g.y, rp * e, g.lum * g.la * (1 - g.forme)], i * 4);
      let a = g.a, b = g.b === g.a ? -1 : g.b;
      if (tenu?.g === g || g.haut > 0.3) {
        // Tenue, elle colle aux deux lieux les plus proches.
        const o = C.map((c, j) => [Math.hypot(c.x - g.x, c.y - g.y) - c.R, j]).filter(([d, j]) => C[j].genre !== "libre" && C[j].R > 4 && d < rp * 2).sort((x, y) => x[0] - y[0]);
        [a, b] = [o[0]?.[1] ?? -1, o[1]?.[1] ?? -1];
      }
      const lien = (x) => (x >= 0 && C[x].genre !== "libre" ? x : -1);
      U.L.set([lien(a), lien(b), g.la > 0.05 ? (rp * (0.45 + 0.55 * g.peau) + 7 * g.peau) * e * (1 - g.forme) : 0, 0], i * 4);
    });
    U.G.fill(0);
    if (paire && force > 0.002) {
      U.F.set([paire[0].x + marge, paire[0].y, paire[1].x + marge, paire[1].y]);
      U.G.set([force, rp]);
    }
    U.S.set([S[0] + marge, S[1], S[2]]);
    peindre(Object.assign(U, { W: LT + 2 * marge, H: HT, dpr, t: m / 1000 }));
    graduer();
  }

  // ----- Les jours -----
  // Peu de jours : ils sont tous là, le disque va de l'un à l'autre. Beaucoup : une réglette glisse sous le disque.
  const long = N > 7;
  let vu = NaN;
  const texteJour = (j) => (long ? j.numero || j.marque.replace(/\p{L}+/gu, (m) => m.slice(0, 3)) : /[\u3400-\u9fff]/.test(j.marque) ? j.marque.replace(/^(周|星期)/, "") : /\d/.test(j.marque) ? j.marque : j.marque[0].toUpperCase());
  const largeJour = () => Math.max(...jours.map((j) => largeur(texteJour(j), grand ? 19 : 16)));
  const ecart = () => (long ? Math.max(grand ? 58 : 44, largeJour() + 20) : Math.min((regle.clientWidth - (grand ? 52 : 44)) / Math.max(1, N - 1), grand ? 84 : 64));
  function graduer() {
    if (vu === t || regle.hidden) return;
    vu = t;
    const c = cadran.getContext("2d"), l = regle.clientWidth, h = regle.clientHeight, p = ecart(), r = grand ? 23 : LT < 330 || HT < 280 ? 16 : 19, corpsJ = grand ? 19 : r < 19 ? 14 : 16;
    const xc = long ? l / 2 : l / 2 + (t - (N - 1) / 2) * p;
    const marques = jours.map((j, k) => {
      const texte = texteJour(j);
      if (!long) return [texte, l / 2 + (k - (N - 1) / 2) * p, 1, 1, j];
      // Une molette : les jours s'éloignent sur un cylindre.
      const a = ((k - t) * p) / (l * 0.5);
      return Math.abs(a) < 1.5 ? [texte, l / 2 + Math.sin(a) * l * 0.5, 0.72 + 0.28 * Math.cos(a), Math.cos(a) ** 1.4, j] : null;
    });
    const ecrire = (encre) => {
      for (const x of marques) {
        if (!x) continue;
        c.globalAlpha = x[3];
        c.fillStyle = encre ?? (x[4].repos && long ? "#4d575c" : "#7f8b90");
        c.font = `600 ${corpsJ * x[2]}px ${police}`;
        c.fillText(x[0], x[1], h / 2 + 0.5);
      }
      c.globalAlpha = 1;
    };
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, l, h);
    c.textAlign = "center";
    c.textBaseline = "middle";
    ecrire();
    c.save();
    c.beginPath();
    const demi = Math.max(r, (largeJour() * corpsJ) / (grand ? 19 : 16) / 2 + 10);
    c.roundRect(xc - demi, h / 2 - r, 2 * demi, 2 * r, r);
    c.fillStyle = CYAN;
    c.fill();
    c.clip();
    ecrire("#00171c");
    c.restore();
  }

  // ----- Le doigt -----
  const ici = (e) => { const b = boite.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const toucher = () => {
    if (automate) [automate, but] = [null, Math.round(but)];
    clearTimeout(filet);
    naitre();
    reveiller();
  };
  const aller = (k) => { but = borne(k, 0, N - 1); reveiller(); };
  const ecouter = (quoi, f, noms) => noms.forEach((n) => quoi.addEventListener(n, f));

  function deplacer(i, k, ou) {
    gens[i].place[k] = ou;
    disposer();
    if (gens[i].motif) gens[i].motif[k] = lieux[ou].genre === "dehors" ? "conge" : "";
    G[i].dans = -1;
    dire(`${gens[i].nom}${mots.a}${lieux[ou].nom}${mots.fin}`, M.choses ? "" : mots.prevenu(gens[i].nom), 3400);
  }
  const interdit = (i, k, ou) => lieux[ou]?.genre === "lieu" && M.regles.find(([a, b]) => (a === i && gens[b].place[k] === ou) || (b === i && gens[a].place[k] === ou));

  scene.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    toucher();
    const [x, y] = ici(e), k = Math.round(t);
    [S[0], S[1], souris] = [x, y, true];
    let i = -1, pres = rp + 9;
    G.forEach((g, j) => { const d = Math.hypot(g.x - x, g.y - y); if (g.la > 0.5 && d < pres) [i, pres] = [j, d]; });
    scene.setPointerCapture(e.pointerId);
    if (i >= 0) {
      const g = G[i], de = gens[i].place[k];
      tenu = { g, i, k, x: g.x, y: g.y, dx: g.x - x, dy: g.y - y, x0: x, y0: y, bouge: false, sur: de, de };
      dire(gens[i].nom + mots.fin, direLaSuite(M, i, k), 6e4);
    } else glisse = { x, t, v: 0, m: performance.now(), scene: true };
  });
  scene.addEventListener("pointermove", (e) => {
    const [x, y] = ici(e);
    [S[0], S[1], souris] = [x, y, e.pointerType === "mouse" || !!tenu || !!glisse];
    reveiller();
    if (glisse?.scene) return suivre(x);
    if (!tenu || (!tenu.bouge && Math.hypot(x - tenu.x0, y - tenu.y0) < 5)) return;
    tenu.bouge = true;
    tenu.x = borne(x + tenu.dx, rp * 0.6, LT - rp * 0.6);
    tenu.y = borne(y + tenu.dy - (e.pointerType === "touch" ? 14 : 0), rp * 0.6, HT - rp * 0.6);
    let sur = -1, pres = rp * 0.5;
    C.forEach((c, j) => { const d = Math.hypot(c.x - tenu.x, c.y - tenu.y) - c.R; if (c.genre !== "libre" && c.R > 8 && !c.ferme?.[tenu.k] && d < pres) [sur, pres] = [j, d]; });
    if (sur === tenu.sur) return;
    tenu.sur = sur;
    const non = interdit(tenu.i, tenu.k, sur);
    if (non) dire(mots.jamais(gens[non[0]].nom, gens[non[1]].nom), "", 6e4);
    else if (sur >= 0) dire(`${gens[tenu.i].nom}${mots.a}${lieux[sur].nom}${mots.fin}`, jours[tenu.k].nom + mots.fin, 6e4);
  });
  function suivre(x) {
    const m = performance.now(), sens = glisse.scene ? -1 / (LT / 2.4) : long ? -1 / ecart() : 1 / ecart(), avant = t;
    t = but = borne(glisse.t + (x - glisse.x) * sens, 0, N - 1);
    if (m > glisse.m) glisse.v = glisse.v * 0.55 + ((t - avant) / (m - glisse.m)) * 450;
    glisse.m = m;
    vt = 0;
    reveiller();
  }
  function lacher() {
    souris = false;
    if (glisse) {
      const { v, m } = glisse, elan = performance.now() - m > 90 ? 0 : v * (long ? 0.34 : 0.16);
      glisse = null;
      aller(Math.round(t + borne(elan, long ? -9 : -1.4, long ? 9 : 1.4)));
      vt = borne(elan * 5, -14, 14);
    } else if (tenu) {
      const { i, k, bouge, sur, de } = tenu, non = interdit(i, k, sur);
      tenu = null;
      if (!bouge) silence = performance.now() + 3600;
      else if (non) dire(mots.jamais(gens[non[0]].nom, gens[non[1]].nom), "", 2600);
      else if (sur < 0 || sur === de) silence = 0;
      else deplacer(i, k, sur);
    }
    reveiller();
  }
  ecouter(scene, lacher, ["pointerup", "pointercancel"]);
  scene.addEventListener("pointerleave", () => { if (!tenu && !glisse) souris = false; reveiller(); });

  const surRegle = (e) => e.clientX - regle.getBoundingClientRect().left;
  const jourA = (x) => borne(long ? t + (Math.asin(borne((x - regle.clientWidth / 2) / (regle.clientWidth / 2), -1, 1)) * regle.clientWidth) / 2 / ecart() : (x - regle.clientWidth / 2) / ecart() + (N - 1) / 2, 0, N - 1);
  regle.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    toucher();
    regle.setPointerCapture(e.pointerId);
    const x = surRegle(e);
    // Le disque se prend ; ailleurs, on y va, ou l'on fait glisser.
    if (!long && Math.abs(jourA(x) - t) * ecart() < 26) glisse = { x, t, v: 0, m: performance.now() };
    else { saut = { x, k: jourA(x), t }; if (!long) aller(Math.round(saut.k)); }
  });
  regle.addEventListener("pointermove", (e) => {
    const x = surRegle(e);
    if (saut && Math.abs(x - saut.x) > 6) [glisse, saut] = [{ x: saut.x, t: long ? saut.t : saut.k, v: 0, m: performance.now() }, null];
    if (glisse && !glisse.scene) suivre(x);
  });
  ecouter(regle, () => { if (saut && long) aller(Math.round(saut.k)); saut = null; lacher(); }, ["pointerup", "pointercancel"]);
  regle.addEventListener("keydown", (e) => {
    const s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -N, End: N }[e.key];
    if (!s) return;
    e.preventDefault();
    toucher();
    aller(Math.round(but) + s);
  });
  // Au clavier : flèches de côté pour choisir quelqu'un, de haut en bas pour le changer de lieu.
  scene.addEventListener("keydown", (e) => {
    const i = G.findIndex((g) => g.e === document.activeElement), k = Math.round(t);
    const [cote, lieu] = [{ ArrowRight: 1, ArrowLeft: -1 }[e.key], { ArrowDown: 1, ArrowUp: -1 }[e.key]];
    if (i < 0 || (!cote && !lieu)) return;
    e.preventDefault();
    toucher();
    if (cote) {
      let j = i;
      do j = (j + cote + Q) % Q; while (gens[j].place[k] < 0 && j !== i);
      G[i].e.tabIndex = -1; G[j].e.tabIndex = 0; G[j].e.focus();
      return dire(gens[j].nom + mots.fin, direLaSuite(M, j, k), 4000);
    }
    let ou = gens[i].place[k];
    for (let n = 0; n < K; n++) {
      ou = (ou + lieu + K) % K;
      if (lieux[ou].genre !== "libre" && !lieux[ou].ferme?.[k] && !interdit(i, k, ou)) break;
    }
    if (ou !== gens[i].place[k]) deplacer(i, k, ou);
  });

  // ----- La vie -----
  let avant = 0, reste = 0, boucle = 0;
  const PAS = 1 / 120;
  function reveiller() {
    repos = 0;
    if (boucle || !W) return;
    avant = performance.now();
    boucle = requestAnimationFrame(image);
  }
  function image(m) {
    boucle = 0;
    const dt = borne((m - avant) / 1000, 0, 0.05);
    avant = m;
    automate?.(m);
    let bouge = !!tenu || !!glisse || !!automate || performance.now() < silence;
    for (reste += dt; reste >= PAS; reste -= PAS) bouge = pas(PAS, m) || bouge;
    parler();
    dessiner(m);
    // Quand plus rien n'arrive, la respiration se calme, puis tout s'arrête : la batterie dit merci.
    repos = bouge ? 0 : repos + dt;
    vie = calme ? 0 : vie + ((repos > 9 ? 0 : 1) - vie) * Math.min(1, dt * 1.5);
    if (repos < (calme ? 0.4 : 13)) boucle = requestAnimationFrame(image);
  }

  /** La semaine se joue toute seule, une fois, tant que personne n'y touche. */
  function jouer() {
    const m0 = performance.now(), bute = jours.findIndex((_, k) => k >= debut && conflit(k)), fin = bute >= 0 ? bute : N - 1;
    let k = debut;
    automate = (m) => {
      const s = (m - m0) / 1000;
      if (long) {
        const duree = borne(N * 0.22, 3, 7), u = borne((s - 0.8) / duree, 0, 1);
        if (u < 1) return void (t = but = debut + (N - 1 - debut) * u * u * (3 - 2 * u));
        automate = null;
        return aller(debut);
      }
      const j = debut + Math.floor((s - 0.2) / 1.45);
      if (j > k && j <= fin) aller((k = j));
      if (j <= fin) return;
      automate = null;
      if (bute < 0) aller(debut);
    };
    reveiller();
  }

  // ----- Naître -----
  function liberer(ligne) {
    if (!nait) return;
    const siens = M.passages ? G.filter((g, i) => gens[i].place[debut] === ligne) : [G[ligne]].filter(Boolean);
    const c = options.depart(ligne, debut);
    if (M.passages && C[ligne]) C[ligne].ne = true;
    for (const g of siens) {
      if (g.ne) continue;
      const ou = C[gens[G.indexOf(g)].place[debut]];
      g.ne = true;
      if (ou) ou.ne = true;
      if (!c || !ou) { Object.assign(g, { x: ou?.x ?? LT / 2, y: ou?.y ?? HT }); continue; }
      Object.assign(g, { case: c, forme: 1, la: 1, lum: 1, x: c.x + c.l / 2, y: c.y + c.h / 2, vx: 0, vy: 60, dans: -1 });
    }
    clearTimeout(filet);
    if (G.every((g, i) => g.ne || gens[i].place[debut] < 0) && C.every((c) => c.ne || !M.passages)) naitre(700);
    else filet = setTimeout(naitre, 2600);
    reveiller();
  }
  let filet = 0, eclos = !nait;
  /** Tout le monde est là : les lieux vides apparaissent, puis la semaine se joue. */
  function naitre(ms = 0) {
    clearTimeout(filet);
    if (eclos) return;
    eclos = true;
    G.forEach((g, i) => { if (!g.ne) { const c = C[gens[i].place[debut]]; Object.assign(g, { ne: true, x: c?.x ?? LT / 2, y: c?.y ?? HT }); } });
    for (const c of C) c.ne = true;
    if (ms) filet = setTimeout(jouer, ms + 500);
  }

  function poser() {
    // Tout est déjà à sa place quand on arrive.
    const k = Math.round(t);
    C.forEach((c, i) => Object.assign(c, { x: ancres[k][i].x, y: ancres[k][i].y + sol, vx: 0, vy: 0, R: c.ne ? rayon(i, compte(i, k)) : 0 }));
    G.forEach((g, i) => {
      const c = C[gens[i].place[k]];
      Object.assign(g, { x: (c?.x ?? LT / 2) + ((i % 3) - 1) * 9, y: (c?.y ?? HT + rp) + (i % 2) * 4, vx: 0, vy: 0, la: c && g.ne ? 1 : 0, lum: c && c.genre !== "dehors" ? 1 : 0, dans: gens[i].place[k] });
    });
    const regles = M.regles;
    M.regles = [];
    for (let i = 0; i < 240; i++) pas(PAS, performance.now());
    M.regles = regles;
    parler();
    dessiner(performance.now());
  }

  const vue = new ResizeObserver(() => {
    if (racine.clientWidth === LT && racine.clientHeight === HT) return;
    const premier = !W;
    mesurer();
    if (!W) return;
    if (premier || !tenu) poser();
    reveiller();
  });
  toile.addEventListener("webglcontextlost", (e) => { if (!ferme) e.preventDefault(); });
  toile.addEventListener("webglcontextrestored", () => { peindre = verre(toile, K, NQ) ?? peindre; reveiller(); });
  let ferme = false;
  if (calme) {
    const k = jours.findIndex((_, k) => conflit(k));
    if (k >= 0 && options.jour === undefined) { resoudre(k); ditJour = -1; silence = 0; ensuite = null; t = but = k; }
  }
  mesurer();
  if (W) poser();
  vue.observe(racine);
  document.fonts?.ready.then(() => {
    if (ferme) return;
    const avant = JSON.stringify([rp, ancres]);
    mesurer();
    if (W && avant !== JSON.stringify([rp, ancres]) && !tenu && !glisse) poser();
    reveiller();
  });
  if (nait) filet = setTimeout(naitre, 9000);
  else if (!calme && options.jouer !== false) filet = setTimeout(jouer, 600);
  reveiller();

  return {
    liberer,
    fermer() {
      ferme = true;
      cancelAnimationFrame(boucle);
      clearTimeout(filet);
      boucle = -1;
      vue.disconnect();
      peindre.fermer();
      racine.replaceChildren();
    },
    aller: (k) => { automate = null; aller(k); },
  };
}
