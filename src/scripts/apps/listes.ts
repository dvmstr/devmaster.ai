/**
 * Un Excel compris (type `Liste` de comprendre.ts) → une mini-appli qui vit. Aucune dépendance, aucun cas par fichier.
 *
 * Chaque ligne du tableau devient un trait de lumière : éteint il attend, allumé c'est fait. Les genres des colonnes
 * choisissent la figure que ces traits forment (anneau, courbe, niveaux, équipe, séjours, bulles), le nombre qu'on lit
 * et les mots de la pile. Un seul moteur porte tout : la naissance depuis les cases, le doigt, la carte qui devient un trait.
 */

export type Langue = "fr" | "en" | "zh";
interface Case { t: string; n?: number }
interface Colonne { nom: string; genre: string; valeurs?: { nom: string; combien: number }[] }
export interface Liste {
  nom: string; colonnes: Colonne[]; fiches: { champs: (Case | null)[] }[]; titre: number;
  sousTitre?: number; statut?: number; date?: number; montant?: number; personne?: number; langue?: string;
}
/** Une case de l'Excel dans le repère de l'élément : son coin haut gauche, sa largeur, sa hauteur, sa couleur (#rrggbb). */
export interface Depart { x: number; y: number; l: number; h: number; couleur: string }
export interface Options {
  langue?: Langue;
  /** Mouvement réduit. */
  calme?: boolean;
  /** Le jour présent, en jour Excel ; sinon, celui de l'appareil. */
  aujourdhui?: number;
  /** D'où naît le trait de la ligne i. S'il est donné, rien n'apparaît avant `liberer`. */
  depart?: (i: number) => Depart | undefined;
}
export interface MiniAppli {
  fermer(): void;
  /** Le trait de la ligne i quitte sa case ; sans i, tous ceux qui restent. */
  liberer(i?: number): void;
}

type Sens = "fini" | "souci" | "cours" | "attend" | "calme" | "perdu";
type Figure = "anneau" | "courbe" | "niveaux" | "equipe" | "sejours" | "bulles";
interface Ligne {
  i: number; e: number; titre: string; sous: string; code: string; pers: string; place: string; mots: string; tel: string; mail: string; note: string;
  date: number | undefined; fin: number | undefined; montant: number | undefined; part: number | undefined; q: number | undefined; mini: number;
  /** Combien de fois remise à plus tard ; l'ordre dans lequel elle a été finie ; déjà sortie de sa case. */
  tard: number; ordre: number; libre: boolean;
}

// ---------- Les mots ----------

const MOTS = {
  fr: {
    tard: "Plus tard", suivant: "Suivant", chercher: "Chercher", rien: "Rien à ce nom", attente: "en attente", commander: "à commander", commande: "Commandé", stock: "En stock",
    appele: "Appelé", avance: "d’avancement", message: "Message envoyé à", appeler: "Appeler", ecrire: "Écrire", noter: "Ajouter une note", fermer: "Fermer", fait: "Fait", seuil: "Seuil",
    retards: (n: number) => `${n} en retard`, voir: (n: number) => `${n} à surveiller`, retard: (n: number) => (n === 1 ? "En retard d’un jour" : `En retard de ${n} jours`),
    depuis: (m: string) => `En retard depuis ${m}`, reste: (n: string) => `Reste ${n}`, rupture: "Rupture", occupe: (t: number) => `sur ${t} occupés`, tout: (x: string) => `Tout est ${x}.`,
  },
  en: {
    tard: "Later", suivant: "Next", chercher: "Search", rien: "Nothing by that name", attente: "pending", commander: "to reorder", commande: "Ordered", stock: "In stock",
    appele: "Called", avance: "complete", message: "Message sent to", appeler: "Call", ecrire: "Write", noter: "Add a note", fermer: "Close", fait: "Done", seuil: "Minimum",
    retards: (n: number) => `${n} overdue`, voir: (n: number) => `${n} need attention`, retard: (n: number) => (n === 1 ? "1 day overdue" : `${n} days overdue`),
    depuis: (m: string) => `Overdue since ${m}`, reste: (n: string) => `${n} left`, rupture: "Out of stock", occupe: (t: number) => `of ${t} taken`, tout: (x: string) => `All ${x}.`,
  },
  zh: {
    tard: "稍后", suivant: "下一个", chercher: "搜索", rien: "没有结果", attente: "待处理", commander: "待补货", commande: "已下单", stock: "有库存",
    appele: "已联系", avance: "完成度", message: "已通知", appeler: "拨打", ecrire: "发邮件", noter: "添加备注", fermer: "关闭", fait: "已完成", seuil: "下限",
    retards: (n: number) => `${n} 个逾期`, voir: (n: number) => `${n} 个需关注`, retard: (n: number) => `逾期 ${n} 天`,
    depuis: (m: string) => `自${m}起逾期`, reste: (n: string) => `剩余 ${n}`, rupture: "缺货", occupe: (t: number) => `/ ${t} 已占用`, tout: (x: string) => `全部${x}`,
  },
};

/** Ce que dit un statut. L'ordre compte : « à relancer » est un souci avant d'être une attente, « à livrer » attend, « livré » est fini. */
const SENS: [Sens, RegExp][] = [
  ["perdu", /annul|refus|perdu|abandon|sans suite|reject|cancel|\blost|declin|取消|拒绝|作废/i],
  ["souci", /retard|urgent|bloqu|litige|impay|relanc|(?<!p)r[ée]parer|rupture|critique|hold|overdue|\blate\b|逾期|加急|缺货|暂停/i],
  ["attend", /^[àa] |attente|brouillon|option|^non\b|to ?do|pending|draft|^new|nouveau|^待|^未/i],
  ["fini", /livr|termin|fini|^fait|sign[ée]|accept|gagn|pay[ée]|r[ée]gl[ée]|encaiss|sold[ée]|cl[oô][st]|embauch|confirm|valid|^bon|\bok\b|^oui|done|deliver|complet|paid|\bwon|hired|approved|closed|完成|已付|已签|已收|已交|^是/i],
  ["cours", /./],
];
/** L'argent : signer, payer, régler. Le fil se dessine alors en courbe. */
const ARGENT = /sign|accept|gagn|pay|r[ée]gl|encaiss|sold|paid|\bwon|付|签|收/i;
const RETARD = /retard|overdue|\blate\b|逾期/i;

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** « À relancer » → « Relancé », « 待确认 » → « 已确认 » : les mots du geste viennent de ceux du fichier. */
function participe(nom: string): string {
  const m = /^[àa] (.+)$/i.exec(nom)?.[1];
  if (!m) return /^待/.test(nom) ? nom.replace("待", "已") : "";
  const t = m.replace(/^(\p{L}+?)er(?!\p{L})/iu, "$1é").replace(/^faire\b/i, "fait");
  return t === m ? "" : majuscule(t);
}
/** « Livré » → « à livrer », « Delivered » → « to deliver », « 已完成 » → « 待完成 ». */
function resteA(nom: string, attente: string): string {
  if (/^fait/i.test(nom)) return "à faire";
  if (/^done/i.test(nom)) return "to do";
  if (/^已/.test(nom)) return nom.replace("已", "待");
  if (ARGENT.test(nom) || /embauch|hired|approv/i.test(nom)) return attente;
  if (/^\p{L}+ée?s?$/iu.test(nom)) return `à ${nom.toLowerCase().replace(/ée?s?$/, "er")}`;
  if (/^\w+ed$/i.test(nom)) return `to ${nom.toLowerCase().replace(/(pp|nn|tt)ed$/, (x) => x[0]!).replace(/ed$/, "")}`;
  return attente;
}

// ---------- Ce que la liste raconte ----------

const lisse = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const mediane = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined && x === x).sort((a, b) => a - b);
  return v[v.length >> 1] ?? 0;
};

