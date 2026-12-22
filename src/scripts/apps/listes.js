/**
 * Un Excel compris (type `Liste` de comprendre.ts) → une mini-appli qui vit. Aucune dépendance, aucun cas par fichier.
 * Chaque ligne du tableau devient une lumière : éteinte, elle attend ; allumée, c'est fait. Les genres des colonnes
 * choisissent la figure que ces lumières forment, le nombre qu'on lit, et les mots de la pile.
 */

// ---------- Les mots ----------

const MOTS = {
  fr: {
    tard: "Plus tard", cherche: "Rechercher", rien: "Rien trouvé", tout: "Tout est fait.", attente: "en attente", commander: "à commander", commande: "Commandé", stock: "En stock",
    appele: "Appelé", avance: "d’avancement", retards: (n) => `${n} en retard`, message: "Message envoyé à", seuil: "seuil", occupe: (n, t) => `${n} sur ${t} occupés`,
    retard: (n) => (n === 1 ? "En retard d’un jour" : `En retard de ${n} jours`), depuis: (m) => `En retard depuis ${m}`, reste: (n) => (n ? `Reste ${n}` : "Rupture"), sur: "sur", autres: (n) => `${n} lignes à ce nom`,
  },
  en: {
    tard: "Later", cherche: "Search", rien: "Nothing found", tout: "All done.", attente: "pending", commander: "to reorder", commande: "Ordered", stock: "In stock",
    appele: "Called", avance: "complete", retards: (n) => `${n} overdue`, message: "Message sent to", seuil: "minimum", occupe: (n, t) => `${n} of ${t} taken`,
    retard: (n) => (n === 1 ? "1 day overdue" : `${n} days overdue`), depuis: (m) => `Overdue since ${m}`, reste: (n) => (n ? `${n} left` : "Out of stock"), sur: "of", autres: (n) => `${n} rows with this name`,
  },
  zh: {
    tard: "稍后", cherche: "搜索", rien: "没有结果", tout: "全部完成。", attente: "待处理", commander: "待补货", commande: "已下单", stock: "有库存",
    appele: "已联系", avance: "完成度", retards: (n) => `${n} 个逾期`, message: "已通知", seuil: "下限", occupe: (n, t) => `已占 ${n}/${t}`,
    retard: (n) => `逾期 ${n} 天`, depuis: (m) => `自${m}起逾期`, reste: (n) => (n ? `剩余 ${n}` : "缺货"), sur: "/", autres: (n) => `同名 ${n} 条`,
  },
};

/** Ce que dit un statut. L'ordre compte : « à relancer » est un souci avant d'être une attente, « à livrer » attend, « livré » est fini. */
const SENS = [
  ["perdu", /annul|refus|perdu|abandon|sans suite|reject|cancel|\blost|refused|declin|取消|拒绝|作废/i],
  ["souci", /retard|urgent|bloqu|litige|impay|relanc|(?<!p)r[ée]parer|rupture|critique|hold|overdue|\blate|逾期|加急|缺货|暂停/i],
  ["attend", /^[àa] |attente|brouillon|option|^non|impr[ée]vu|to ?do|pending|draft|^new|nouveau|^待|^未/i],
  ["fini", /livr|termin|fini|^fait|sign[ée]|accept|gagn|pay[ée]|r[ée]gl[ée]|encaiss|sold[ée]|cl[oô]|embauch|confirm|valid|^bon|\bok\b|^oui|done|deliver|complet|paid|\bwon|hired|approved|closed|完成|已付|已签|已收|已交|^是/i],
  ["cours", /./],
];
const sens = (nom) => SENS.find(([, re]) => re.test(nom))[0];
/** L'argent : signer, payer, régler. Le fil se dessine alors en courbe. */
const ARGENT = /sign|accept|gagn|pay|r[ée]gl|encaiss|sold|paid|\bwon|付|签|收/i;

/** « À relancer » → « Relancé », « 待确认 » → « 已确认 » : les mots du geste viennent de ceux du fichier. */
function participe(nom) {
  const m = /^[àa] (.+)$/i.exec(nom);
  if (m) {
    const t = m[1].replace(/^(\p{L}+?)er\b/iu, "$1é").replace(/^faire\b/i, "fait");
    return t === m[1] ? "" : t[0].toUpperCase() + t.slice(1);
  }
  return /^待/.test(nom) ? nom.replace("待", "已") : "";
}
/** « Livré » → « à livrer », « Delivered » → « to deliver », « 已完成 » → « 待完成 ». */
function reste(nom, m) {
  if (/^fait/i.test(nom)) return "à faire";
  if (/^done/i.test(nom)) return "to do";
  if (/^已/.test(nom)) return nom.replace("已", "待");
  if (ARGENT.test(nom)) return m.attente;
  if (/^\p{L}+ée?s?$/iu.test(nom)) return `à ${nom.toLowerCase().replace(/ée?s?$/, "er")}`;
  if (/^\w+ed$/i.test(nom)) return `to ${nom.toLowerCase().replace(/(pp|nn|tt)ed$/, (x) => x[0]).replace(/ed$/, "")}`;
  return m.attente;
}

// ---------- Ce que la liste raconte ----------

const lisse = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const jourLocal = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 + 25569;

function raconter(d, auj) {
  const langue = (d.langue ?? "fr").slice(0, 2);
  const m = MOTS[langue] ?? MOTS.en;
  const C = d.colonnes;
  const trouve = (genre, re = /./, sauf = []) => C.findIndex((c, i) => c.genre === genre && re.test(c.nom) && !sauf.includes(i));
  const oui = (i) => (i < 0 ? undefined : i);

  const seuil = oui(trouve("nombre", /seuil|mini|alerte|minimum|\bmin\b|reorder|安全|最低|下限/i));
  const qte = seuil === undefined ? undefined : oui(trouve("nombre", /./, [seuil]));
  const part = oui(trouve("part"));
  const dates = C.flatMap((c, i) => (c.genre === "date" ? [i] : []));
  const contacts = C.flatMap((c, i) => (c.genre === "contact" ? [i] : []));
  const val = (f, i) => (i === undefined ? undefined : f.champs[i]?.n);
  const txt = (f, i) => (i === undefined ? "" : (f.champs[i]?.t ?? ""));

  // Un séjour : une date qui commence, une date qui finit, et peu de places à occuper.
  const fin = dates.find((i) => i > (d.date ?? 99) && d.fiches.every((f) => !(val(f, i) < val(f, d.date))) && mediane(d.fiches.map((f) => val(f, i) - val(f, d.date))) < 30);
  const place = fin === undefined ? undefined : oui(C.findIndex((c, i) => i !== d.titre && i !== d.statut && c.genre === "texte" && c.valeurs?.length > 1 && c.valeurs.length < 13));

  // Les états, dans l'ordre où ils avancent.
  const S = d.statut === undefined ? undefined : C[d.statut];
  let etats;
  if (S?.genre === "oui-non") etats = [{ nom: S.nom, sens: "fini" }, { nom: reste(S.nom, m).replace(/^./, (x) => x.toUpperCase()), sens: "attend" }];
  else if (S) etats = (S.valeurs ?? []).map((v) => ({ nom: v.nom, sens: sens(v.nom) }));
  else if (qte !== undefined) etats = [{ nom: m.commande, sens: "fini" }, { nom: m.commander, sens: "souci" }, { nom: m.stock, sens: "calme" }];
  else etats = [{ nom: contacts.length ? m.appele : m.tout, sens: "fini" }, { nom: "", sens: "calme" }];
  if (!etats.some((e) => e.sens === "fini")) etats.push({ nom: langue === "fr" ? "Fait" : langue === "zh" ? "已完成" : "Done", sens: "fini" });
  const fini = etats.findIndex((e) => e.sens === "fini");

  const devise = d.montant === undefined ? "" : (/[€$£¥]/.exec(d.fiches.map((f) => txt(f, d.montant)).join(""))?.[0] ?? "");
  // Une date d'origine (« envoyé le ») raconte une attente ; une échéance (« livraison ») peut être dépassée.
  const nomDate = d.date === undefined ? "" : C[d.date].nom;
  const origine = /(é|re[çc]u)e?s?( le)?$|envoy|re[çc]u|cr[ée]{2}|[ée]mis|order date|received|sent|created|下单|收到|日期$/i.test(nomDate) && !/交|到期/.test(nomDate);
  const avant = nomDate.replace(/^dates?( de| d['’])?\b ?/i, "").replace(/( le| date)$/i, "").replace(/日期$/, "");

  const lignes = d.fiches.map((f, i) => {
    const s = txt(f, d.statut);
    let e = 0;
    if (S?.genre === "oui-non") e = f.champs[d.statut]?.n ? 0 : 1;
    else if (S) e = Math.max(0, etats.findIndex((x) => x.nom === s));
    else if (qte !== undefined) e = val(f, qte) < val(f, seuil) ? 1 : 2;
    else e = 1;
    const sous = txt(f, d.sousTitre);
    return {
      i, e, f, titre: txt(f, d.titre), sous: /^\S*\d\S*$/.test(sous) ? "" : sous, code: sous, date: val(f, d.date), fin: val(f, fin), place: txt(f, place),
      montant: val(f, d.montant), pers: txt(f, d.personne), part: val(f, part), q: val(f, qte), mini: val(f, seuil),
      tel: contacts.map((c) => txt(f, c)).find((t) => /^[+\d][\d .()-]{6,}$/.test(t)), mail: contacts.map((c) => txt(f, c)).find((t) => t.includes("@")),
      mots: lisse(f.champs.map((c) => c?.t ?? "").join("\n")),
    };
  });

  // Aujourd'hui, ou le présent du fichier s'il est ancien : la dernière date d'origine, sinon le moment où « fait » cède à « à faire ».
  const jours = lignes.map((l) => l.date).filter((n) => n !== undefined).sort((a, b) => a - b);
  let present = auj;
  if (jours.length && (auj < jours[0] - 15 || auj > jours.at(-1) + 30)) {
    const autre = dates.find((i) => i !== d.date && i !== fin && mediane(d.fiches.map((f) => val(f, i))) < mediane(jours));
    present = autre !== undefined ? Math.max(...d.fiches.map((f) => val(f, autre) ?? 0)) : fin !== undefined ? jours[Math.floor(jours.length / 4)] : origine ? jours.at(-1) + 1 : (lignes.filter((l) => etats[l.e].sens !== "fini").map((l) => l.date ?? 1e9).sort((a, b) => a - b)[0] ?? jours.at(-1));
  }

  const suivi = etats.some((e) => /cours|attend|souci/.test(e.sens));
  const equipe = d.personne !== undefined && d.montant === undefined && C[d.personne].valeurs?.length > 1 && C[d.personne].valeurs.length < 7;
  const figure = qte !== undefined || part !== undefined ? "niveaux"
    : place !== undefined ? "sejours"
    : !S || (d.personne === undefined && d.montant === undefined) ? "bulles"
    : d.montant !== undefined && ARGENT.test(etats[fini].nom) ? "courbe"
    : equipe ? "equipe" : "anneau";
  return { d, C, m, langue, etats, fini, lignes, present, devise, origine, avant, figure, suivi, part, seuil, qte, fin, place, contacts, personnes: equipe ? C[d.personne].valeurs.map((v) => v.nom) : [] };
}
function mediane(xs) {
  const v = xs.filter((x) => x !== undefined && !Number.isNaN(x)).sort((a, b) => a - b);
  return v[v.length >> 1] ?? 0;
}

// ---------- Le mouvement ----------

/** Un ressort : une valeur, sa vitesse, son but. */
class Ressort {
  constructor(v = 0, k = 320, c = 30) { this.v = this.but = v; this.u = 0; this.k = k; this.c = c; }
  pas(dt) {
    this.u += ((this.but - this.v) * this.k - this.u * this.c) * dt;
    this.v += this.u * dt;
    if (Math.abs(this.u) < 0.005 && Math.abs(this.but - this.v) < 0.002) return (this.v = this.but), (this.u = 0), false;
    return true;
  }
  poser(v) { this.v = this.but = v; this.u = 0; }
}

const CYAN = [34, 211, 238], CLAIR = [150, 241, 255], BLANC = [238, 244, 246], GRIS = [66, 76, 81], NUIT = [23, 29, 32], CORAIL = [255, 146, 112];
const TEINTE = { fini: CYAN, cours: BLANC, attend: GRIS, souci: CORAIL, perdu: NUIT, calme: GRIS };
const RANG = { fini: 0, cours: 1, attend: 2, souci: 3, calme: 4, perdu: 5 };
const melange = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const rgb = (c, o = 1) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0}/${o})`;
const borne = (v, a, b) => Math.min(b, Math.max(a, v));

/** Le chemin d'une lumière : un segment aux coins ronds, droit (k = 0) ou courbé (k = 1/rayon), centré en x, y, dirigé par a. */
function tracer(c, x, y, a, l, k, w, r) {
  const h = w / 2, e = l / 2;
  r = Math.max(0, Math.min(r, h, e));
  c.beginPath();
  if (Math.abs(k) < 1e-3) {
    const co = Math.cos(a), si = Math.sin(a), P = (s, n) => [x + co * s - si * n, y + si * s + co * n];
    c.moveTo(...P(-e + r, -h));
    c.arcTo(...P(e, -h), ...P(e, 0), r); c.arcTo(...P(e, h), ...P(0, h), r);
    c.arcTo(...P(-e, h), ...P(-e, 0), r); c.arcTo(...P(-e, -h), ...P(0, -h), r);
    return c.closePath();
  }
  const R = 1 / k, cx = x - Math.sin(a) * R, cy = y + Math.cos(a) * R, f = a - Math.PI / 2, d = e / R;
  const P = (t, n) => [cx + Math.cos(f + t) * (R - n), cy + Math.sin(f + t) * (R - n)];
  const o = R + h, n = R - h, to = r / o, tn = r / n;
  c.arc(cx, cy, o, f - d + to, f + d - to);
  c.quadraticCurveTo(...P(d, -h), ...P(d, -h + r));
  c.lineTo(...P(d, h - r));
  c.quadraticCurveTo(...P(d, h), ...P(d - tn, h));
  c.arc(cx, cy, n, f + d - tn, f - d + tn, true);
  c.quadraticCurveTo(...P(-d, h), ...P(-d, h - r));
  c.lineTo(...P(-d, -h + r));
  c.quadraticCurveTo(...P(-d, -h), ...P(-d + to, -h));
  c.closePath();
}

const el = (balise, classe = "", texte = "") => {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte) e.textContent = texte;
  return e;
};
const COCHE = '<svg viewBox="0 0 24 24"><path d="m5.5 12.6 4.3 4.2L18.5 7.6"/></svg>';

// ---------- L'appli ----------

const X = 0, Y = 1, A = 2, L = 3, K = 4, W = 5, R = 6, RO = 7, VE = 8, BL = 9, O = 10, H = 11, P = 12;

export function monter(racine, donnees, options = {}) {
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const boite = el("div", "mini");
  const toile = el("canvas");
  const cadran = el("div", "cadran");
  const nombre = el("div", "nombre");
  const dit = el("div", "dit");
  const alerte = el("div", "alerte");
  const pile = el("div", "pile");
  toile.setAttribute("aria-hidden", "true");
  nombre.setAttribute("role", "status");
  cadran.append(nombre, dit, alerte);
  boite.append(toile, cadran, pile);
  racine.replaceChildren(boite);
  const c = toile.getContext("2d");
  const flou = el("canvas"), cf = flou.getContext("2d"), flou2 = el("canvas"), cf2 = flou2.getContext("2d");

  let M, N, file, filtre, quete, vise, zone, V, U, B, attente, raideur;
  let largeur = 0, hauteur = 0, dpr = 1, image = 0, avant = 0, large = false;
  const eclats = [];
  const haptique = tic();

  // ----- Les nombres et les dates, dans la langue du fichier -----
  const nf = (n, o) => new Intl.NumberFormat(M.langue, o).format(n);
  const argent = (n) => { const t = nf(Math.round(n)); return M.devise === "€" || !M.devise ? `${t}${M.devise && `\u202f${M.devise}`}` : M.devise + t; };
  const df = (n, o) => new Intl.DateTimeFormat(M.langue, { timeZone: "UTC", ...o }).format(new Date((n - 25569) * 864e5));
  function quand(l) {
    if (l.date === undefined) return ["", false];
    const n = Math.floor(l.date) - M.present, s = M.etats[l.e].sens;
    const tete = M.avant ? `${M.avant} ` : "";
    if (!M.origine && n < 0 && !/fini|perdu/.test(s)) return [n < -45 ? M.m.depuis(df(l.date, { month: "long" })) : M.m.retard(-n), true];
    const rel = Math.abs(n) < 3 || (n < 0 && n > -45) ? new Intl.RelativeTimeFormat(M.langue, { numeric: "auto" }).format(n, "day") : n > 0 && n < 7 ? df(l.date, { weekday: "long" }) : df(l.date, { day: "numeric", month: "long" });
    const t = M.langue === "zh" ? `${M.avant} ${rel}`.trim() : `${tete}${tete && M.langue === "fr" && /^\d/.test(rel) ? "le " : ""}${rel}`;
    return [t[0].toUpperCase() + t.slice(1), false];
  }

  // ----- Charger un fichier : les lumières de l'ancien deviennent celles du nouveau -----
  function donner(d) {
    M = raconter(d, options.aujourdhui ?? jourLocal());
    const n = M.lignes.length, V0 = V, N0 = N ?? 0;
    N = n;
    V = new Float64Array(n * P); U = new Float64Array(n * P); B = new Float64Array(n * P);
    attente = new Float64Array(n); raideur = new Float64Array(n).fill(210);
    for (let i = 0; i < n; i++) {
      if (V0 && N0) V.set(V0.subarray((i % N0) * P, (i % N0) * P + P), i * P);
      else V.set([largeur / 2, zone ? zone.y + zone.h / 2 : 160, 0, 4, 0, 4, 2, ...NUIT, 0, 0], i * P);
    }
    filtre = null; quete = ""; vise = null;
    boite.dataset.figure = M.figure;
    boite.setAttribute("aria-label", d.nom);
    mesurer(true);
  }

  const pendantes = () => M.lignes.filter((l) => M.suivi ? /cours|attend|souci/.test(M.etats[l.e].sens) : M.etats[l.e].sens === "souci" || (M.etats[l.e].sens === "calme" && M.qte === undefined));
  const presse = (l) => {
    const s = M.etats[l.e].sens;
    if (M.qte !== undefined) return [0, l.q / l.mini];
    if (!M.suivi) return [0, -(l.montant ?? 0)];
    return [l.tard ?? 0, s === "souci" ? 0 : 1, l.date ?? 1e9, -(l.montant ?? 0)];
  };
  const compare = (a, b) => { const p = presse(a), q = presse(b); for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] - q[i]; return a.i - b.i; };
  const garde = (l) => (filtre === null || filtre(l)) && (!quete || lisse(quete).split(/\s+/).every((q) => l.mots.includes(q)));

  /** Tout ce qui dépend des données : l'ordre, la file, le nombre. */
  function maj(retard = 0) {
    file = (filtre || quete ? M.lignes : pendantes()).filter(garde).sort(compare).map((l) => l.i);
    placer(retard);
    compter();
    empiler();
    reveiller();
  }

  // ----- Le nombre -----
  function compter(message) {
    const L0 = M.lignes, E = (l) => M.etats[l.e].sens;
    let n, texte, souci = "";
    if (vise !== null) {
      const l = L0[vise];
      n = l.montant !== undefined && M.qte === undefined ? argent(l.montant) : l.part !== undefined ? nf(l.part, { style: "percent" }) : M.qte !== undefined ? nf(l.q) : String(file.length);
      texte = l.titre;
      souci = M.qte !== undefined ? `${M.m.seuil} ${l.mini}` : "";
      if (M.part !== undefined) n = nf(l.part, { style: "percent" });
    } else if (filtre || quete) {
      n = String(file.length);
      texte = filtre?.nom ?? (file.length ? quete : M.m.rien);
      const s = file.reduce((t, i) => t + (L0[i].montant ?? 0), 0);
      if (s && M.qte === undefined) souci = argent(s);
    } else if (M.figure === "courbe") {
      n = argent(L0.filter((l) => E(l) === "fini").reduce((t, l) => t + (l.montant ?? 0), 0));
      const nom = M.etats[M.fini].nom.toLowerCase();
      texte = M.langue === "fr" ? nom.replace(/e?s?$/, (x) => (/é/.test(nom.at(-1)) ? "s" : x)) : nom;
      const r = file.reduce((t, i) => t + (L0[i].montant ?? 0), 0);
      souci = r ? `${argent(r)} ${M.m.attente}` : "";
    } else if (M.part !== undefined) {
      const poids = L0.reduce((t, l) => t + (l.montant ?? 1), 0);
      n = nf(L0.reduce((t, l) => t + (l.part ?? 0) * (l.montant ?? 1), 0) / poids, { style: "percent" });
      texte = M.m.avance;
    } else if (M.figure === "bulles" && !M.suivi) {
      n = argent(L0.reduce((t, l) => t + (l.montant ?? 0), 0));
      texte = `${N} ${M.d.nom.toLowerCase()}`;
    } else {
      n = String(file.length);
      texte = M.qte !== undefined ? M.m.commander : reste(M.etats[M.fini].nom, M.m);
      const r = file.filter((i) => quand(L0[i])[1]).length;
      souci = r ? M.m.retards(r) : "";
      if (!file.length) texte = M.m.tout;
    }
    rouler(nombre, n);
    ecrire(dit, message ?? texte);
    ecrire(alerte, message ? "" : souci);
    alerte.classList.toggle("doux", M.figure === "courbe" || vise !== null || !!filtre || !!quete);
  }
  let taire = 0;
  function annoncer(t) {
    clearTimeout(taire);
    compter(t);
    taire = setTimeout(() => compter(), 2200);
  }

  // ----- La figure -----
  function mesurer(net) {
    largeur = racine.clientWidth; hauteur = racine.clientHeight;
    if (!largeur || !hauteur || !M) return;
    dpr = Math.min(3, devicePixelRatio || 1);
    toile.width = largeur * dpr; toile.height = hauteur * dpr;
    flou.width = Math.ceil(largeur / 5); flou.height = Math.ceil(hauteur / 5);
    flou2.width = Math.ceil(largeur / 14); flou2.height = Math.ceil(hauteur / 14);
    large = largeur >= 700;
    boite.classList.toggle("large", large);
    const marge = 24, hc = 92, bas = 20;
    const z = large ? { x: 0, y: 0, w: largeur - 400 - 70, h: hauteur } : { x: marge, y: 0, w: largeur - 2 * marge, h: hauteur - hc - bas - 22 };
    pile.style.cssText = large ? `left:${largeur - 400}px;width:400px;top:${(hauteur - 110) / 2}px;height:110px` : `left:${marge}px;right:${marge}px;top:${hauteur - hc - bas}px;height:${hc}px`;
    const dedans = M.figure === "anneau";
    const tete = dedans ? 0 : large ? 170 : 116;
    zone = { ...z, y: z.y + tete, h: z.h - tete };
    cadran.style.cssText = dedans ? `left:${z.x}px;width:${z.w}px;top:${z.y}px;height:${z.h}px` : `left:${z.x}px;width:${z.w}px;top:${z.y}px;height:${tete}px`;
    maj(net ? 0.012 : 0);
  }

  const mettre = (i, v, t = 0) => { B.set(v, i * P); if (t) attente[i] = t; };
  /** Donne à chaque lumière sa place dans la figure. */
  function placer(pas) {
    const ordre = [...M.lignes].sort((a, b) => RANG[M.etats[a.e].sens] - RANG[M.etats[b.e].sens] || (M.etats[a.e].sens === "fini" ? (a.quand ?? 0) - (b.quand ?? 0) || (a.date ?? 0) - (b.date ?? 0) : compare(a, b)));
    const etat = (l) => M.etats[l.e].sens;
    const vu = (l) => (garde(l) ? 1 : 0.16);
    const { x, y, w, h } = zone;
    const nb = (s) => ordre.filter((l) => etat(l) === s).length;

    if (M.figure === "anneau") {
      const cx = x + w / 2, cy = y + h / 2, tour = 2 * Math.PI, w0 = large ? 21 : 15, R0 = Math.min(w, h) / 2 - w0 / 2 - 3;
      const groupes = Object.keys(RANG).filter((s) => nb(s)).length;
      const trou = Math.min(3, (tour * R0) / N / 4) / R0, entre = groupes > 1 ? trou + 3 / R0 : trou, arc = (tour - groupes * entre - (N - groupes) * trou) / N;
      let t = entre / 2, prec = null, k = 0;
      ordre.forEach((l, j) => {
        const s = etat(l);
        if (prec !== null) t += prec === s ? trou : entre;
        if (prec !== s) k = 0;
        const a = t + arc / 2, haut = vise === l.i ? 1 : 0, r = R0 + haut * 5;
        const teinte = s === "fini" ? melange(CYAN, CLAIR, (k / Math.max(1, nb(s) - 1)) * 0.7) : TEINTE[s];
        mettre(l.i, [cx + r * Math.sin(a), cy - r * Math.cos(a), a, arc * r, 1 / r, w0 + haut * 9, 4.5, ...teinte, vu(l), s === "fini" ? 0.6 : s === "souci" ? 0.45 : 0.08], pas * j);
        t += arc; prec = s; k++;
      });
      zone.cx = cx; zone.cy = cy; zone.r = R0;
    } else if (M.figure === "courbe") {
      const vivants = ordre.filter((l) => etat(l) !== "perdu"), total = vivants.reduce((t, l) => t + (l.montant ?? 0), 0) || 1;
      let cumul = 0;
      const px = w / Math.max(1, vivants.length - 1 + 0.6);
      vivants.forEach((l, j) => {
        cumul += l.montant ?? 0;
        const s = etat(l), g = vise === l.i ? 13 : s === "fini" ? 0.1 : 7;
        mettre(l.i, [x + px * (j + 0.3), y + h - 6 - (h - 16) * (cumul / total), 0, g, 0, g, g / 2, ...(s === "fini" ? CLAIR : TEINTE[s === "attend" ? "cours" : s]), vu(l), s === "souci" ? 0.4 : 0.1], pas * j);
      });
      ordre.filter((l) => etat(l) === "perdu").forEach((l) => mettre(l.i, [x, y + h, 0, 2, 0, 2, 1, ...NUIT, 0, 0]));
      zone.lit = vivants.filter((l) => etat(l) === "fini").map((l) => l.i);
      zone.tous = vivants.map((l) => l.i);
    } else if (M.figure === "niveaux") {
      const rangs = [...M.lignes].sort((a, b) => (M.part !== undefined ? (b.part ?? 0) - (a.part ?? 0) : a.q / a.mini - b.q / b.mini));
      const px = w / N, w0 = Math.min(px * 0.62, large ? 34 : 26);
      zone.seuil = M.part === undefined ? y + h - (h - 4) * 0.42 : null;
      rangs.forEach((l, j) => {
        const r = M.part !== undefined ? (l.part ?? 0) : niveau(l.recu ? 1.9 : l.q / l.mini);
        const s = M.part !== undefined ? (l.part >= 1 ? "fini" : etat(l) === "souci" ? "souci" : "cours") : etat(l);
        const lon = Math.max(w0, (h - 4) * r);
        mettre(l.i, [x + px * (j + 0.5), y + h - 2 - lon / 2, Math.PI / 2, lon, 0, w0 + (vise === l.i ? 5 : 0), w0 / 2, ...(s === "calme" ? melange(GRIS, BLANC, 0.25 + 0.5 * (j / N)) : TEINTE[s]), vu(l), s === "fini" ? 0.5 : s === "souci" ? 0.45 : 0.06], pas * j);
        l.x = x + px * (j + 0.5);
      });
      zone.tubes = rangs.map((l) => l.i); zone.w0 = w0;
    } else if (M.figure === "equipe") {
      const G = M.personnes, px = w / G.length, r = Math.min(px / 2 - 9, h / 2 - 16, large ? 86 : 50), w0 = r * 0.22;
      zone.gens = G.map((nom, g) => {
        const cx = x + px * (g + 0.5), cy = y + h / 2 - 11, siens = ordre.filter((l) => l.pers === nom), n = siens.length;
        const trou = n > 1 ? 4.5 / r : 0, arc = (2 * Math.PI - n * trou) / Math.max(1, n);
        siens.forEach((l, j) => {
          const a = trou / 2 + j * (arc + trou) + arc / 2, s = etat(l);
          if (l.i === tenue) return;
          mettre(l.i, [cx + r * Math.sin(a), cy - r * Math.cos(a), a, arc * r, 1 / r, w0 + (vise === l.i ? 4 : 0), w0 / 2.6, ...TEINTE[s], vu(l), s === "fini" ? 0.5 : s === "souci" ? 0.45 : 0.08], pas * (g * 3 + j));
        });
        return { nom, cx, cy, r, n: siens.filter((l) => etat(l) !== "fini").length };
      });
    } else if (M.figure === "sejours") {
      const voies = M.C[M.place].valeurs.map((v) => v.nom).sort((a, b) => a.localeCompare(b, M.langue, { numeric: true }));
      const t0 = Math.min(...M.lignes.map((l) => l.date)), t1 = Math.max(...M.lignes.map((l) => l.fin));
      const py = h / voies.length, w0 = Math.min(py * 0.62, 20), px = w / (t1 - t0);
      Object.assign(zone, { t0, t1, px, voies });
      M.lignes.forEach((l, j) => {
        const s = etat(l), lon = Math.max(w0, (l.fin - l.date) * px - 2);
        mettre(l.i, [x + ((l.date + l.fin) / 2 - t0) * px, y + py * (Math.max(0, voies.indexOf(l.place)) + 0.5), 0, lon, 0, w0 + (vise === l.i ? 4 : 0), w0 / 2, ...TEINTE[s === "attend" ? "cours" : s], vu(l), s === "fini" ? 0.4 : 0.06], pas * j);
      });
    } else {
      const forts = M.lignes.map((l) => (l.montant === undefined ? 1 : 0.25 + 0.75 * (l.montant / Math.max(...M.lignes.map((o) => o.montant ?? 1)))));
      const aire = forts.reduce((t, f) => t + f, 0), e = Math.sqrt((w * h * 0.56) / (Math.PI * aire));
      zone.rayons = forts.map((f) => Math.min(e * Math.sqrt(f), h * 0.3));
      if (!zone.bulles || zone.bulles.length !== N) zone.bulles = M.lignes.map((l, i) => { const a = i * 2.39996, r = Math.sqrt((i + 0.5) / N); return { x: x + w / 2 + Math.cos(a) * r * w * 0.45, y: y + h / 2 + Math.sin(a) * r * h * 0.45, u: 0, v: 0 }; });
      M.lignes.forEach((l, i) => {
        const s = etat(l), d = zone.rayons[i] * 2, b = zone.bulles[i];
        mettre(i, [b.x, b.y, 0, d, 0, d, d / 2, ...(s === "calme" || s === "attend" ? melange(NUIT, GRIS, 0.15 + 0.6 * forts[i]) : TEINTE[s]), vu(l), s === "fini" ? 0.4 : s === "souci" ? 0.3 : 0], pas * i * 0.5);
      });
    }
  }
  const niveau = (r) => (r <= 1 ? 0.42 * r : 0.42 + 0.58 * (1 - Math.exp(-(r - 1) * 0.75)));

  function peindre(t) {
    const { x, y, w, h } = zone;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, largeur, hauteur);
    if (M.figure === "niveaux") {
      for (const i of zone.tubes) { tracer(c, V[i * P + X], y + h / 2, Math.PI / 2, h, 0, zone.w0, zone.w0 / 2); c.fillStyle = rgb([13, 17, 19]); c.fill(); }
    }
    if (M.figure === "courbe") fil();
    // La lueur, d'abord : les lumières sur une toile minuscule, agrandie.
    cf.setTransform(0.2, 0, 0, 0.2, 0, 0);
    cf.clearRect(0, 0, largeur, hauteur);
    for (let i = 0; i < N; i++) dessiner(cf, i, true);
    cf2.setTransform(1, 0, 0, 1, 0, 0); cf2.clearRect(0, 0, flou2.width, flou2.height); cf2.imageSmoothingQuality = "high"; cf2.drawImage(flou, 0, 0, flou2.width, flou2.height);
    c.globalCompositeOperation = "lighter"; c.imageSmoothingQuality = "high";
    c.globalAlpha = 0.5; c.drawImage(flou2, 0, 0, largeur, hauteur);
    c.globalAlpha = 0.35; c.drawImage(flou, 0, 0, largeur, hauteur);
    c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    for (let i = 0; i < N; i++) dessiner(c, i, false);
    if (M.figure === "niveaux" && zone.seuil) {
      c.strokeStyle = "rgb(255 255 255/.55)"; c.lineWidth = 1; c.setLineDash([2, 4]); c.beginPath(); c.moveTo(x - 6, zone.seuil); c.lineTo(x + w + 6, zone.seuil); c.stroke(); c.setLineDash([]);
    }
    if (M.figure === "equipe") {
      c.textAlign = "center"; c.textBaseline = "middle";
      for (const g of zone.gens) {
        c.fillStyle = "#f5f7f8"; c.font = `600 ${g.r * 0.62}px ${police()}`; c.fillText(g.nom[0].toUpperCase(), g.cx, g.cy + 1);
        c.fillStyle = "#7f8b90"; c.font = `500 14px ${police()}`; c.fillText(g.nom, g.cx, g.cy + g.r + 25);
      }
    }
    for (const e of eclats) { const u = (t - e.t) / 700; if (u < 1) { c.strokeStyle = rgb(CLAIR, (1 - u) ** 2 * 0.7); c.lineWidth = 2.5 * (1 - u); c.beginPath(); c.arc(e.x, e.y, 10 + 46 * (1 - (1 - u) ** 3), 0, 7); c.stroke(); } }
  }
  let fam; const police = () => (fam ??= getComputedStyle(boite).fontFamily);
  function dessiner(k, i, lueur) {
    const p = i * P, o = V[p + O] * (lueur ? V[p + H] : 1);
    if (o < 0.01 || V[p + W] < 0.3) return;
    tracer(k, V[p + X], V[p + Y], V[p + A], Math.max(0.2, V[p + L]), V[p + K], Math.max(0.2, V[p + W]), V[p + R]);
    k.fillStyle = rgb([V[p + RO], V[p + VE], V[p + BL]], o);
    k.fill();
  }
  /** La courbe : ce qui est acquis, en lumière ; ce qui peut encore tomber, en pointillé. */
  function fil() {
    const { x, y, w, h, lit, tous } = zone;
    const pts = tous.map((i) => [V[i * P + X], V[i * P + Y]]), m = lit.length;
    const trace = (q) => { c.beginPath(); c.moveTo(...q[0]); for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1], q[i]], d = (b[0] - a[0]) / 2; c.bezierCurveTo(a[0] + d, a[1], b[0] - d, b[1], b[0], b[1]); } };
    const base = [x - 24, y + h - 6];
    const acquis = [base, ...pts.slice(0, m)], reste = pts.slice(Math.max(0, m - 1));
    if (reste.length > 1) { trace(reste); c.strokeStyle = "rgb(150 164 170/.5)"; c.lineWidth = 1.5; c.setLineDash([1, 5]); c.lineCap = "round"; c.stroke(); c.setLineDash([]); }
    if (acquis.length > 1) {
      trace(acquis);
      const fin = acquis.at(-1);
      c.lineTo(fin[0], y + h); c.lineTo(base[0], y + h); c.closePath();
      const g = c.createLinearGradient(0, fin[1], 0, y + h); g.addColorStop(0, rgb(CYAN, 0.3)); g.addColorStop(1, rgb(CYAN, 0)); c.fillStyle = g; c.fill();
      trace(acquis); const gl = c.createLinearGradient(x, 0, fin[0], 0); gl.addColorStop(0, rgb(CYAN, 0.25)); gl.addColorStop(1, rgb(CLAIR)); c.strokeStyle = gl; c.lineWidth = 3; c.lineCap = "round"; c.lineJoin = "round"; c.stroke();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(...fin, 5, 0, 7); c.fill();
    }
  }

  // ----- La boucle : elle s'arrête quand plus rien ne bouge -----
  const cartes = [];
  function reveiller() { if (!image) { avant = performance.now(); image = requestAnimationFrame(boucle); } }
  function boucle(t) {
    const dt = Math.min(0.034, (t - avant) / 1000); avant = t;
    let bouge = false;
    for (let s = 0; s < 2; s++) bouge = avancer(dt / 2) || bouge;
    for (const k of cartes) bouge = k.pas(dt) || bouge;
    peindre(t);
    while (eclats[0] && t - eclats[0].t > 700) eclats.shift();
    image = 0;
    if (bouge || eclats.length || prise) { image = requestAnimationFrame(boucle); }
  }
  function avancer(dt) {
    let bouge = false;
    if (M.figure === "bulles") bouge = graviter(dt);
    for (let i = 0; i < N; i++) {
      if (attente[i] > 0) { attente[i] -= dt; bouge = true; continue; }
      const k = raideur[i], f = 2 * Math.sqrt(k) * 0.86;
      for (let p = i * P, fin = p + P; p < fin; p++) {
        const e = B[p] - V[p];
        if (!e && !U[p]) continue;
        U[p] += (e * k - U[p] * f) * dt; V[p] += U[p] * dt;
        if (Math.abs(e) < 0.004 && Math.abs(U[p]) < 0.02) { V[p] = B[p]; U[p] = 0; } else bouge = true;
      }
    }
    return bouge;
  }
  function graviter(dt) {
    const { bulles: b, rayons: r, x, y, w, h } = zone; let agite = 0;
    for (let i = 0; i < N; i++) {
      b[i].u += (x + w / 2 - b[i].x) * 14 * dt; b[i].v += (y + h / 2 - b[i].y) * 40 * dt;
      for (let j = i + 1; j < N; j++) {
        const dx = b[j].x - b[i].x, dy = b[j].y - b[i].y, d = Math.hypot(dx, dy) || 1, m = r[i] + r[j] + 2.5;
        if (d < m) { const f = ((m - d) / d) * 0.5, a = r[j] / (r[i] + r[j]); b[i].x -= dx * f * a * 2; b[i].y -= dy * f * a * 2; b[j].x += dx * f * (1 - a) * 2; b[j].y += dy * f * (1 - a) * 2; }
      }
    }
    for (let i = 0; i < N; i++) {
      b[i].u *= 0.94; b[i].v *= 0.94; b[i].x += b[i].u * dt; b[i].y += b[i].v * dt;
      if (tenue === i) { b[i].x = doigt[0]; b[i].y = doigt[1]; b[i].u = b[i].v = 0; }
      b[i].x = borne(b[i].x, r[i], largeur - r[i]); b[i].y = borne(b[i].y, y + r[i], y + h - r[i]);
      agite = Math.max(agite, Math.abs(B[i * P + X] - b[i].x) + Math.abs(B[i * P + Y] - b[i].y));
      B[i * P + X] = b[i].x; B[i * P + Y] = b[i].y;
    }
    return agite > 0.03;
  }

  // ----- La pile -----
  function empiler() {
    const vues = file.slice(0, 3);
    for (const k of [...cartes]) if (!vues.includes(k.i)) { k.partir(); cartes.splice(cartes.indexOf(k), 1); }
    vues.forEach((i, rang) => {
      let k = cartes.find((q) => q.i === i);
      if (!k) { k = new Carte(i); cartes.push(k); k.poser(rang + 1); }
      k.ecrire(); k.ranger(rang);
    });
    pile.classList.toggle("vide", !file.length);
  }
  class Carte {
    constructor(i) {
      this.i = i;
      this.x = new Ressort(0, 300, 28); this.y = new Ressort(0, 300, 28); this.s = new Ressort(1, 300, 28); this.o = new Ressort(0, 300, 32);
      this.lieu = el("div", "lieu"); this.dom = el("div", "carte");
      this.oui = el("div", "geste oui"); this.non = el("div", "geste non");
      this.lieu.append(this.oui, this.non, this.dom);
      pile.append(this.lieu);
      this.dom.addEventListener("pointerdown", (e) => this.prendre(e));
    }
    ecrire() {
      const l = M.lignes[this.i], [q, tard] = quand(l), s = M.etats[l.e].sens;
      const g = gestes(l);
      this.oui.innerHTML = `<svg class="anneau" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15"/><circle class="tour" cx="18" cy="18" r="15" pathLength="1"/><path d="m11.4 18.6 4.4 4.3 8.8-9.2"/></svg>`;
      this.oui.append(el("span", "", g.oui)); this.non.replaceChildren(el("span", "", g.non));
      const t = el("strong", "", l.titre), d = el("b"), p = el("p");
      const suite = M.qte !== undefined ? [[M.m.reste(l.q), l.e === 1]] : [[l.sous], [q, tard || (s === "souci" && !l.sous)]];
      suite.filter(([x]) => x).forEach(([x, vif], j) => { if (j) p.append(" · "); p.append(el("span", vif ? "vif" : "", x)); });
      d.textContent = M.qte !== undefined ? `${nf(l.q)}/${nf(l.mini)}` : M.part !== undefined ? nf(l.part, { style: "percent" }) : l.montant !== undefined ? argent(l.montant) : "";
      this.dom.replaceChildren(el("i", "voile"), t, d, p);
      if (M.figure === "equipe" && l.tel) { const a = el("a", "appel"); a.href = `tel:${l.tel.replace(/[^+\d]/g, "")}`; a.setAttribute("aria-label", l.tel); a.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7.2 4.5 9.6 9 7.9 11c1 2.2 2.9 4.1 5.1 5.1l2-1.7 4.5 2.4c.3 2.1-1.2 3.7-3.3 3.7C10 20.3 3.7 14 3.5 7.8c0-2.1 1.6-3.6 3.7-3.3Z"/></svg>'; d.replaceWith(a); }
    }
    poser(rang) { this.y.poser(this.haut(rang)); this.s.poser(1 - rang * 0.065); this.o.poser(0); }
    haut = (r) => r * 10;
    ranger(r) { this.rang = r; this.y.but = this.haut(r); this.s.but = 1 - r * 0.065; this.o.but = 1; this.lieu.style.zIndex = 9 - r; this.dom.style.setProperty("--ombre", r * 0.42); this.lieu.classList.toggle("dessus", r === 0); }
    pas(dt) {
      let b = false;
      for (const r of [this.x, this.y, this.s, this.o]) { r.pas(dt / 2); b = r.pas(dt / 2) || b; }
      const x = this.x.v, u = borne(Math.abs(x) / 118, 0, 1);
      this.dom.style.transform = `translate(${x}px,${this.y.v}px) rotate(${x * 0.018}deg) scale(${this.s.v})`;
      this.dom.style.opacity = this.o.v;
      this.lieu.style.setProperty("--u", u);
      this.oui.style.opacity = x > 4 ? borne(x / 70, 0, 1) : 0; this.non.style.opacity = x < -4 ? borne(-x / 70, 0, 1) : 0;
      const pris = Math.abs(x) > 118;
      if (prise === this && pris !== this.pret) { this.pret = pris; this.lieu.classList.toggle("pret", pris); haptique(); }
      return b;
    }
    prendre(e) {
      if (this.rang || e.button || e.target.closest("a")) return;
      prise = this; this.pret = false; clearTimeout(indice);
      const x0 = e.clientX - this.x.v, y0 = e.clientY, t0 = performance.now(); let der = [[t0, e.clientX]], loin = 0;
      this.dom.setPointerCapture(e.pointerId);
      const va = (f) => { const x = f.clientX - x0; loin = Math.max(loin, Math.abs(f.clientX - e.clientX), Math.abs(f.clientY - y0)); this.x.poser(x); der.push([performance.now(), f.clientX]); if (der.length > 6) der.shift(); reveiller(); };
      const leve = () => {
        this.dom.removeEventListener("pointermove", va); this.dom.removeEventListener("pointerup", leve); this.dom.removeEventListener("pointercancel", leve);
        const [[ta, xa], [tb, xb]] = [der[0], der.at(-1)], vit = tb > ta && performance.now() - tb < 90 ? ((xb - xa) / (tb - ta)) * 1000 : 0;
        prise = null; this.lieu.classList.remove("pret");
        if (loin < 6) { this.x.but = 0; reveiller(); return ouvrir(this.i); }
        const x = this.x.v;
        if (x > 118 || (x > 34 && vit > 520)) faire(this.i, true, vit);
        else if (x < -118 || (x < -34 && vit < -520)) faire(this.i, false, vit);
        else { this.x.u = vit; this.x.but = 0; reveiller(); }
      };
      this.dom.addEventListener("pointermove", va); this.dom.addEventListener("pointerup", leve); this.dom.addEventListener("pointercancel", leve);
      reveiller();
    }
    partir() { const d = this.lieu; d.animate({ opacity: [1, 0] }, { duration: 160, fill: "both" }).onfinish = () => d.remove(); }
  }
  let prise = null, indice = 0, tenue = null, doigt = [0, 0];

  /** Les deux gestes d'une carte, avec les mots du fichier : à droite c'est fini, à gauche c'est fait pour aujourd'hui. */
  function gestes(l) {
    const e = M.etats[l.e], fin = M.etats[M.fini].nom, p = participe(e.nom);
    return { oui: /^(bon|ok|oui)$/i.test(fin) && p ? p : fin, non: p && p !== fin && e.sens !== "calme" && M.qte === undefined ? p : M.m.tard };
  }
  function faire(i, oui, vit = 900) {
    const l = M.lignes[i], g = gestes(l), k = cartes.find((q) => q.i === i);
    if (k) { cartes.splice(cartes.indexOf(k), 1); }
    if (oui) {
      l.e = M.fini; l.quand = performance.now(); l.tard = 0;
      if (M.qte !== undefined) l.recu = true;
      if (M.part !== undefined) l.part = 1;
      file = file.filter((q) => q !== i);
      placer(0); attente[i] = 0.3; compterApres(l, g.oui);
      if (k) voler(k, i, vit);
    } else {
      l.tard = (l.tard ?? 0) + 1;
      if (g.non !== M.m.tard) { let e = M.etats.findIndex((s) => s.nom === g.non); if (e < 0) e = M.etats.push({ nom: g.non, sens: "cours" }) - 1; l.e = e; }
      if (k) { const d = k.lieu; d.animate([{ transform: "none", opacity: 1 }, { transform: "translateX(-460px) rotate(-8deg)", opacity: 0 }], { duration: 300, easing: "cubic-bezier(.4,0,.8,.6)", fill: "both" }).onfinish = () => d.remove(); }
      maj();
      if (g.non !== M.m.tard) annoncer(`${M.m.message}\u00a0${l.titre}`);
    }
    empiler(); reveiller();
  }
  function compterApres(l, mot) {
    setTimeout(() => {
      const p = l.i * P; eclats.push({ x: B[p + X], y: B[p + Y], t: performance.now() }); haptique();
      maj(); annoncer(M.qte !== undefined ? `${l.titre}\n${mot.toLowerCase()}` : `${M.m.message}\n${l.titre}`);
    }, 330);
  }
  /** La carte se condense, et devient la lumière qui s'allume dans la figure. */
  function voler(k, i) {
    const d = k.dom, a = d.getBoundingClientRect(), z = boite.getBoundingClientRect(), p = i * P;
    const tx = z.left + B[p + X] - (a.left + a.width / 2) + k.x.v, ty = z.top + B[p + Y] - (a.top + a.height / 2) + k.y.v;
    k.oui.remove(); k.non.remove(); k.lieu.style.zIndex = 20;
    k.lieu.animate([{ transform: "translateY(0)" }, { transform: `translateY(${ty}px)` }], { duration: 400, easing: "cubic-bezier(.55,-.12,.75,.6)", fill: "both" });
    const r = B[p + A] > Math.PI ? B[p + A] - 2 * Math.PI : B[p + A];
    d.animate([{ transform: d.style.transform, borderRadius: "26px" }, { transform: `translateX(${tx}px) rotate(${r}rad) scale(${Math.max(0.03, B[p + L] / a.width)},${Math.max(0.06, B[p + W] / a.height)})`, borderRadius: "46px", background: "#9af1ff" }], { duration: 400, easing: "cubic-bezier(.3,.1,.3,1)", fill: "both" }).onfinish = () => k.lieu.remove();
    for (const n of d.children) n.animate({ opacity: [1, 0] }, { duration: 150, fill: "both" });
  }

  function ouvrir() {}

  // ----- Toucher la figure -----
  toile.addEventListener("pointerdown", (e) => {
    const b = toile.getBoundingClientRect(); const lire = (f) => (doigt = [f.clientX - b.left, f.clientY - b.top]);
    lire(e); clearTimeout(indice);
    const debut = [...doigt]; let bouge = false; const premier = viser(...doigt);
    if (premier === null) { if (filtre) { filtre = null; maj(); } return; }
    toile.setPointerCapture(e.pointerId);
    const attrape = M.figure === "equipe" || M.figure === "bulles";
    if (attrape) { tenue = premier; raideur[premier] = 700; }
    const voir = (i) => { if (i !== vise) { vise = i; haptique(); placer(0); compter(); reveiller(); } };
    voir(premier);
    const va = (f) => {
      lire(f); if (Math.hypot(doigt[0] - debut[0], doigt[1] - debut[1]) > 6) bouge = true;
      if (attrape) { if (M.figure === "equipe" && bouge) { const p = tenue * P; mettre(tenue, [doigt[0], doigt[1], 0, 22, 0, 22, 11, V[p + RO], V[p + VE], V[p + BL], 1, 0.5]); } reveiller(); }
      else { const i = viser(...doigt, true); if (i !== null) voir(i); }
    };
    const leve = () => {
      for (const [n, f] of [["pointermove", va], ["pointerup", leve], ["pointercancel", leve]]) toile.removeEventListener(n, f);
      const l = M.lignes[vise ?? premier];
      if (attrape) {
        raideur[tenue] = 210; tenue = null;
        if (M.figure === "equipe" && bouge) { const g = zone.gens.reduce((a, q) => (Math.hypot(q.cx - doigt[0], q.cy - doigt[1]) < Math.hypot(a.cx - doigt[0], a.cy - doigt[1]) ? q : a)); if (g.nom !== l.pers) { l.pers = g.nom; vise = null; maj(); eclats.push({ x: g.cx, y: g.cy, t: performance.now() }); haptique(); return annoncer(`${M.m.message}\n${g.nom}`); } }
      }
      vise = null;
      if (!bouge) { const s = M.etats[l.e]; const f = M.figure === "equipe" ? { nom: l.pers, ok: (q) => q.pers === l.pers } : { nom: s.nom, ok: (q) => M.etats[q.e].sens === s.sens }; filtre = filtre?.nom === f.nom ? null : Object.assign((q) => f.ok(q), { cle: f.nom }); if (filtre) filtre.nom = undefined, Object.defineProperty(filtre, "nom", { value: f.nom }); }
      maj();
    };
    for (const [n, f] of [["pointermove", va], ["pointerup", leve], ["pointercancel", leve]]) toile.addEventListener(n, f);
  });
  function viser(x, y, suite) {
    let mieux = null, d = suite ? 1e9 : 40;
    for (let i = 0; i < N; i++) {
      const p = i * P; if (B[p + O] < 0.05) continue;
      const e = M.figure === "niveaux" || M.figure === "courbe" ? Math.abs(B[p + X] - x) + (y < zone.y - 20 || y > zone.y + zone.h + 20 ? 99 : 0) : Math.max(0, Math.hypot(B[p + X] - x, B[p + Y] - y) - B[p + L] / 2);
      if (e < d) { d = e; mieux = i; }
    }
    return mieux;
  }

  // ----- Vivre dans sa boîte -----
  const vue = new ResizeObserver(() => { if (racine.clientWidth !== largeur || racine.clientHeight !== hauteur) mesurer(); });
  donner(donnees);
  vue.observe(racine);
  if (!options.silence) indice = setTimeout(() => { const k = cartes.find((q) => !q.rang); if (k) { k.x.but = 74; reveiller(); indice = setTimeout(() => { k.x.but = 0; reveiller(); }, 620); } }, 2600);

  return { donner: (d) => { cartes.splice(0).forEach((k) => k.partir()); donner(d); }, detruire: () => { vue.disconnect(); cancelAnimationFrame(image); racine.replaceChildren(); }, chercher: (q) => { quete = q; maj(); }, faire, boite, get modele() { return M; } };
}