function raconter(d: Liste, langue: Langue, auj: number) {
  const m = MOTS[langue];
  const C = d.colonnes;
  const cherche = (genre: string, re = /./, sauf?: number) => {
    const i = C.findIndex((c, j) => c.genre === genre && re.test(c.nom) && j !== sauf);
    return i < 0 ? undefined : i;
  };
  const toutes = (genre: string) => C.flatMap((c, i) => (c.genre === genre ? [i] : []));
  const val = (f: Liste["fiches"][number], i?: number) => (i === undefined ? undefined : f.champs[i]?.n);
  const txt = (f: Liste["fiches"][number], i?: number) => (i === undefined ? "" : (f.champs[i]?.t ?? ""));

  const seuil = cherche("nombre", /seuil|mini|alerte|\bmin\b|reorder|安全|最低|下限/i);
  const qte = seuil === undefined ? undefined : cherche("nombre", /./, seuil);
  const part = cherche("part");
  const dates = toutes("date");
  const contacts = toutes("contact");
  const remarque = C.findIndex((c, i) => i !== d.titre && i !== d.sousTitre && c.genre === "texte" && /observ|remarq|comment|note\b|à faire|备注/i.test(c.nom) && !c.valeurs?.some((v) => /^\d/.test(v.nom)));

  // Un séjour : une date qui commence, une date qui finit peu après, et peu de places à occuper.
  const fin = dates.find((i) => d.date !== undefined && i > d.date && d.fiches.every((f) => !(val(f, i)! < val(f, d.date)!)) && mediane(d.fiches.map((f) => val(f, i)! - val(f, d.date)!)) < 30);
  const iPlace = fin === undefined ? -1 : C.findIndex((c, i) => i !== d.titre && i !== d.statut && c.genre === "texte" && c.valeurs && c.valeurs.length > 1 && c.valeurs.length < 13);
  const place = iPlace < 0 ? undefined : iPlace;

  const S = d.statut === undefined ? undefined : C[d.statut];
  const ouiNon = S?.genre === "oui-non";
  const etats: { nom: string; sens: Sens }[] = ouiNon
    ? [{ nom: S!.nom, sens: "fini" }, { nom: majuscule(resteA(S!.nom, m.attente)), sens: "attend" }]
    : S ? (S.valeurs ?? []).map((v) => ({ nom: v.nom, sens: SENS.find(([, re]) => re.test(v.nom))![0] }))
    : qte !== undefined ? [{ nom: m.commande, sens: "fini" }, { nom: majuscule(m.commander), sens: "souci" }, { nom: m.stock, sens: "calme" }]
    : [{ nom: contacts.length ? m.appele : m.fait, sens: "fini" }, { nom: "", sens: "calme" }];
  if (!etats.some((e) => e.sens === "fini")) etats.push({ nom: m.fait, sens: "fini" });
  // S'il y a plusieurs façons d'avoir fini, la plus fréquente ; « livré » l'emporte sur « expédié » parce que SENS le dit.
  const fini = etats.findIndex((e) => e.sens === "fini");

  // Une date d'origine (« envoyé le ») raconte une attente ; une échéance (« livraison ») peut être dépassée.
  const nomDate = d.date === undefined ? "" : C[d.date]!.nom;
  const seule = dates.length < 2 && /^dates?$/i.test(nomDate) && ARGENT.test(etats[fini]!.nom);
  const origine = seule || /(é|re[çc]u)e?s?( le)?$|envoy|re[çc]u|[ée]mis|order date|received|sent|created|下单|收到/i.test(nomDate) && !/交|到期/.test(nomDate);
  const tete = nomDate.replace(/^dates?( de| d['’])?\b ?/i, "").replace(/( le| date|日期)$/i, "");

  const lignes = d.fiches.map((f, i): Ligne => {
    const s = txt(f, d.statut), sous = txt(f, d.sousTitre), q = val(f, qte), mini = val(f, seuil) || 1;
    const e = ouiNon ? (val(f, d.statut) ? 0 : 1) : S ? Math.max(0, etats.findIndex((x) => x.nom === s)) : q !== undefined ? (q < mini ? 1 : 2) : 1;
    const joindre = contacts.map((c) => txt(f, c));
    return {
      i, e, q, mini, titre: txt(f, d.titre), sous: /^\S*\d\S*$/.test(sous) ? "" : sous, code: sous, pers: txt(f, d.personne), place: txt(f, place),
      date: d.date === undefined ? undefined : val(f, d.date), fin: val(f, fin), montant: val(f, d.montant), part: part === undefined ? undefined : (val(f, part) ?? 0),
      tel: joindre.find((t) => /^[+\d][\d .()-]{6,}$/.test(t)) ?? "", mail: joindre.find((t) => t.includes("@")) ?? "", note: remarque < 0 ? "" : txt(f, remarque),
      mots: lisse(f.champs.map((c) => c?.t ?? "").join("\n")), tard: 0, ordre: 0, libre: false,
    };
  });
  const devise = d.montant === undefined ? "" : (/[€$£¥]/.exec(d.fiches.map((f) => txt(f, d.montant)).join(""))?.[0] ?? "");

  // Le présent : aujourd'hui, ou celui du fichier s'il est ancien (sa dernière commande, le moment où « fait » cède à « à faire »).
  const jours = lignes.flatMap((l) => l.date ?? []).sort((a, b) => a - b);
  let present = auj;
  if (jours.length && (auj < jours[0]! - 30 || auj > jours.at(-1)! + 30)) {
    const autre = dates.find((i) => i !== d.date && i !== fin && mediane(d.fiches.map((f) => val(f, i))) < mediane(jours));
    const premier = Math.min(...lignes.filter((l) => etats[l.e]!.sens !== "fini").map((l) => l.date ?? Infinity));
    present = autre !== undefined ? Math.max(...d.fiches.map((f) => val(f, autre) ?? 0)) : place !== undefined ? jours[jours.length >> 2]! : origine || premier === Infinity ? jours.at(-1)! : premier;
  }

  const V = d.personne === undefined ? undefined : C[d.personne]!.valeurs;
  const equipe = d.montant === undefined && V && V.length > 1 && V.length < 7 ? V.map((v) => v.nom) : [];
  const figure: Figure = qte !== undefined || part !== undefined ? "niveaux" : place !== undefined ? "sejours" : S && equipe.length ? "equipe"
    : !S || d.montant === undefined ? "bulles" : ARGENT.test(etats[fini]!.nom) ? "courbe" : "anneau";
  return {
    m, langue, etats, fini, lignes, present, devise, origine, tete, figure, equipe, qte, seuil, part, dates, remarque, C, d,
    /** Un suivi : des lignes qui avancent. Sinon, un inventaire ou un carnet. */
    suivi: !!S, sante: /^(bon|ok|good)$/i.test(etats[fini]!.nom),
    /** Le titre est quelqu'un : on peut le prévenir. */
    quelquun: /client|soci[ée]t|^nom|candidat|customer|contact|客户|姓名/i.test(C[d.titre]!.nom) && !ARGENT.test(etats[fini]!.nom),
    voies: place === undefined ? [] : C[place]!.valeurs!.map((v) => v.nom).sort((a, b) => a.localeCompare(b, langue, { numeric: true })),
  };
}

// ---------- La matière ----------

type RVB = [number, number, number];
const CYAN: RVB = [34, 211, 238], CLAIR: RVB = [150, 241, 255], NUIT: RVB = [24, 30, 33], GRIS: RVB = [74, 85, 90], SURFACE: RVB = [20, 25, 28];
/** Fait : allumé. En cours : à moitié. Ce qui attend : blanc. La teinte chaude ne dit qu'une chose : un problème. */
const TEINTE: Record<Sens, RVB> = { fini: CYAN, souci: [255, 146, 112], cours: [19, 112, 128], attend: [240, 245, 247], calme: GRIS, perdu: NUIT };
const LUEUR: Record<Sens, number> = { fini: 0.6, souci: 0.5, cours: 0.15, attend: 0.1, calme: 0.04, perdu: 0 };
const RANG: Record<Sens, number> = { fini: 0, souci: 1, cours: 2, attend: 3, calme: 4, perdu: 5 };
const melange = (a: RVB, b: RVB, t: number): RVB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const encre = (c: RVB, o = 1) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0}/${o})`;
const lireCouleur = (t: string): RVB => [1, 3, 5].map((i) => parseInt(t.slice(i, i + 2), 16) || 0) as RVB;
const borne = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const TOUR = 2 * Math.PI;

/** Le contour d'un trait : un segment aux coins ronds, droit (k = 0) ou courbé (k = 1/rayon), centré en x, y et dirigé par a. */
function contour(c: CanvasRenderingContext2D, x: number, y: number, a: number, l: number, k: number, w: number, r: number) {
  const h = w / 2, e = l / 2;
  r = Math.max(0, Math.min(r, h, e));
  c.beginPath();
  if (k < 1e-3 || k * h > 0.9 || k * e > 3) {
    const co = Math.cos(a), si = Math.sin(a), coin = (s: number, n: number, s2: number, n2: number) => c.arcTo(x + co * s - si * n, y + si * s + co * n, x + co * s2 - si * n2, y + si * s2 + co * n2, r);
    c.moveTo(x + si * h, y - co * h);
    coin(e, -h, e, h); coin(e, h, -e, h); coin(-e, h, -e, -h); coin(-e, -h, e, -h);
  } else {
    const R = 1 / k, cx = x - Math.sin(a) * R, cy = y + Math.cos(a) * R, f = a - Math.PI / 2, d = e / R, o = R + h, n = R - h, to = r / o, tn = r / n;
    const vers = (t: number, q: number, t2: number, q2: number) => c.quadraticCurveTo(cx + Math.cos(f + t) * q, cy + Math.sin(f + t) * q, cx + Math.cos(f + t2) * q2, cy + Math.sin(f + t2) * q2);
    c.arc(cx, cy, o, f - d + to, f + d - to);
    vers(d, o, d, o - r); c.lineTo(cx + Math.cos(f + d) * (n + r), cy + Math.sin(f + d) * (n + r)); vers(d, n, d - tn, n);
    c.arc(cx, cy, n, f + d - tn, f - d + tn, true);
    vers(-d, n, -d, n + r); c.lineTo(cx + Math.cos(f - d) * (o - r), cy + Math.sin(f - d) * (o - r)); vers(-d, o, -d + to, o);
  }
  c.closePath();
}

/** Un ressort : une valeur, sa vitesse, son but. */
class Ressort {
  but: number;
  u = 0;
  constructor(public v: number, readonly k = 300, readonly c = 28) { this.but = v; }
  pas(dt: number) {
    this.u += ((this.but - this.v) * this.k - this.u * this.c) * dt;
    this.v += this.u * dt;
    if (Math.abs(this.u) > 0.02 || Math.abs(this.but - this.v) > 0.002) return true;
    this.v = this.but; this.u = 0;
    return false;
  }
  poser(v: number) { this.v = this.but = v; this.u = 0; }
}

const el = <K extends keyof HTMLElementTagNameMap>(balise: K, classe = "", texte = "") => {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte) e.textContent = texte;
  return e;
};
/** Une icône au trait, sur une grille de 24. */
function icone(...chemins: string[]) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  for (const d of chemins) { const p = document.createElementNS(s.namespaceURI!, "path"); p.setAttribute("d", d); s.append(p); }
  return s;
}
const COCHE = "m6.5 12.7 3.8 3.7 7.4-8.2", ROND = "M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19";
const TELEPHONE = "M8.3 4.5 10 8.3 8.3 10.3c1 2.1 3.3 4.4 5.4 5.4l2-1.7 3.8 1.7c.200 2.3-1.3 3.9-3.3 3.8C10.2 19.1 4.9 13.8 4.5 7.8 4.4 5.8 6 4.3 8.3 4.5Z";
const LETTRE = "M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6", LOUPE = "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13M15.5 15.5 20 20", CROIX = "m6.5 6.5 11 11m0-11-11 11";

// Un trait, dans les tableaux du moteur : place, direction, longueur, courbure, épaisseur, coins, couleur, présence, lueur.
const X = 0, Y = 1, A = 2, L = 3, K = 4, W = 5, R = 6, RO = 7, VE = 8, BL = 9, O = 10, H = 11, P = 12;
interface Zone { x: number; y: number; w: number; h: number }

export function monter(element: HTMLElement, donnees: Liste, options: Options = {}): MiniAppli {
  const langue = options.langue ?? (/^(fr|en|zh)/.exec(donnees.langue ?? "")?.[0] as Langue | undefined) ?? "fr";
  const calme = options.calme ?? matchMedia("(prefers-reduced-motion: reduce)").matches;
  const jour = new Date();
  const M = raconter(donnees, langue, options.aujourdhui ?? Date.UTC(jour.getFullYear(), jour.getMonth(), jour.getDate()) / 864e5 + 25569);
  const { m, lignes, etats, figure } = M;
  const N = lignes.length;

  const boite = el("div", "mini"), touche = el("div", "touche"), cadran = el("div", "cadran"), nombre = el("div", "nombre"), dit = el("div", "dit"), alerte = el("div", "alerte");
  const pile = el("div", "pile"), toile = el("canvas"), loupe = el("button", "loupe"), champ = el("input", "champ");
  boite.dataset.figure = figure; boite.lang = langue;
  boite.setAttribute("role", "group"); boite.setAttribute("aria-label", donnees.nom);
  toile.setAttribute("aria-hidden", "true"); nombre.setAttribute("role", "status");
  loupe.type = "button"; loupe.append(icone(LOUPE)); loupe.setAttribute("aria-label", m.chercher);
  Object.assign(champ, { type: "search", placeholder: m.chercher, autocomplete: "off", enterKeyHint: "search" });
  champ.setAttribute("aria-label", m.chercher); champ.setAttribute("autocorrect", "off"); champ.tabIndex = -1;
  cadran.append(nombre, dit, alerte);
  boite.append(touche, cadran, pile, toile, champ, loupe);
  element.replaceChildren(boite);
  const haptique = tic(boite);
  const c = toile.getContext("2d")!;
  // La lueur : les traits redessinés sur deux toiles minuscules, puis agrandis. Presque gratuit, et doux comme une vraie lumière.
  const [lueur, halo] = [el("canvas").getContext("2d")!, el("canvas").getContext("2d")!];

  const V = new Float64Array(N * P), U = new Float64Array(N * P), B = new Float64Array(N * P);
  const attente = new Float64Array(N), raideur = new Float64Array(N).fill(190), gele = new Uint8Array(N);
  let largeur = 0, hauteur = 0, u = 1, colonne = 1, dpr = 2, image = 0, avant = 0, fermee = false;
  let bord = { g: 44, h: 44, d: 44, b: 44 };
  let zone: Zone = { x: 0, y: 0, w: 1, h: 1 };
  let file: number[] = [], suite: number[] = [], filtre: { nom: string; ok: (l: Ligne) => boolean } | null = null, quete = "", somme = false, compteur = 0;
  /** La ligne de lumière, pendant la naissance : aucun trait ne monte plus haut qu'elle. */
  let plafond = -1e4;
  /** Où est le doigt le long de la figure (en rangs, avec ses décimales), et son élan. */
  let doigt: number | null = null, elan = 0, repos = 0;
  let vagues: { t: number; de: number }[] = [];
  const eclats: { x: number; y: number; t: number }[] = [];
  const timers = new Set<number>();
  const plusTard = (ms: number, f: () => void) => { const t = window.setTimeout(() => { timers.delete(t); if (!fermee) f(); }, ms); timers.add(t); return t; };

  // ----- Les nombres et les dates, dans la langue du visiteur -----
  const nf = (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat(langue, o).format(n);
  const pct = (n: number) => nf(n, { style: "percent" });
  const argent = (n: number) => (!M.devise ? nf(Math.round(n)) : M.devise === "€" ? `${nf(Math.round(n))}\u202f€` : M.devise + nf(Math.round(n)));
  const df = (n: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(langue, { timeZone: "UTC", ...o }).format(new Date((n - 25569) * 864e5));
  const relatif = (n: number, j: number) => (Math.abs(j) < 3 || (j < 0 && j > -45) ? new Intl.RelativeTimeFormat(langue, { numeric: "auto" }).format(j, "day") : j > 0 && j < 7 ? df(n, { weekday: "long" }) : df(n, { day: "numeric", month: "long" }));

  const sens = (l: Ligne) => etats[l.e]!.sens;
  const suitSonCours = (l: Ligne) => /cours|attend|souci/.test(sens(l));
  const enRetard = (l: Ligne) => !M.sante && suitSonCours(l) && (RETARD.test(etats[l.e]!.nom) || (!M.origine && l.date !== undefined && l.date < M.present));
  /** Ce qu'on montre d'une ligne : une attente dont l'échéance est passée est un problème. */
  const aspect = (l: Ligne): Sens => (enRetard(l) ? "souci" : sens(l));
  const pendante = (l: Ligne) => (M.suivi ? (M.sante ? sens(l) === "souci" : suitSonCours(l)) : sens(l) === (M.qte === undefined ? "calme" : "souci"));

  function quand(l: Ligne): { texte: string; vif: boolean; court: string } {
    if (l.date === undefined) return { texte: "", vif: false, court: "" };
    const j = Math.floor(l.date) - M.present;
    if (enRetard(l) && j < 0) { const texte = j < -45 ? m.depuis(df(l.date, { month: "long" })) : m.retard(-j); return { texte, vif: true, court: texte }; }
    const court = relatif(l.date, j), le = langue === "fr" && /^\d/.test(court) ? "le " : "";
    return { texte: majuscule(M.tete ? `${M.tete} ${le}${court}` : court), vif: false, court };
  }

  // ----- L'ordre des choses -----
  const urgence = (l: Ligne): number[] => (M.qte !== undefined ? [l.tard, l.q! / l.mini] : !M.suivi ? [l.tard, -(l.montant ?? 0)] : [l.tard, sens(l) === "souci" ? 0 : 1, figure === "sejours" && l.date! < M.present ? 1 : 0, l.date ?? 1e9, -(l.montant ?? 0)]);
  const compare = (a: Ligne, b: Ligne) => { const p = urgence(a), q = urgence(b); for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i]! - q[i]!; return a.i - b.i; };
  const parNiveau = [...lignes].sort((a, b) => (M.part !== undefined ? b.part! - a.part! : a.q !== undefined ? a.q / a.mini - b.q! / b.mini : 0)).map((l) => l.i);
  const retenue = (l: Ligne) => (!filtre || filtre.ok(l)) && (!quete || lisse(quete).trim().split(/\s+/).every((q) => l.mots.includes(q)));
  const total = (ids: number[]) => ids.reduce((t, i) => t + (lignes[i]!.montant ?? 0), 0);

  function maj(pas = 0) {
    file = lignes.filter((l) => retenue(l) && (filtre || quete || pendante(l))).sort(compare).map((l) => l.i);
    placer(pas); compter(); empiler(); reveiller();
  }

  // ----- Le nombre -----
  let annonce = "", taire = 0;
  function compter() {
    const libres = lignes.filter((l) => l.libre), finis = libres.filter((l) => sens(l) === "fini");
    const vise = doigt === null ? undefined : lignes[suite[modulo(Math.round(doigt), suite.length)]!];
    let n: string, texte: string, sous = "", vif = false;
    if (vise) {
      n = M.part !== undefined ? pct(vise.part!) : vise.q !== undefined ? nf(vise.q) : vise.montant !== undefined ? argent(vise.montant) : etats[vise.e]!.nom;
      texte = vise.titre;
      const q = quand(vise);
      sous = vise.q !== undefined ? `${m.seuil} ${nf(vise.mini)}` : q.texte; vif = vise.q !== undefined ? vise.q < vise.mini && sens(vise) !== "fini" : q.vif;
    } else if (filtre || quete) {
      n = String(file.length); texte = filtre?.nom ?? (file.length ? quete : m.rien);
      if (total(file) && M.qte === undefined) sous = argent(total(file));
    } else {
      const soucis = libres.filter((l) => pendante(l) && aspect(l) === "souci"), noms = new Set(soucis.map((l) => (enRetard(l) ? "" : etats[l.e]!.nom.toLowerCase())));
      const nom = etats[M.fini]!.nom.toLowerCase();
      if (figure === "courbe") { n = argent(total(finis.map((l) => l.i))); texte = langue === "fr" ? nom.replace(/e?s?$/, "s") : nom; }
      else if (M.part !== undefined) { const poids = libres.reduce((t, l) => t + (l.montant ?? 1), 0) || 1; n = pct(libres.reduce((t, l) => t + l.part! * (l.montant ?? 1), 0) / poids); texte = m.avance; }
      else if (!M.suivi && M.qte === undefined) { n = argent(total(libres.map((l) => l.i))); texte = `${nf(libres.length)} ${donnees.nom.toLowerCase()}`; }
      else { const nes = file.filter((i) => lignes[i]!.libre); n = somme ? argent(total(nes)) : nf(nes.length); texte = !file.length ? m.tout(langue === "fr" ? nom.replace(/es?$/, "").replace(/^$/, nom) : nom) : M.qte !== undefined ? m.commander : M.sante ? [...noms][0] ?? nom : resteA(nom === m.fait.toLowerCase() ? m.fait : etats[M.fini]!.nom, m.attente); }
      if (soucis.length && M.qte === undefined && !M.sante) { vif = true; sous = noms.size > 1 ? m.voir(soucis.length) : noms.has("") ? m.retards(soucis.length) : `${nf(soucis.length)} ${[...noms][0]}`; }
    }
    if (annonce && !vise) { texte = annonce; sous = ""; }
    rouler(nombre, n, calme);
    ajuster(n);
    ecrire(dit, texte, calme); ecrire(alerte, sous, calme);
    alerte.classList.toggle("vif", vif);
  }
  function annoncer(t: string) {
    annonce = t; clearTimeout(taire); compter();
    taire = plusTard(2400, () => { annonce = ""; compter(); });
  }
  /** Le nombre prend la place qu'il a, jamais plus. */
  function ajuster(n: string) {
    const place = figure === "anneau" ? rayon * 1.5 : colonne - (colonne < 200 ? 8 : 92 * u), base = figure === "anneau" ? rayon * 0.8 : 72 * u;
    const l = [...n].reduce((t, x) => t + (/\d|[^\x00-\u024f\u2000-\u20ff]/.test(x) ? 0.6 : 0.3), 0) + (/\p{L}{3}/u.test(n) ? n.length * 0.24 : 0);
    nombre.style.fontSize = `${Math.min(base, place / l).toFixed(1)}px`;
  }

  // ----- La figure -----
  let rayon = 100, centre = { x: 0, y: 0 };
  let gens: { nom: string; x: number; y: number; r: number }[] = [];
  let bulles: { x: number; y: number; u: number; v: number; r: number }[] = [];
  let tenue: number | null = null, main = { x: 0, y: 0 };

  /** Une seule colonne, dans l'axe : la figure, puis la pile. Quand la hauteur manque, le nombre passe à côté de la figure. */
  function mesurer() {
    const l = element.clientWidth, h = element.clientHeight;
    if (!l || !h || (l === largeur && h === hauteur)) return;
    const premier = !largeur;
    largeur = l; hauteur = h;
    const marge = l < 700 ? borne(l * 0.06, 14, 24) : 0, dedans = l - 2 * marge;
    u = borne(Math.min(dedans / 354, h / 400), 0.62, 1.5);
    const hc = Math.max(62, Math.round(90 * u)), debord = Math.max(11, Math.round(19 * u)), lc = Math.min(dedans, Math.max(402, 354 * u)), hz = h - hc - debord - Math.max(12, Math.round(22 * u));
    const t = borne(u, 0.86, 1.36);
    boite.style.setProperty("--u", u.toFixed(3)); boite.style.setProperty("--t", t.toFixed(3));
    boite.style.setProperty("--cote", `${(l - lc) / 2}px`);
    Object.assign(pile.style, { top: `${h - hc - debord}px`, height: `${hc}px` });
    const couche = figure !== "anneau" && hz < 190 && dedans > 320;
    const tete = figure === "anneau" ? hz : couche ? hz : Math.round(80 * u + 45 * t), lt = couche ? dedans * 0.36 : dedans;
    const hf = figure === "anneau" || couche ? hz : hz - tete, lf = couche ? dedans - lt - 14 : borne(hf * 3.1, lc, dedans);
    Object.assign(cadran.style, { left: `${marge}px`, top: "0", width: `${lt}px`, height: `${tete}px` });
    zone = { x: couche ? marge + lt + 14 : (l - lf) / 2, y: hz - hf, w: lf, h: hf };
    colonne = lt; boite.classList.toggle("couche", couche);
    if (figure === "bulles") semer();
    taille(); maj();
    if (premier && !options.depart) { lignes.forEach((q) => naitre(q.i)); compter(); }
  }
  function taille() {
    dpr = Math.min(3, devicePixelRatio || 1);
    const l = largeur + bord.g + bord.d, h = hauteur + bord.h + bord.b;
    toile.width = Math.round(l * dpr); toile.height = Math.round(h * dpr);
    Object.assign(toile.style, { left: `${-bord.g}px`, top: `${-bord.h}px`, width: `${l}px`, height: `${h}px` });
    lueur.canvas.width = Math.ceil(l / 4); lueur.canvas.height = Math.ceil(h / 4);
    halo.canvas.width = Math.ceil(l / 14); halo.canvas.height = Math.ceil(h / 14);
  }

  function mettre(i: number, x: number, y: number, a: number, l: number, k: number, w: number, r: number, t: RVB, o: number, h: number, retard = 0) {
    const p = i * P;
    // Sous la ligne, un trait dont la place est plus haut pend à la lumière ; elle le pose en passant.
    const pend = borne((plafond + 36 * u - y) / (44 * u), 0, 1);
    if (pend && figure !== "niveaux") { const f = 1 - pend, q = Math.min(l, 24 * u); y = y * f + (plafond + (20 + ((i * 7) % 5) * 5) * u) * pend; a = (a > Math.PI ? a - TOUR : a) * f; k *= f * f; l = l * f + q * pend; w = Math.min(w, w * f + 7 * u * pend); r = Math.min(r, w / 2); }
    a += TOUR * Math.round((V[p + A]! - a) / TOUR);
    B.set([x, y, a, l, k, w, r, t[0], t[1], t[2], o, h], p);
    if (retard) attente[i] = retard;
  }
  /** Ce que le doigt soulève : le trait touché, et ses voisins un peu moins. */
  const sous = (j: number) => {
    if (doigt === null) return 0;
    let d = Math.abs(j - doigt); if (figure === "anneau") d = Math.min(d, suite.length - d);
    return Math.exp(-d * d * 0.9);
  };
  const presence = (l: Ligne) => (retenue(l) ? 1 : 0.14);

  function placer(pas = 0) {
    const { x, y, w, h } = zone;
    const parAspect = (a: Ligne, b: Ligne) => RANG[aspect(a)] - RANG[aspect(b)] || (sens(a) === "fini" ? a.ordre - b.ordre || (a.date ?? 0) - (b.date ?? 0) || a.i - b.i : compare(a, b));
    if (figure === "anneau") {
      const ordre = [...lignes].sort(parAspect);
      const tour = Math.min(w, h, 300 * u), w0 = borne(tour * 0.056, 7, 25);
      rayon = tour / 2 - w0 / 2 - 1; centre = { x: x + w / 2, y: y + h / 2 };
      const groupes = new Set(ordre.map(aspect)).size, pas1 = (TOUR * rayon) / N;
      const trou = Math.min(3 * u, pas1 / 4), entre = groupes > 1 ? trou + 3 * u : trou, arc = (TOUR * rayon - groupes * entre - (N - groupes) * trou) / N;
      const allumes = lignes.filter((l) => sens(l) === "fini").length;
      let t = entre / 2;
      suite = ordre.map((l, j) => {
        const s = aspect(l), prec = j ? aspect(ordre[j - 1]!) : s;
        if (j) t += prec === s ? trou : entre;
        const a = (t + arc / 2) / rayon, g = sous(j), r = rayon + g * 5 * u;
        mettre(l.i, centre.x + r * Math.sin(a), centre.y - r * Math.cos(a), a, arc + (trou < 0.5 ? 0.6 : 0), 1 / r, w0 + g * 10 * u, 4.5 * u, s === "fini" ? melange(CYAN, CLAIR, (j / Math.max(1, allumes - 1)) * 0.6) : TEINTE[s], presence(l), LUEUR[s] + g * 0.3, pas * j);
        t += arc;
        return l.i;
      });
    } else if (figure === "courbe") {
      const vivants = lignes.filter((l) => sens(l) !== "perdu").sort((a, b) => +(sens(b) === "fini") - +(sens(a) === "fini") || (sens(a) === "fini" ? a.ordre - b.ordre || (a.date ?? 0) - (b.date ?? 0) : compare(a, b)));
      const somme1 = total(vivants.map((l) => l.i)) || 1, px = w / (vivants.length - 0.4), gros = borne(px * 0.34, 3, 8 * u);
      let cumul = 0;
      suite = vivants.map((l, j) => {
        cumul += l.montant ?? 0;
        const s = aspect(l), g = sous(j), d = s === "fini" ? 0.1 + g * 11 * u : gros + g * 7 * u;
        mettre(l.i, x + px * (j + 0.3), y + h - 4 - (h - 12 * u) * (cumul / somme1), 0, d, 0, d, d / 2, s === "fini" ? [255, 255, 255] : TEINTE[s], presence(l), LUEUR[s], pas * j);
        return l.i;
      });
      for (const l of lignes) if (sens(l) === "perdu") mettre(l.i, x, y + h, 0, 0.1, 0, 0.1, 0, NUIT, 0, 0);
    } else if (figure === "niveaux") {
      const vus = parNiveau.slice(0, 60), px = w / vus.length, w0 = Math.min(px * 0.6, 24 * u);
      suite = vus.map((i, j) => {
        const l = lignes[i]!, g = sous(j), s = M.part !== undefined ? (l.part! >= 1 ? "fini" : aspect(l)) : sens(l);
        const lon = Math.max(w0, Math.min(h * niveau(l), y + h - plafond - 16 * u)), t: RVB = s === "calme" ? melange(GRIS, [205, 215, 219], (j / vus.length) ** 1.3) : TEINTE[s];
        mettre(i, x + px * (j + 0.5), y + h - lon / 2, Math.PI / 2, lon, 0, w0 + g * Math.min(8 * u, px * 0.5), 99, t, presence(l), LUEUR[s], pas * j);
        return i;
      });
      for (const i of parNiveau.slice(60)) mettre(i, x + w, y + h, 0, 0.1, 0, 0.1, 0, NUIT, 0, 0);
    } else if (figure === "equipe") {
      const n = M.equipe.length, px = w / n, r = Math.min(px / 2 - 11 * u, (h - 36 * u) / 2 - 7 * u, 74 * u), w0 = borne(r * 0.2, 5, 18);
      suite = [];
      gens = M.equipe.map((nom, g) => {
        const cx = x + px * (g + 0.5), cy = y + (h - 26 * u) / 2 + 3 * u, siens = lignes.filter((l) => l.pers === nom).sort(parAspect), q = siens.length;
        const trou = q > 1 ? Math.min(4 * u, (TOUR * r) / q / 4) : 0, arc = (TOUR * r - q * trou) / Math.max(1, q);
        siens.forEach((l, j) => {
          suite.push(l.i);
          if (l.i === tenue) return;
          const a = (trou / 2 + j * (arc + trou) + arc / 2) / r, s = aspect(l);
          mettre(l.i, cx + r * Math.sin(a), cy - r * Math.cos(a), a, arc, 1 / r, w0, w0 * 0.34, s === "fini" ? melange(CYAN, CLAIR, (j / q) * 0.5) : TEINTE[s], presence(l), LUEUR[s], pas * (g * 3 + j));
        });
        return { nom, x: cx, y: cy, r };
      });
    } else if (figure === "sejours") {
      const [t0, t1] = etendue(), px = w / (t1 - t0), py = h / M.voies.length, w0 = Math.min(py * 0.56, 17 * u);
      suite = [...lignes].sort((a, b) => a.date! - b.date!).map((l, j) => {
        const s = aspect(l), lon = Math.max(w0, (l.fin! - l.date!) * px - 2.5);
        mettre(l.i, x + ((l.date! + l.fin!) / 2 - t0) * px, y + py * (M.voies.indexOf(l.place) + 0.5), 0, lon, 0, w0, w0 / 2, TEINTE[s], presence(l), LUEUR[s], pas * j);
        return l.i;
      });
    } else {
      suite = lignes.map((l) => l.i);
      lignes.forEach((l, i) => {
        const s = aspect(l), b = bulles[i]!, r = b.r * (quete || filtre ? (retenue(l) ? 1.12 : 0.55) : 1);
        mettre(i, b.x, b.y, 0, r * 2, 0, r * 2, r, s === "calme" ? melange([30, 37, 41], [96, 109, 115], borne((b.r / (zone.h * 0.2)) ** 2, 0, 1)) : TEINTE[s], presence(l), LUEUR[s] * 0.7, pas * i * 0.5);
      });
    }
  }
  const etendue = () => [Math.min(...lignes.map((l) => l.date!)), Math.max(...lignes.map((l) => l.fin!))] as const;
  /** La hauteur d'un niveau : le seuil est à la même place pour tous, au tiers. */
  const SEUIL = 0.38;
  const niveau = (l: Ligne) => { if (l.part !== undefined) return l.part; const r = sens(l) === "fini" ? 2.1 : l.q! / l.mini; return r <= 1 ? SEUIL * r : SEUIL + (1 - SEUIL) * (1 - Math.exp(-(r - 1) * 0.8)); };
  function semer() {
    const max = Math.max(...lignes.map((l) => l.montant ?? 0)) || 1, f = lignes.map((l) => (l.montant === undefined ? 1 : 0.16 + 0.84 * (l.montant / max)));
    const e = Math.sqrt((Math.min(zone.w, zone.h * 2.6) * zone.h * 0.66) / Math.PI / f.reduce((a, b) => a + b, 0));
    bulles = f.map((x, i) => { const a = i * 2.39996, r = Math.sqrt((i + 0.5) / N) * 0.46; return { r: Math.min(e * Math.sqrt(x), zone.h * 0.27), x: zone.x + zone.w * (0.5 + Math.cos(a) * r), y: zone.y + zone.h * (0.5 + Math.sin(a) * r), u: 0, v: 0 }; });
    for (let t = 0; t < 160; t++) graviter(1 / 60);
  }

  // ----- La naissance -----
  function naitre(i: number) {
    const p = i * P, d = options.depart?.(i), l = lignes[i]!;
    l.libre = true; gele[i] = 0;
    V.set(B.subarray(p, p + P), p); U.fill(0, p, p + P);
    if (d) { const t = lireCouleur(d.couleur); V.set([d.x + d.l / 2, d.y + d.h / 2, 0, d.l, 0, d.h, 2, ...t, 1, 0.3], p); V[p + A] = 0; B[p + A] = B[p + A]! - TOUR * Math.round(B[p + A]! / TOUR); raideur[i] = 88; }
    else { V[p + O] = 0; V[p + H] = 0; if (figure === "niveaux") { V[p + L] = 2; V[p + Y] = zone.y + zone.h; } else if (figure === "anneau" || figure === "equipe") V[p + W] = 1; else V[p + L] = V[p + W] = 0.1; attente[i] = suite.indexOf(i) * Math.min(0.03, 0.6 / N); }
    if (calme) { V.set(B.subarray(p, p + P), p); attente[i] = 0; }
  }
  function liberer(i?: number) {
    if (fermee) return;
    if (i === undefined) { plafond = -1e4; lignes.forEach((l) => { if (!l.libre) naitre(l.i); }); return maj(); }
    const l = lignes[i], d = options.depart?.(i);
    if (!l || l.libre) return;
    if (d) plafond = plafond < -9e3 ? d.y : Math.min(plafond, d.y);
    placer(); naitre(i); compter(); reveiller();
  }

  // ----- Peindre -----
  function trait(k: CanvasRenderingContext2D, i: number, force: number) {
    const p = i * P, o = V[p + O]! * force;
    if (gele[i] || o < 0.012 || V[p + W]! < 0.4) return;
    contour(k, V[p + X]!, V[p + Y]!, V[p + A]!, Math.max(0.3, V[p + L]!), V[p + K]!, V[p + W]!, V[p + R]!);
    k.fillStyle = encre([V[p + RO]!, V[p + VE]!, V[p + BL]!], o);
    k.fill();
  }
  function peindre(t: number) {
    const { x, y, w, h } = zone, l = largeur + bord.g + bord.d, q = hauteur + bord.h + bord.b;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, toile.width, toile.height);
    c.setTransform(dpr, 0, 0, dpr, bord.g * dpr, bord.h * dpr);
    if (figure === "niveaux") { const w0 = Math.min((w / suite.length) * 0.6, 24 * u); for (const i of suite) if (!gele[i]) { contour(c, V[i * P + X]!, y + h / 2, Math.PI / 2, h, 0, w0, 99); c.fillStyle = "#0c1012"; c.fill(); } }
    if (figure === "sejours") temps();
    if (figure === "courbe") fil();
    lueur.setTransform(0.25, 0, 0, 0.25, bord.g / 4, bord.h / 4); lueur.clearRect(-bord.g, -bord.h, l, q);
    for (let i = 0; i < N; i++) if (V[i * P + H]! > 0.02) trait(lueur, i, V[i * P + H]!);
    halo.imageSmoothingQuality = c.imageSmoothingQuality = "high";
    halo.clearRect(0, 0, halo.canvas.width, halo.canvas.height); halo.drawImage(lueur.canvas, 0, 0, halo.canvas.width, halo.canvas.height);
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.55; c.drawImage(halo.canvas, -bord.g, -bord.h, l, q);
    c.globalAlpha = 0.3; c.drawImage(lueur.canvas, -bord.g, -bord.h, l, q);
    c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    for (let i = 0; i < N; i++) trait(c, i, 1);
    if (figure === "niveaux" && M.part === undefined) {
      c.strokeStyle = "rgb(255 255 255/.5)"; c.lineWidth = 1; c.setLineDash([1.5, 4]); c.beginPath(); c.moveTo(x, y + h * (1 - SEUIL)); c.lineTo(x + w, y + h * (1 - SEUIL)); c.stroke(); c.setLineDash([]);
    }
    c.textAlign = "center"; c.textBaseline = "middle";
    if (figure === "equipe") for (const g of gens) {
      const o = !filtre || filtre.nom === g.nom ? 1 : 0.3;
      c.fillStyle = encre([245, 247, 248], o); c.font = `600 ${g.r * 0.6}px ${police}`; c.fillText(g.nom.charAt(0).toUpperCase(), g.x, g.y + g.r * 0.02);
      c.fillStyle = encre([127, 139, 144], o); c.font = `500 ${Math.max(12, 14.5 * u)}px ${police}`; c.fillText(g.nom, g.x, g.y + g.r + 21 * u);
    }
    if (figure === "bulles") for (let i = 0; i < N; i++) {
      const p = i * P, r = V[p + W]! / 2; if (r < 9 || gele[i]) continue;
      const s = aspect(lignes[i]!); c.fillStyle = encre(s === "fini" || s === "attend" || s === "souci" ? [0, 20, 25] : [232, 238, 240], V[p + O]! * (r < 14 ? 0.7 : 1));
      const mots1 = lignes[i]!.titre.split(/[\s&]+/).filter(Boolean), sigle = /[\u3400-\u9fff]/.test(mots1[0] ?? "") ? mots1[0]!.slice(0, 2) : (mots1[0]?.charAt(0) ?? "") + (mots1[1]?.charAt(0) ?? "");
      c.font = `600 ${Math.min(r * 0.72, 22 * u)}px ${police}`; c.fillText(sigle.toUpperCase(), V[p + X]!, V[p + Y]! + r * 0.03);
    }
    for (const e of eclats) { const z = (t - e.t) / 620; if (z < 1) { c.strokeStyle = encre(CLAIR, (1 - z) ** 2 * 0.65); c.lineWidth = 2.4 * (1 - z); c.beginPath(); c.arc(e.x, e.y, (8 + 40 * (1 - (1 - z) ** 3)) * u, 0, TOUR); c.stroke(); } }
  }
  const police = getComputedStyle(boite).fontFamily;
  /** La courbe : l'acquis en lumière, puis en pointillé ce qui peut encore tomber. */
  function fil() {
    const { x, y, h } = zone, pts = suite.filter((i) => !gele[i]).map((i) => [V[i * P + X]!, V[i * P + Y]!] as const), m1 = suite.filter((i) => !gele[i] && sens(lignes[i]!) === "fini").length;
    const tracer = (q: (readonly [number, number])[]) => { c.beginPath(); c.moveTo(...q[0]!); for (let i = 1; i < q.length; i++) { const a = q[i - 1]!, b = q[i]!, d = (b[0] - a[0]) / 2; c.bezierCurveTo(a[0] + d, a[1], b[0] - d, b[1], b[0], b[1]); } };
    const acquis = [[x - 20 * u, y + h - 4] as const, ...pts.slice(0, m1)], reste = pts.slice(Math.max(0, m1 - 1));
    if (reste.length > 1) { tracer(reste); c.strokeStyle = "rgb(150 164 170/.55)"; c.lineWidth = 1.6; c.lineCap = "round"; c.setLineDash([0.1, 5.5]); c.stroke(); c.setLineDash([]); }
    if (acquis.length < 2) return;
    const bout = acquis.at(-1)!;
    tracer(acquis); c.lineTo(bout[0], y + h + 8); c.lineTo(acquis[0]![0], y + h + 8); c.closePath();
    const g = c.createLinearGradient(0, Math.min(...acquis.map((q) => q[1])), 0, y + h + 8); g.addColorStop(0, encre(CYAN, 0.34)); g.addColorStop(1, encre(CYAN, 0)); c.fillStyle = g; c.fill();
    tracer(acquis); const f = c.createLinearGradient(x - 20 * u, 0, bout[0], 0); f.addColorStop(0, encre(CYAN, 0)); f.addColorStop(0.25, encre(CYAN)); f.addColorStop(1, encre(CLAIR));
    c.strokeStyle = f; c.lineWidth = 3.2 * u; c.lineCap = c.lineJoin = "round"; c.stroke();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(...bout, 5 * u, 0, TOUR); c.fill();
  }
  let instant: number | null = null;
  function temps() {
    const { x, y, w, h } = zone, [t0, t1] = etendue(), px = w / (t1 - t0), t = x + ((instant ?? M.present) - t0) * px;
    c.fillStyle = "#0c1012"; const py = h / M.voies.length, w0 = Math.min(py * 0.56, 17 * u);
    M.voies.forEach((_, j) => { contour(c, x + w / 2, y + py * (j + 0.5), 0, w, 0, w0, 99); c.fill(); });
    c.fillStyle = instant === null ? "rgb(255 255 255/.35)" : "#fff"; c.fillRect(t - 0.75, y - 6 * u, 1.5, h + 12 * u);
  }

  // ----- La boucle : elle dort dès que rien ne bouge -----
  const cartes: Carte[] = [];
  function reveiller() { if (!image && !fermee && largeur) { avant = performance.now(); image = requestAnimationFrame(boucle); } }
  function boucle(t: number) {
    image = 0;
    const dt = borne((t - avant) / 1000, 0.001, 0.034); avant = t;
    let bouge = glisser(dt);
    if (plafond > -9e3 && lignes.every((l) => l.libre)) { plafond -= 1100 * dt; if (plafond < -200) plafond = -1e4; placer(); bouge = true; }
    if (figure === "bulles") bouge = graviter(dt) || bouge;
    for (let s = 0; s < 2; s++) bouge = avancer(dt / 2) || bouge;
    for (const k of [...cartes]) bouge = k.pas(dt) || bouge;
    peindre(t);
    while (eclats[0] && t - eclats[0].t > 620) eclats.shift();
    vagues = vagues.filter((v) => t - v.t < 1400);
    if (bouge || eclats.length || vagues.length || attente.some((a, i) => a > 0 && !gele[i])) reprendre();
    else if (bord.h > 44 && lignes.every((l) => l.libre)) { bord = { g: 44, h: 44, d: 44, b: 44 }; taille(); peindre(t); }
  }
  const reprendre = () => { if (!image && !fermee) image = requestAnimationFrame(boucle); };
  function avancer(dt: number) {
    let bouge = false;
    for (let i = 0; i < N; i++) {
      if (gele[i]) continue;
      if (attente[i]! > 0) { attente[i]! -= dt; bouge = true; continue; }
      const k0 = raideur[i]!, p = i * P; let vif = false;
      for (let j = 0; j < P; j++) {
        const q = p + j, e = B[q]! - V[q]!;
        if (!e && !U[q]) continue;
        // La taille se décide vite, la couleur prend son temps : on voit la case devenir lumière.
        const k = j === L || j === W ? k0 * (k0 < 100 ? 3.4 : 1.5) : j >= RO ? k0 * 0.8 : k0, f = 2 * Math.sqrt(k) * (j === X || j === Y ? 0.8 : j < RO ? 0.92 : 1);
        U[q]! += (e * k - U[q]! * f) * dt; V[q]! += U[q]! * dt;
        if (Math.abs(e) < 0.004 && Math.abs(U[q]!) < 0.03) { V[q] = B[q]!; U[q] = 0; } else vif = true;
      }
      if (vif) bouge = true; else if (raideur[i]! < 190) raideur[i] = 190;
    }
    return bouge;
  }
  /** Les bulles tombent vers le centre et se poussent : on corrige les places, la vitesse en découle. */
  function graviter(dt: number) {
    const { x, y, w, h } = zone, avant1 = bulles.map((b) => [b.x, b.y] as const); let agite = 0;
    for (const b of bulles) { b.u += (x + w / 2 - b.x) * 3 * dt; b.v += (y + h / 2 - b.y) * 11 * dt; b.x += b.u * dt; b.y += b.v * dt; }
    for (let tour = 0; tour < 5; tour++) {
      if (tenue !== null) Object.assign(bulles[tenue]!, main);
      for (let i = 0; i < N; i++) {
        const a = bulles[i]!;
        for (let j = i + 1; j < N; j++) {
          const b = bulles[j]!, dx = b.x - a.x, dy = b.y - a.y, m1 = a.r + b.r + 2.2 * u;
          if (dx > m1 || dx < -m1 || dy > m1 || dy < -m1) continue;
          const d = Math.hypot(dx, dy) || 1; if (d >= m1) continue;
          const f = (m1 - d) / d, q = b.r / (a.r + b.r); a.x -= dx * f * q; a.y -= dy * f * q; b.x += dx * f * (1 - q); b.y += dy * f * (1 - q);
        }
        a.x = borne(a.x, x + a.r, x + w - a.r); a.y = borne(a.y, y + a.r, y + h - a.r);
      }
    }
    bulles.forEach((b, i) => {
      const p = i * P, [x0, y0] = avant1[i]!; b.u = ((b.x - x0) / dt) * 0.9; b.v = ((b.y - y0) / dt) * 0.9;
      agite = Math.max(agite, Math.abs(b.x - x0) + Math.abs(b.y - y0)); B[p + X] = b.x; B[p + Y] = b.y;
    });
    return agite > 0.05;
  }
  /** L'élan du doigt : la visée continue, ralentit, s'arrête sur un trait, puis s'efface. */
  function glisser(dt: number) {
    if (doigt === null || tenant) return false;
    if (Math.abs(elan) > 0.5) {
      const j = Math.round(doigt); doigt += elan * dt; elan *= Math.exp(-3.2 * dt);
      if (figure !== "anneau") { if (doigt < 0 || doigt > suite.length - 1) elan = 0; doigt = borne(doigt, 0, suite.length - 1); }
      if (Math.round(doigt) !== j) { haptique(); compter(); }
      repos = 0.9;
    } else { doigt += (Math.round(doigt) - doigt) * Math.min(1, dt * 14); repos -= dt; if (repos < 0) { doigt = null; compter(); } }
    placer();
    return true;
  }

  // ----- La pile -----
  let prise: Carte | null = null;
  function empiler() {
    const vues = file.slice(0, 3);
    for (const k of [...cartes]) if (!vues.includes(k.i) && !k.fuit) { k.effacer(); cartes.splice(cartes.indexOf(k), 1); }
    vues.forEach((i, rang) => {
      let k = cartes.find((q) => q.i === i);
      if (!k) { k = new Carte(i); cartes.push(k); k.y.poser(k.bas(rang + 1)); k.s.poser(1 - (rang + 1) * 0.06); }
      k.ecrire(); k.ranger(rang);
    });
    boite.classList.toggle("vide", !file.length);
  }
  class Carte {
    x = new Ressort(0); y = new Ressort(0); s = new Ressort(1); o = new Ressort(0, 260, 32);
    rang = 9; pret = false; fuit = false;
    dom = el("div", "carte"); lieu = el("div", "lieu"); oui = el("div", "geste oui"); non = el("div", "geste non");
    private mot = el("span"); private mot2 = el("span"); private tour: SVGElement;
    constructor(readonly i: number) {
      const rond = icone(ROND, ROND, COCHE); this.tour = rond.children[1] as SVGElement; this.tour.setAttribute("pathLength", "1");
      this.oui.append(rond, this.mot); this.non.append(this.mot2);
      this.lieu.append(this.oui, this.non, this.dom); pile.append(this.lieu);
      this.dom.setAttribute("role", "button");
      this.dom.addEventListener("pointerdown", (e) => this.prendre(e));
      this.dom.addEventListener("keydown", (e) => { if (e.target !== this.dom) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(this.i); } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); faire(this.i, e.key === "ArrowRight", 0); (cartes.find((k) => !k.rang)?.dom)?.focus({ preventScroll: true }); } });
    }
    ecrire() {
      const l = lignes[this.i]!, q = quand(l), g = gestes(l), souci = aspect(l) === "souci";
      this.mot.textContent = g.oui; this.mot2.textContent = g.non;
      const droite = M.qte !== undefined ? `${nf(l.q!)}/${nf(l.mini)}` : M.part !== undefined ? pct(l.part!) : l.montant !== undefined ? argent(l.montant) : "";
      const p = el("p"), bas = el("small"), dire = (t: string, vif: boolean) => { if (!t) return; if (p.childNodes.length) p.append(" · "); p.append(el("span", vif ? "vif" : "", t)); };
      if (M.qte !== undefined) { dire(l.q ? m.reste(nf(l.q)) : m.rupture, souci); dire(l.sous, false); }
      else if (l.sous) { if (q.vif) dire(q.texte, true); dire(l.sous, false); if (!q.vif) { if (droite && M.part === undefined) { bas.textContent = q.court; bas.className = souci ? "vif" : ""; } else dire(q.court, false); } }
      else dire(q.texte || etats[l.e]!.nom, q.vif || (souci && !q.texte));
      const cote = el("div", "cote"); if (droite) cote.append(el("b", "", droite)); if (bas.textContent) cote.append(bas);
      if (!droite && l.tel) { const a = el("a", "appel"); a.href = `tel:${l.tel.replace(/[^+\d]/g, "")}`; a.setAttribute("aria-label", `${m.appeler} ${l.titre}`); a.append(icone(TELEPHONE)); cote.append(a); }
      const texte = el("div", "texte"); texte.append(el("strong", "", l.titre), p);
      this.dom.replaceChildren(texte, cote, el("i", "voile"));
      if (p.childNodes.length > 1 && p.scrollWidth > p.clientWidth) { const q1 = p.children[p.children[0]!.className ? 0 : l.sous && !q.vif ? 0 : 1]!; p.replaceChildren(q1); }
      this.dom.setAttribute("aria-label", [l.titre, droite, p.textContent].filter(Boolean).join(", "));
    }
    bas = (r: number) => r * 10 * u;
    ranger(r: number) {
      this.rang = r; this.y.but = this.bas(r); this.s.but = 1 - r * 0.06; this.o.but = 1;
      this.lieu.style.zIndex = String(9 - r); this.lieu.classList.toggle("dessus", !r); this.dom.tabIndex = r ? -1 : 0;
      this.dom.style.setProperty("--voile", String(r * 0.4));
    }
    pas(dt: number) {
      let b = false;
      for (const r of [this.x, this.y, this.s, this.o]) { r.pas(dt / 2); b = r.pas(dt / 2) || b; }
      const x = this.x.v, seuil1 = this.loin();
      this.dom.style.transform = `translate(${x.toFixed(2)}px,${this.y.v.toFixed(2)}px) rotate(${(x * 0.014).toFixed(3)}deg) scale(${this.s.v.toFixed(4)})`;
      this.dom.style.opacity = this.o.v.toFixed(3);
      if (!this.rang || this.fuit) {
        this.tour.style.strokeDashoffset = String(1 - borne(x / seuil1, 0, 1));
        this.oui.style.opacity = String(borne((x - 6) / 46, 0, 1)); this.non.style.opacity = String(borne((-x - 6) / 46, 0, 1));
        pile.style.setProperty("--tire", String(borne(Math.abs(x) / 40, 0, 1)));
      }
      if (prise === this) { const pret = Math.abs(x) > seuil1; if (pret !== this.pret) { this.pret = pret; this.lieu.classList.toggle("pret", pret); haptique(); } }
      // Remise à plus tard : elle sort à gauche, passe derrière les autres, et revient.
      if (this.fuit && x < -largeur * 0.5) { this.fuit = false; this.x.but = 0; this.o.poser(0); empiler(); if (!cartes.includes(this)) return b; }
      return b;
    }
    loin = () => Math.min(118, this.dom.offsetWidth * 0.34);
    prendre(e: PointerEvent) {
      if (this.rang || this.fuit || e.button || (e.target as Element).closest("a")) return;
      prise = this; this.pret = false; clearTimeout(indice);
      const d = this.dom, x0 = e.clientX - this.x.v; let der: [number, number][] = [[performance.now(), e.clientX]], loin = 0;
      d.setPointerCapture(e.pointerId); boite.classList.add("tire");
      const va = (f: PointerEvent) => { loin = Math.max(loin, Math.abs(f.clientX - e.clientX), Math.abs(f.clientY - e.clientY)); if (loin > 5) this.x.poser(f.clientX - x0); der.push([performance.now(), f.clientX]); der = der.slice(-5); reveiller(); };
      const leve = (f: PointerEvent) => {
        d.removeEventListener("pointermove", va); d.removeEventListener("pointerup", leve); d.removeEventListener("pointercancel", leve);
        const [ta, xa] = der[0]!, [tb, xb] = der.at(-1)!, v = tb > ta && performance.now() - tb < 80 ? ((xb - xa) / (tb - ta)) * 1000 : 0, x = this.x.v;
        prise = null; this.lieu.classList.remove("pret"); boite.classList.remove("tire");
        if (f.type === "pointerup" && loin < 6) { this.x.but = 0; reveiller(); return ouvrir(this.i); }
        if (f.type === "pointerup" && (x > this.loin() || (x > 28 && v > 450))) faire(this.i, true, v);
        else if (f.type === "pointerup" && (x < -this.loin() || (x < -28 && v < -450))) faire(this.i, false, v);
        else { this.x.u = v; this.x.but = 0; reveiller(); }
      };
      d.addEventListener("pointermove", va); d.addEventListener("pointerup", leve); d.addEventListener("pointercancel", leve);
      reveiller();
    }
    effacer(ms = 170) { const d = this.lieu; d.style.pointerEvents = "none"; d.animate({ opacity: [getComputedStyle(d).opacity, "0"] }, { duration: calme ? 1 : ms, fill: "both" }).onfinish = () => d.remove(); }
  }

  /** Les deux gestes d'une carte, avec les mots du fichier : à droite c'est fini, à gauche c'est tout pour aujourd'hui. */
  function gestes(l: Ligne) {
    const e = etats[l.e]!, fin = etats[M.fini]!.nom, p = participe(e.nom);
    if (e.sens === "fini" || e.sens === "perdu") return { oui: m.suivant, non: m.suivant, passe: true };
    return { oui: M.sante && p ? p : fin, non: p && p !== fin && M.qte === undefined && !M.sante ? p : m.tard, passe: false };
  }
  function changer(l: Ligne, e: number) {
    l.e = e;
    if (sens(l) === "fini") { l.ordre = ++compteur; l.tard = 0; if (l.part !== undefined) l.part = 1; }
  }
  function faire(i: number, oui: boolean, v: number) {
    const l = lignes[i]!, g = gestes(l), k = cartes.find((q) => q.i === i);
    if (!k || k.fuit) return;
    clearTimeout(indice);
    if (oui && !g.passe) {
      const a = k.dom.getBoundingClientRect(), z = boite.getBoundingClientRect(), p = i * P, e = z.width / largeur || 1;
      changer(l, M.fini);
      cartes.splice(cartes.indexOf(k), 1);
      file = file.filter((q) => q !== i);
      placer();
      // La carte devient un trait : le moteur la prend où elle est, telle qu'elle est, et la porte à sa place.
      if (!calme) { V.set([(a.left - z.left + a.width / 2) / e, (a.top - z.top + a.height / 2) / e, 0, k.dom.offsetWidth, 0, k.dom.offsetHeight, 24 * u, ...SURFACE, 1, 0], p); B[p + A] = B[p + A]! - TOUR * Math.round(B[p + A]! / TOUR); U.fill(0, p, p + P); U[p + X] = borne(v, 0, 900) * 0.6; U[p + Y] = -60; raideur[i] = 118; }
      k.lieu.classList.add("part"); k.effacer(130);
      pile.style.setProperty("--tire", "0"); empiler();
      plusTard(calme ? 0 : 420, () => {
        eclats.push({ x: B[p + X]!, y: B[p + Y]!, t: performance.now() }); haptique(); maj();
        annoncer(M.quelquun ? `${m.message}\n${l.titre}` : `${l.titre}\n${g.oui.toLowerCase()}`);
        if (!file.length && !filtre && !quete) feter();
      });
    } else {
      l.tard++;
      if (!oui && g.non !== m.tard && !g.passe) { let e = etats.findIndex((s) => s.nom === g.non); if (e < 0) e = etats.push({ nom: g.non, sens: "cours" }) - 1; l.e = e; annoncer(M.quelquun || /relanc|rappel/i.test(g.non) ? `${m.message}\n${l.titre}` : `${l.titre}\n${g.non.toLowerCase()}`); }
      if (file.length < 2) { k.x.but = 0; maj(); }
      else { k.fuit = true; k.x.but = -largeur * 0.62; k.x.u = Math.min(v, -900); k.lieu.classList.remove("dessus"); file = [...file.filter((q) => q !== i), i]; const seule = [...cartes]; empiler(); if (!cartes.includes(k) && seule.includes(k)) cartes.push(k); placer(); compter(); }
    }
    reveiller();
  }
  /** Plus rien n'attend : la lumière fait le tour. */
  function feter() { suite.forEach((i, j) => plusTard(j * 26, () => { const p = i * P; V.set([255, 255, 255], p + RO); V[p + H] = 1.6; U[p + W] = 160 * u; reveiller(); })); }

  // ----- La fiche -----
  let fiche: { i: number; dom: HTMLElement; fermer: (condenser?: boolean) => void } | null = null;
  const mince = (n: number) => df(n, { day: "numeric", month: "short" });
  /** Les dates d'une ligne sur un fil : ce qui est passé en lumière, un dépassement dans la teinte chaude. */
  function frise(l: Ligne) {
    const pts = M.dates.flatMap((i) => { const n = donnees.fiches[l.i]!.champs[i]?.n; return n === undefined ? [] : [{ n, nom: M.C[i]!.nom.replace(/^dates? /i, "").replace(/ le$/i, "") }]; }).sort((p, q) => p.n - q.n);
    const t0 = pts[0]?.n, auj = M.present; if (t0 === undefined) return null;
    const t1 = Math.max(pts.at(-1)!.n, auj), de = Math.min(t0, auj); if (t1 - de < 1 || t1 - de > 900) return null;
    const ou = (n: number) => `${(((n - de) / (t1 - de)) * 100).toFixed(2)}%`, du = l.date ?? t1, tard = enRetard(l) && du < auj;
    const f = el("div", "frise"), fil = el("div", "fil"), part = (classe: string, p: number, q: number) => { const e = el("i", classe); e.style.left = ou(p); e.style.right = `calc(100% - ${ou(q)})`; fil.append(e); };
    part("passe", de, tard ? du : auj); if (tard) part("trop", du, auj);
    const libelle = (n: number, nom: string, classe: string) => { const e = el("div", classe); e.style.left = ou(n); e.append(el("small", "", nom), el("span", "", mince(n))); e.dataset["cote"] = n - de < (t1 - de) * 0.2 ? "g" : t1 - n < (t1 - de) * 0.2 ? "d" : "m"; f.append(e); };
    pts.forEach((p) => libelle(p.n, p.nom, p.n < auj ? "vu" : ""));
    if (pts.every((p) => Math.abs(p.n - auj) > (t1 - de) * 0.3)) libelle(auj, majuscule(relatif(auj, 0)), "auj");
    f.prepend(fil);
    return f;
  }
  function ouvrir(i: number) {
    if (fiche || fermee) return;
    const l = lignes[i]!, carte = cartes.find((q) => q.i === i && !q.rang && !q.fuit);
    clearTimeout(indice); haptique();
    const f = el("section", "fiche"), tete = el("div", "haut"), gros = el("div", "nombre"), quoi = el("div", "quoi"), fin = el("button", "fermer");
    f.setAttribute("role", "dialog"); f.setAttribute("aria-label", l.titre); f.tabIndex = -1;
    fin.type = "button"; fin.append(icone(CROIX)); fin.setAttribute("aria-label", m.fermer);
    const sousTitre = [l.code, l.pers && figure === "equipe" ? l.pers : ""].filter(Boolean).join(" · ");
    tete.append(el("h3", "", l.titre), el("p", "", sousTitre), gros, quoi);
    f.append(tete, fin);

    const dire = () => {
      const q = quand(l);
      rouler(gros, l.q !== undefined ? nf(l.q) : l.part !== undefined ? pct(l.part) : l.montant !== undefined ? argent(l.montant) : etats[l.e]!.nom, calme);
      ecrire(quoi, l.q !== undefined ? `${m.seuil} ${nf(l.mini)}` : q.texte, calme); quoi.classList.toggle("vif", l.q !== undefined ? l.q < l.mini && sens(l) !== "fini" : q.vif);
      for (const b of puces.children) b.setAttribute("aria-pressed", String(Number((b as HTMLElement).dataset["e"]) === l.e));
    };

    // Régler : compter un stock, pousser un avancement.
    if (l.q !== undefined) {
      const r = el("div", "compter");
      for (const pas of [-1, 1]) {
        const b = el("button", "", pas < 0 ? "−" : "+"); b.type = "button"; b.setAttribute("aria-label", `${pas < 0 ? "−" : "+"}1`);
        let t = 0; const bouger = () => { l.q = Math.max(0, l.q! + pas); if (sens(l) !== "fini" || l.q >= l.mini) l.e = l.q < l.mini ? 1 : 2; haptique(); dire(); maj(); };
        const repeter = (ms: number) => { t = plusTard(ms, () => { bouger(); repeter(Math.max(45, ms * 0.8)); }); };
        b.addEventListener("pointerdown", () => { bouger(); clearTimeout(t); repeter(360); });
        b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") bouger(); });
        for (const n of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(n, () => clearTimeout(t));
        r.append(b);
      }
      f.append(r);
    }
    if (l.part !== undefined) {
      const r = el("div", "pousser"), plein = el("i"); r.append(plein);
      const poser = () => { plein.style.width = `${Math.max(9, l.part! * 100)}%`; }; poser();
      const va = (e: PointerEvent) => { const b = r.getBoundingClientRect(), v = Math.round(borne((e.clientX - b.left) / b.width, 0, 1) * 20) / 20; if (v !== l.part) { l.part = v; haptique(); poser(); dire(); maj(); } };
      r.addEventListener("pointerdown", (e) => { r.setPointerCapture(e.pointerId); va(e); r.addEventListener("pointermove", va); });
      for (const n of ["pointerup", "pointercancel"]) r.addEventListener(n, () => r.removeEventListener("pointermove", va));
      f.append(r);
    }
    const fil = frise(l); if (fil) f.append(fil);

    const puces = el("div", "puces");
    if (M.suivi) etats.map((e, j) => ({ ...e, j })).sort((a, b) => RANG[b.sens] % 5 - RANG[a.sens] % 5).forEach((e) => {
      const b = el("button", "", e.nom); b.type = "button"; b.dataset["e"] = String(e.j); b.dataset["sens"] = e.sens;
      b.addEventListener("click", () => { if (l.e === e.j) return; const avant = sens(l); changer(l, e.j); haptique(); dire(); maj(); if (sens(l) === "fini" && avant !== "fini") plusTard(420, () => fiche?.i === i && fiche.fermer(true)); });
      puces.append(b);
    });
    if (puces.children.length) f.append(puces);

    const deja = new Set([donnees.titre, donnees.sousTitre, donnees.statut, M.qte === undefined ? donnees.montant : M.seuil, M.qte, M.part, M.remarque, ...M.dates, ...(figure === "equipe" ? [donnees.personne] : [])]);
    const faits = el("dl", "faits");
    M.C.forEach((q, j) => { const t = donnees.fiches[i]!.champs[j]?.t; if (t && !deja.has(j) && q.genre !== "contact" && t !== l.titre && faits.children.length < 4) { const e = el("div"); e.append(el("dt", "", q.nom), el("dd", "", t)); faits.append(e); } });
    if (faits.children.length) f.append(faits);

    const note = el("textarea", "note"); note.rows = 1; note.placeholder = m.noter; note.value = l.note; note.setAttribute("aria-label", m.noter);
    note.addEventListener("input", () => { l.note = note.value; note.style.height = "auto"; note.style.height = `${note.scrollHeight}px`; });
    f.append(note);
    const actions = el("div", "actions"), lien = (href: string, mot: string, d: string) => { const e = el("a"); e.href = href; e.append(icone(d), el("span", "", mot)); actions.append(e); };
    if (l.tel) lien(`tel:${l.tel.replace(/[^+\d]/g, "")}`, m.appeler, TELEPHONE);
    if (l.mail) lien(`mailto:${l.mail}`, m.ecrire, LETTRE);
    if (actions.children.length) f.append(actions);
    dire();

    boite.append(f); boite.classList.add("ouverte");
    for (const e of [touche, cadran, pile, champ, loupe]) e.inert = true;
    // Elle grandit depuis la carte (ou depuis son trait), et y retourne.
    const cadre = f.getBoundingClientRect(), e0 = cadre.width / f.offsetWidth || 1;
    const depuis = () => {
      const k = cartes.find((q) => q.i === i && !q.rang), p = i * P, r = k?.dom.getBoundingClientRect();
      const g = f.offsetLeft, [x0, y0, l0, h0, a] = r ? [(r.left - cadre.left) / e0, (r.top - cadre.top) / e0, r.width / e0, r.height / e0, 26 * u] : [V[p + X]! - V[p + W]! / 2 - g, V[p + Y]! - V[p + W]! / 2, V[p + W]!, V[p + W]!, V[p + W]! / 2];
      return `inset(${y0.toFixed(1)}px ${(f.offsetWidth - x0 - l0).toFixed(1)}px ${(f.offsetHeight - y0 - h0).toFixed(1)}px ${x0.toFixed(1)}px round ${a.toFixed(1)}px)`;
    };
    const plein = `inset(0px 0px 0px 0px round ${30 * u}px)`;
    if (!calme) {
      f.animate({ clipPath: [depuis(), plein] }, { duration: 520, easing: "cubic-bezier(.22,1.02,.3,1)" });
      [...f.children].forEach((e, j) => e.animate({ opacity: [0, 1], transform: [`translateY(${18 + j * 5}px)`, "none"] }, { duration: 460, delay: 50 + j * 28, easing: "cubic-bezier(.2,.9,.3,1)", fill: "backwards" }));
    }
    f.focus({ preventScroll: true });

    let y = 0;
    const fermer = (condenser = false) => {
      if (fiche?.dom !== f) return;
      fiche = null; f.inert = true; boite.classList.remove("ouverte");
      for (const e of [touche, cadran, pile, champ, loupe]) e.inert = false;
      maj();
      if (condenser && !calme) {
        // Toute la fiche devient un trait, comme une carte.
        const p = i * P; V.set([f.offsetLeft + f.offsetWidth / 2, f.offsetHeight / 2 + y, 0, f.offsetWidth, 0, f.offsetHeight, 30 * u, ...SURFACE, 1, 0], p); U.fill(0, p, p + P); raideur[i] = 104; attente[i] = 0;
        f.classList.add("part"); f.animate({ opacity: [1, 0] }, { duration: 140, fill: "both" }).onfinish = () => f.remove();
        plusTard(440, () => { eclats.push({ x: B[p + X]!, y: B[p + Y]!, t: performance.now() }); haptique(); annoncer(M.quelquun ? `${m.message}\n${l.titre}` : `${l.titre}\n${etats[l.e]!.nom.toLowerCase()}`); if (!file.length && !filtre && !quete) feter(); });
        reveiller();
      } else {
        for (const e of f.children) e.animate({ opacity: 0 }, { duration: 130, fill: "both" });
        const a = f.animate({ clipPath: [plein, depuis()], transform: [f.style.transform || "none", "none"] }, { duration: calme ? 1 : 360, easing: "cubic-bezier(.3,.9,.3,1)", fill: "both" }); a.onfinish = () => { f.remove(); };
      }
      (cartes.find((q) => !q.rang)?.dom)?.focus({ preventScroll: true });
    };
    fiche = { i, dom: f, fermer };
    void carte;
    fin.addEventListener("click", () => fermer());
    f.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); fermer(); } });
    tete.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      const y0 = e.clientY; let der: [number, number][] = [[performance.now(), y0]]; tete.setPointerCapture(e.pointerId);
      const poser = () => { f.style.transform = y ? `translateY(${y}px) scale(${1 - y / 2600})` : ""; };
      const va = (g: PointerEvent) => { const d = g.clientY - y0; y = d > 0 ? d : d / 5; der.push([performance.now(), g.clientY]); der = der.slice(-5); poser(); };
      const leve = () => {
        tete.removeEventListener("pointermove", va); tete.removeEventListener("pointerup", leve); tete.removeEventListener("pointercancel", leve);
        const [ta, ya] = der[0]!, [tb, yb] = der.at(-1)!, v = tb > ta ? ((yb - ya) / (tb - ta)) * 1000 : 0;
        if (y > 90 || v > 600) return fermer();
        f.animate({ transform: [f.style.transform || "none", "none"] }, { duration: 420, easing: "cubic-bezier(.2,1.3,.4,1)" }); y = 0; poser();
      };
      tete.addEventListener("pointermove", va); tete.addEventListener("pointerup", leve); tete.addEventListener("pointercancel", leve);
    });
  }

  // ----- Toucher la figure -----
  let tenant = false;
  const ici = (e: PointerEvent) => { const b = touche.getBoundingClientRect(), k = b.width / largeur || 1; return { x: (e.clientX - b.left) / k, y: (e.clientY - b.top) / k }; };
  /** Le rang visé par un point, ou rien s'il tombe à côté. */
  function rang(q: { x: number; y: number }, suivre: boolean): number | null {
    if (figure === "anneau") {
      const dx = q.x - centre.x, dy = q.y - centre.y, d = Math.hypot(dx, dy);
      if (!suivre && (d < rayon - 34 * u || d > rayon + 30 * u)) return null;
      const a = modulo(Math.atan2(dx, -dy), TOUR);
      let mieux = 0, e = 9; suite.forEach((i, j) => { const t = Math.abs(modulo(B[i * P + A]! - a + Math.PI, TOUR) - Math.PI); if (t < e) { e = t; mieux = j; } });
      const pas = TOUR / suite.length, s = modulo(a - B[suite[mieux]! * P + A]! + Math.PI, TOUR) - Math.PI;
      return mieux + borne(s / pas, -0.5, 0.5);
    }
    if (!suivre && (q.y < zone.y - 14 * u || q.y > zone.y + zone.h + 14 * u || q.x < zone.x - 20 || q.x > zone.x + zone.w + 20)) return null;
    const px = figure === "niveaux" ? zone.w / suite.length : zone.w / (suite.length - 0.4);
    return borne((q.x - zone.x) / px - (figure === "niveaux" ? 0.5 : 0.3), 0, suite.length - 1);
  }
  touche.addEventListener("pointerdown", (e) => {
    if (e.button || !suite.length) return;
    clearTimeout(indice);
    const q0 = ici(e); let bouge = false, der: [number, number][] = [];
    const fin = (va: (f: PointerEvent) => void, leve: (f: PointerEvent) => void) => {
      const tout = (f: PointerEvent) => { touche.removeEventListener("pointermove", va); touche.removeEventListener("pointerup", tout); touche.removeEventListener("pointercancel", tout); leve(f); };
      touche.addEventListener("pointermove", va); touche.addEventListener("pointerup", tout); touche.addEventListener("pointercancel", tout); touche.setPointerCapture(e.pointerId);
    };
    const filtrer = (nom: string, ok: (l: Ligne) => boolean) => { filtre = filtre?.nom === nom ? null : { nom, ok }; haptique(); maj(); };

    if (figure === "equipe" || figure === "bulles") {
      let mieux: number | null = null, d = 26 * u;
      for (const i of suite) { const p = i * P, t = Math.hypot(V[p + X]! - q0.x, V[p + Y]! - q0.y) - (figure === "bulles" ? V[p + W]! / 2 + 20 * u : 0); if (t < d) { d = t; mieux = i; } }
      const g = gens.find((q) => Math.hypot(q.x - q0.x, q.y - q0.y) < q.r * 0.62);
      if (g) return filtrer(g.nom, (l) => l.pers === g.nom);
      if (mieux === null) { if (filtre) { filtre = null; maj(); } return; }
      const i = mieux, l = lignes[i]!, p = i * P; main = q0; haptique();
      if (figure === "bulles") tenue = i;
      return fin((f) => {
        main = ici(f); if (Math.hypot(main.x - q0.x, main.y - q0.y) > 7) { bouge = true; tenue = i; }
        if (figure === "equipe" && bouge) { raideur[i] = 700; const d1 = 22 * u; B.set([main.x, main.y, V[p + A]!, d1, 0, d1, d1], p); }
        reveiller();
      }, (f) => {
        tenue = null; raideur[i] = 190;
        if (figure === "equipe" && bouge && f.type === "pointerup") {
          const g1 = gens.reduce((a, b) => (Math.hypot(b.x - main.x, b.y - main.y) < Math.hypot(a.x - main.x, a.y - main.y) ? b : a));
          if (g1.nom !== l.pers) { l.pers = g1.nom; l.mots += `\n${lisse(g1.nom)}`; haptique(); eclats.push({ x: g1.x, y: g1.y, t: performance.now() }); annoncer(`${m.message}\n${g1.nom}`); }
        }
        maj(); if (!bouge && f.type === "pointerup") ouvrir(i);
      });
    }
    if (figure === "sejours") {
      const [t0, t1] = etendue(), voir = (q: { x: number }) => { const t = Math.round(borne(t0 + ((q.x - zone.x) / zone.w) * (t1 - t0), t0, t1)); if (t !== instant) { instant = t; haptique(); const n = lignes.filter((l) => sens(l) !== "perdu" && l.date! <= t && l.fin! > t).length; rouler(nombre, nf(n), calme); ajuster(nf(n)); ecrire(dit, m.occupe(M.voies.length), calme); ecrire(alerte, majuscule(df(t, { weekday: "long", day: "numeric", month: "long" })), calme); alerte.classList.remove("vif"); reveiller(); } };
      if (q0.y < zone.y - 10) return;
      voir(q0); return fin((f) => voir(ici(f)), () => { instant = null; compter(); reveiller(); });
    }
    const r0 = rang(q0, false);
    if (r0 === null) { if (filtre) { filtre = null; haptique(); maj(); } else if (figure === "anneau" && Math.hypot(q0.x - centre.x, q0.y - centre.y) < rayon && total(file)) { somme = !somme; haptique(); compter(); } return; }
    tenant = true; elan = 0; doigt = r0; haptique(); placer(); compter(); reveiller();
    fin((f) => {
      const q = ici(f); if (Math.hypot(q.x - q0.x, q.y - q0.y) > 6) bouge = true;
      const r = rang(q, true)!, j = Math.round(doigt!); der.push([performance.now(), r]); der = der.slice(-5); doigt = r;
      if (Math.round(r) !== j) { haptique(); compter(); }
      placer(); reveiller();
    }, (f) => {
      tenant = false; repos = 0.7;
      if (!bouge && f.type === "pointerup") {
        const l = lignes[suite[modulo(Math.round(r0), suite.length)]!]!; doigt = null;
        if (figure === "anneau") { const s = aspect(l); return filtrer(s === "souci" && enRetard(l) ? majuscule(m.retards(1).replace(/^1 (个)?/, "")) : etats[l.e]!.nom, (q) => aspect(q) === s && (s === "souci" || q.e === l.e)); }
        return void (maj(), ouvrir(l.i));
      }
      const a = der[0], b = der.at(-1);
      if (a && b && b[0] > a[0] && performance.now() - b[0] < 80) { let d = b[1] - a[1]; if (figure === "anneau") d = modulo(d + suite.length / 2, suite.length) - suite.length / 2; elan = borne((d / (b[0] - a[0])) * 1000, -40, 40); }
      reveiller();
    });
  });

  // ----- Chercher -----
  const chercher = (oui: boolean) => { boite.classList.toggle("cherche", oui); champ.tabIndex = oui ? 0 : -1; loupe.replaceChildren(icone(oui ? CROIX : LOUPE)); loupe.setAttribute("aria-label", oui ? m.fermer : m.chercher); if (oui) champ.focus({ preventScroll: true }); else { champ.value = quete = ""; champ.blur(); maj(); } };
  loupe.addEventListener("click", () => chercher(!boite.classList.contains("cherche")));
  champ.addEventListener("input", () => { quete = champ.value.trim(); filtre = null; doigt = null; maj(); });
  champ.addEventListener("keydown", (e) => { if (e.key === "Escape") chercher(false); else if (e.key === "Enter") champ.blur(); });

  // ----- Vivre dans sa boîte -----
  if (options.depart) {
    gele.fill(1);
    for (let i = 0; i < N; i++) { const d = options.depart(i); if (d) bord = { g: Math.max(bord.g, 8 - d.x), h: Math.max(bord.h, 8 - d.y), d: Math.max(bord.d, d.x + d.l + 8 - element.clientWidth), b: Math.max(bord.b, d.y + d.h + 8 - element.clientHeight) }; }
  }
  const vue = new ResizeObserver(mesurer);
  mesurer(); vue.observe(element);
  // Une seule fois, la carte montre qu'elle se tire.
  let indice = calme ? 0 : plusTard(options.depart ? 5200 : 2600, function montre() { const k = cartes.find((q) => !q.rang); if (!k || prise) return; k.x.but = Math.min(74, k.loin() * 0.7); reveiller(); indice = plusTard(560, () => { k.x.but = 0; reveiller(); }); });

  return {
    liberer,
    fermer() { fermee = true; vue.disconnect(); cancelAnimationFrame(image); timers.forEach(clearTimeout); boite.remove(); },
  };
}

const modulo = (a: number, n: number) => ((a % n) + n) % n;

/** Le petit tic de l'iPhone : Safari le donne quand un interrupteur change. Ailleurs, la vibration. */
function tic(ou: HTMLElement) {
  const l = el("label", "tic"), i = el("input");
  i.type = "checkbox"; i.setAttribute("switch", ""); i.tabIndex = -1; l.append(i); l.setAttribute("aria-hidden", "true"); ou.append(l);
  l.addEventListener("click", (e) => e.stopPropagation());
  return () => { if (!("vibrate" in navigator)) l.click(); else if (navigator.userActivation?.hasBeenActive) navigator.vibrate(6); };
}

/** Les chiffres qui changent roulent ; les autres glissent à leur nouvelle place. */
function rouler(boite: HTMLElement, texte: string, calme: boolean) {
  const avant = boite.dataset["t"] ?? "";
  if (avant === texte) return;
  boite.dataset["t"] = texte; boite.setAttribute("aria-label", texte);
  const vieux = [...boite.children].filter((x): x is HTMLElement => !x.classList.contains("va")), gauche = new Map(vieux.map((x) => [x, x.offsetLeft])), neufs = [...texte], n = neufs.length;
  const val = (t: string) => Number(t.replace(/\D/g, "")), sens = val(texte) >= val(avant) ? 1 : -1;
  const garde = neufs.map((x, j) => { const o = vieux[vieux.length - n + j]; return o?.textContent === x ? o : null; });
  const suite = neufs.map((x, j) => garde[j] ?? el("span", "", x));
  const partants = vieux.filter((o) => !garde.includes(o));
  for (const o of partants) { o.classList.add("va"); o.style.left = `${gauche.get(o)}px`; }
  boite.replaceChildren(...suite, ...partants, ...[...boite.children].filter((x) => x.classList.contains("va") && !partants.includes(x as HTMLElement)));
  // Quand il monte ou défile vite, il change net : des chiffres qui se croisent ne se lisent pas.
  const t = performance.now(), vite = t - Number(boite.dataset["quand"] ?? -1e3) < 230; boite.dataset["quand"] = String(t);
  if (!avant || calme || vite) return boite.replaceChildren(...suite);
  suite.forEach((s, j) => {
    const retard = Math.min(n - 1 - j, 4) * 24;
    if (garde[j]) { const d = gauche.get(s)! - s.offsetLeft; if (Math.abs(d) > 0.5) s.animate([{ transform: `translateX(${d}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.9,.3,1)" }); }
    else s.animate([{ transform: `translateY(${sens * 0.55}em) scale(.8)`, opacity: 0, filter: "blur(8px)" }, { transform: "none", opacity: 1, filter: "blur(0px)" }], { duration: 440, delay: retard, easing: "cubic-bezier(.2,1.2,.35,1)", fill: "backwards" });
  });
  partants.forEach((o, j) => { o.animate([{ transform: "none", opacity: 1, filter: "blur(0px)" }, { transform: `translateY(${-sens * 0.55}em) scale(.8)`, opacity: 0, filter: "blur(8px)" }], { duration: 260, delay: Math.min(partants.length - 1 - j, 4) * 24, easing: "cubic-bezier(.4,0,.8,.5)", fill: "both" }).onfinish = () => o.remove(); });
}
/** Un texte en remplace un autre, sans que rien ne bouge autour. */
function ecrire(boite: HTMLElement, texte: string, calme: boolean) {
  const avant = boite.dataset["t"];
  if (avant === texte || (avant === undefined && !texte)) return;
  boite.dataset["t"] = texte;
  for (const o of [...boite.children]) { if (calme) o.remove(); else if (!o.classList.contains("va")) { o.classList.add("va"); o.animate({ opacity: [1, 0], filter: ["blur(0px)", "blur(5px)"] }, { duration: 160, fill: "both" }).onfinish = () => o.remove(); } }
  if (!texte) return;
  const s = el("span", "", texte); boite.append(s);
  if (!calme) s.animate({ opacity: [0, 1], filter: ["blur(5px)", "blur(0px)"] }, { duration: 280, delay: avant ? 90 : 0, fill: "backwards" });
}