/** Le petit tic de l'iPhone : Safari le donne quand un interrupteur change. Ailleurs, la vibration. */
function tic() {
  const l = el("label"), i = el("input");
  i.type = "checkbox"; i.setAttribute("switch", ""); l.append(i); l.setAttribute("aria-hidden", "true");
  l.style.cssText = "position:fixed;left:-99px;opacity:0;pointer-events:none"; i.tabIndex = -1;
  document.body.append(l);
  return () => (navigator.vibrate ? navigator.userActivation?.hasBeenActive && navigator.vibrate(6) : l.click());
}

/** Les chiffres qui changent roulent, les autres ne bougent pas. */
function rouler(boite, texte) {
  const avant = boite.dataset.t ?? "";
  if (avant === texte) return;
  boite.dataset.t = texte; boite.setAttribute("aria-label", texte);
  const vieux = [...boite.querySelectorAll(".c:not(.va)")], neufs = [...texte], n = neufs.length;
  const val = (t) => Number(t.replace(/[^\d]/g, "")), sens = val(texte) >= val(avant) ? 1 : -1;
  neufs.forEach((x, j) => {
    const o = vieux[vieux.length - n + j];
    if (o && o.textContent === x) return;
    const s = el("span", "c", x);
    const retard = Math.min(n - 1 - j, 5) * 22;
    if (o) { o.before(s); chasser(o, sens, retard); } else { const suivant = boite.querySelectorAll(".c:not(.va)")[j]; suivant ? suivant.before(s) : boite.append(s); }
    if (avant) s.animate([{ transform: `translateY(${sens * 0.62}em) scale(.86)`, opacity: 0, filter: "blur(7px)" }, { transform: "none", opacity: 1, filter: "blur(0)" }], { duration: 460, delay: retard, easing: "cubic-bezier(.2,1.25,.35,1)", fill: "backwards" });
  });
  vieux.slice(0, Math.max(0, vieux.length - n)).forEach((o) => chasser(o, sens, 0));
}
function chasser(o, sens, retard) {
  o.classList.add("va"); o.style.left = `${o.offsetLeft}px`; o.style.position = "absolute";
  o.animate([{ transform: "none", opacity: 1, filter: "blur(0)" }, { transform: `translateY(${-sens * 0.62}em) scale(.86)`, opacity: 0, filter: "blur(7px)" }], { duration: 300, delay: retard, easing: "cubic-bezier(.4,0,.7,.4)", fill: "both" }).onfinish = () => o.remove();
}
/** Un texte en remplace un autre, sans bouger. */
function ecrire(boite, texte) {
  if ((boite.dataset.t ?? "") === texte) return;
  const premier = boite.dataset.t === undefined;
  boite.dataset.t = texte;
  for (const o of boite.children) o.animate({ opacity: [getComputedStyle(o).opacity, 0], filter: ["blur(0)", "blur(5px)"] }, { duration: 170, fill: "both" }).onfinish = () => o.remove();
  if (!texte) return;
  const s = el("span", "", texte);
  boite.append(s);
  if (!premier) s.animate({ opacity: [0, 1], filter: ["blur(5px)", "blur(0)"] }, { duration: 300, delay: 90, fill: "backwards" });
}
