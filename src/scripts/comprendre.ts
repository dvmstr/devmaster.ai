/**
 * Comprend un classeur : trouve le vrai tableau au milieu des titres, des totaux et des notes, puis dit ce que c'est (une
 * liste de fiches ou un planning) et à quoi sert chaque colonne. Des règles, aucun modèle, aucune dépendance.
 */
import { aujourdhuiExcel, deviner, jourExcel, mediane, memo, moisDabord, noms, rang, simple } from "./lire.ts";
import type { Cellule, Classeur } from "./lire.ts";

export type Genre = "titre" | "personne" | "statut" | "date" | "montant" | "nombre" | "part" | "oui-non" | "contact" | "texte";
export interface Colonne {
  nom: string;
  genre: Genre;
  /** Nombre de cases vides. */
  vide: number;
  /** Les valeurs d'une colonne qui en a peu, de la plus fréquente à la plus rare, variantes d'écriture regroupées. */
  valeurs?: { nom: string; combien: number; fond?: string }[];
  /** La somme, quand elle a un sens : montants et quantités, pas prix unitaires ni soldes. */
  total?: number;
}
export interface Fiche {
  /** Une case par colonne : dates et nombres écrits en texte sont convertis, erreurs et tirets rendus vides. */
  champs: (Cellule | null)[];
}
interface Origine {
  nom: string;
  /** La feuille lue, dans `classeur.feuilles`. */
  feuille: number;
  /** La première case du tableau compris, en-têtes et colonne des noms incluses, dans `feuilles[feuille].lignes`. */
  coin: { ligne: number; colonne: number };
}
export interface Liste extends Origine {
  vue: "liste";
  colonnes: Colonne[];
  fiches: Fiche[];
  titre: number;
  sousTitre?: number;
  statut?: number;
  date?: number;
  montant?: number;
  personne?: number;
}
export interface Planning extends Origine {
  vue: "planning";
  /** Les jours, les semaines ou les mois, qu'ils aient été en colonnes ou en lignes dans la feuille. */
  jours: { nom: string; numero?: string; date?: number; aujourdhui?: boolean }[];
  /** `debut` et `duree` se comptent en jours affichés. */
  lignes: { nom: string; blocs: { debut: number; duree: number; nom: string; fond?: string; cle: string }[] }[];
  /** `combien` : le nombre de cases occupées. */
  cles: { cle: string; nom: string; combien: number }[];
}

type Grille = Cellule[][];
type Vue<T> = Omit<T, "nom" | "feuille">;

// L'appel en cours. `comprendre` ne rend la main qu'une fois fini : il n'y en a jamais deux à la fois.
let jour = 0;
let langue = "fr";
let accents = new Map<string, string>();

export function comprendre(c: Classeur, aujourdhui = aujourdhuiExcel()): Liste | Planning | null {
  [jour, langue] = [aujourdhui, c.langue ?? "fr"];
  accents = new Map(ACCENTS.split(" ").map((m) => [simple(m), m]));
  let mieux: Liste | Planning | null = null;
  let record = 0;
  c.feuilles.forEach((f, feuille) => {
    const grille = nettoyer(f.lignes);
    const [vue, note = 0] = lirePlanning(grille) ?? lireListe(grille) ?? [];
    if (!vue) return;
    // À richesse égale, la première feuille ; puis celle du mois ou du jour courant ; jamais les réglages ni les archives.
    const s = simple(f.nom);
    const mois = rang(`month ${s}`);
    const actuelle = mois < 0 ? "jours" in vue && vue.jours.some((j) => j.aujourdhui) : mois === enDate(jour).getUTCMonth();
    const poids = note * (feuille ? 1 : 1.2) * (actuelle ? 1.6 : 1) * (/param|config|legende|archive|ancien|mode d|aide|accueil|sommaire|listes?$/.test(s) ? 0.3 : 1);
    if (poids <= record) return;
    record = poids;
    // Le nom du fichier s'il parle, sinon le titre au-dessus du tableau, sinon l'onglet, sinon ce dont parle chaque ligne.
    const sujet = "colonnes" in vue ? vue.colonnes[vue.titre]!.nom : "";
    const haut = grille.slice(0, vue.coin.ligne).flat().flatMap((x) => (x.k === "texte" ? x.t.split(/\s[-–—|:]\s/) : []));
    const nom = titrer([c.nom.replace(/\.\w+$/, ""), ...haut, f.nom], sujet) || pluriel(sujet) || { zh: "列表", en: "List" }[langue.slice(0, 2)] || "Liste";
    mieux = { ...vue, nom, feuille };
  });
  return mieux;
}

const enDate = (n: number) => new Date((n - 25569) * 864e5);
const pleines = (l: Cellule[]) => l.filter((c) => c.t);
/** La valeur la plus fréquente ; `poids` en avantage certaines. */
const mode = (xs: string[], poids = (_: string) => 0) => {
  const n = new Map<string, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? poids(x)) + 1);
  return [...n].reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0] as const)[0];
};

/** Erreurs et tirets deviennent des cases vides ; un nombre ou une date écrits en texte prennent leur valeur. */
function nettoyer(lignes: Grille): Grille {
  const textes = lignes.flat().map((c) => (c.k === "texte" ? c.t : "")).join(" ");
  // Les accents écrits quelque part dans la feuille servent à relire ses titres criés et le nom du fichier.
  for (const [m] of textes.matchAll(/\p{L}{4,}/gu)) if (/[^\0-\x7f]/.test(m)) accents.set(simple(m), m.toLowerCase());
  const mois = moisDabord(textes, langue);
  return lignes.map((l) =>
    l.map((c) =>
      c.k === "erreur" || /^[-–—_./\\ ]+$/.test(c.t)
        ? { ...c, t: "", k: "vide" }
        : c.k === "texte"
          ? { ...c, ...deviner(c.t, jour, mois, !langue.startsWith("fr")) }
          : c,
    ),
  );
}

/** Recopie vers le bas, à partir d'une ligne, les cases fusionnées en hauteur. */
function etendre(grille: Grille, debut: number): Grille {
  const g = grille.map((l) => [...l]);
  g.forEach((l, i) =>
    l.forEach((c, j) => {
      for (let h = i < debut ? 1 : (c.fusion?.[0] ?? 1); --h; ) if (g[i + h]) g[i + h]![j] = { ...c, fusion: undefined };
    }),
  );
  return g;
}

// ---------- Les mots ----------

const SIGLES = /^(sarl|eurl|earl|sasu?|snc|sci|gaec|sncf|edf|sav|rtt|cp|ht|ttc|tva|pu|ca|cdi|cdd|epi|vmc|bt|tp|rh|gps|siret|usb|kpi|ok|ko)$/;
const PETITS = /^(de|du|des|d|l|et|a|au|aux|en|sur|pour|par|of|the|and|in|on|to)$/;
const ARTICLES = /^(l[ae]s?|une?)$/;
/** « OF », en français, est un ordre de fabrication ; pas le « of » anglais. */
const sigle = (m: string) => SIGLES.test(simple(m)) || (m === "OF" && langue.startsWith("fr"));
/** Les mots accentués des titres de PME, pour les en-têtes criés (« ECHEANCE ») et les noms de fichiers sans accents. */
const ACCENTS =
  "équipe congés échéance début prévu prévue désignation quantité qualité sécurité société téléphone tél prénom état salarié matériel référence réf numéro catégorie libellé réglé payé livré délai priorité véhicule départ arrivée dépenses réservation réservations créé modifié tournées métier hôtel été employé employés reçu écart activité débit crédit pointé trésorerie contrôle résultat";
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** La même chose écrite autrement a la même clé : « Livré », « LIVREE », « livrés ». */
const cle = memo((t: string) => simple(t).replace(/[^a-z\d\u3400-\u9fff]+/g, "").replace(/(...*?)[es]+$/, "$1"));

/**
 * Remet un libellé crié en casse normale : « LE GOFF » → « Le Goff ». Les sigles et les codes restent tels quels.
 * `phrase` : seul le premier mot prend une majuscule ; `personne` : un mot court est un prénom, pas un sigle.
 */
function propre(t: string, phrase?: boolean, personne?: boolean): string {
  t = t.replace(/[\s_]+/g, " ").replace(/^[\s*•:-]+|[\s*:-]+$/g, "");
  const crie = !/\p{Ll}/u.test(t);
  let avant = "";
  t = t.replace(/[^\s\d]*\d\S*|\p{L}+/gu, (m, i: number) => {
    const s = simple(m);
    const suite = t[i + m.length];
    const court = m.length < 4;
    const petit = i && /[ '’]/.test(suite ?? "") && (PETITS.test(s) || (ARTICLES.test(s) && PETITS.test(avant)));
    const accent = (phrase || crie) && s === m.toLowerCase() && accents.get(s);
    avant = s;
    if (/[\d\u3400-\u9fff]/.test(m)) return m;
    if (sigle(m)) return m.toUpperCase();
    if (m !== m.toUpperCase()) return accent ? (m[0] === s[0] ? accent : majuscule(accent)) : m;
    if ((court && !crie) || !/[aeiouy]/.test(s) || (m.length < 2 && !petit)) return m;
    if (petit) return m.toLowerCase();
    if (court && !personne && !phrase && !ARTICLES.test(s)) return m;
    return phrase && i ? accent || m.toLowerCase() : majuscule(accent || m.toLowerCase());
  });
  t = t.replace(/^a (?=\S+(er|ir|re)\b)/i, "À "); // « A FAIRE », « a relancer »
  return phrase || personne || t.length > 3 ? majuscule(t) : t; // « kg », « ml », « x » restent petits
}

const ABREGES: Record<string, string> = {
  cde: "commandes", cdes: "commandes", cmd: "commandes", cmds: "commandes", commande: "commandes", fact: "factures", facture: "factures", clt: "clients",
  frs: "fournisseurs", fourn: "fournisseurs", interv: "interventions", chantier: "chantiers", resa: "réservations", resas: "réservations", plg: "planning",
};
const BRUIT =
  /\d|^(suivis?|tableaux?|tab|listes?|listing|fichier|exports?|copie|copy|finale?|def|definiti\w*|vf|new|nouveau|nouvelle|old|ancien|ok|maj|bis|test|modele|version|classeur|feuil(le)?|sheet|book|document|untitled|sans|titre|draft|brouillon|last|tracker|tracking|list|sem|semaines?|weeks?|data|donnees|xlsx?|最终版?|副本|新)$/;

/** « Fournisseur » → « Fournisseurs », « Customer name » → « Customers » ; une colonne « Nom » ne dit rien. */
const pluriel = (t: string) => {
  const mot = t.replace(/^nom (du |de la |de l'|de )?| name$/i, "");
  return /^(noms?|name|姓名|名称|)$/i.test(mot) ? "" : majuscule(mot + (/[sxz\u3400-\u9fff]$| /.test(mot) ? "" : /[ae]u$/.test(mot) ? "x" : "s"));
};

/** Un titre court pour l'application : le premier de ces textes qui dit quelque chose, débarrassé des dates et des versions. */
function titrer(textes: string[], sujet: string): string {
  let [mieux, record] = ["", 0];
  for (const texte of textes) {
    const mots = texte
      .replace(/\([^)]*\)|\d+[年月日周]|en cours/gi, " ")
      .split(/[\s_.,;:|–—-]+/)
      .filter((m) => m && !BRUIT.test(simple(m)) && rang(`month ${m}`) < 0)
      .map((m) => ABREGES[simple(m)] ?? m);
    const vide = (m = "") => !sigle(m) && (PETITS.test(simple(m)) || ARTICLES.test(simple(m)));
    while (mots[0] && vide(mots[0])) mots.shift();
    while (mots[0] && vide(mots.at(-1))) mots.pop();
    // « Chantiers avancement » : chaque ligne est un chantier, la suite n'est qu'un détail.
    const i = mots.findIndex((m) => cle(m) === cle(sujet));
    const t = propre(mots.slice(0, i < 0 ? 5 : i + 1).join(" "), true).replace(/^[DL]['’]|(汇总)?表$/g, "");
    const poids = !t ? 0 : /^planning$|^\w\w$/i.test(t) ? 1 : 2;
    if (poids > record) [mieux, record] = [majuscule(t), poids];
  }
  return mieux;
}

// ---------- Le planning ----------

const TOTAL = /^((sous|grand)[- ]?)?tota|^(sub-?total|sum|somme|cumul|moyenne|average|report)\b|^[合小总]计/;
const IDEM = /^(idem|id\.?|ditto|do|["〃«»]|''|同上)$/i;

/** Ce qu'une case dit du temps, lue comme date, jour de la semaine, semaine, mois ou numéro ; -1 si ce n'en est pas un. */
const REPERES: ((c: Cellule) => number)[] = [
  ({ k, n }) => (k === "date" ? Math.floor(n!) : -1),
  ({ k, t }) => (k === "texte" ? Math.max(rang(`weekday ${t}`), "一二三四五六日".indexOf(/^(?:周|星期|礼拜)(.)/.exec(t)?.[1] ?? "?")) : -1),
  ({ k, t }) => (k === "texte" ? +(/^(?:s|sem|semaine|w|wk|week|第)[ .]*(\d\d?)周?$/i.exec(t)?.[1] ?? -1) : -1),
  ({ k, t }) => (k === "texte" ? Math.max(rang(`month ${t}`), +(/^(\d\d?)月/.exec(t)?.[1] ?? 0) - 1) : -1),
  ({ k, n = 0 }) => (k === "nombre" && n % 1 === 0 && n > 0 && n < 54 ? n : -1),
];
interface Axe {
  ligne: number;
  /** Le rang de l'unité dans REPERES. */
  unite: number;
  pas: number;
  marques: Map<number, number>;
}
/** Une ligne est un axe de temps si ses repères se suivent et la remplissent. */
function axe(l: Cellule[], ligne: number): Axe | undefined {
  let mieux: Axe | undefined;
  REPERES.forEach((repere, unite) => {
    const marques = new Map(l.map((c, i) => [i, repere(c)] as const).filter(([, v]) => v >= 0));
    const v = [...marques.values()];
    if (v.length < (unite > 3 ? 5 : 3) || v.length <= (mieux?.marques.size ?? 0)) return;
    const pas = v[1]! - v[0]!;
    const suivis = v.filter((b, i) => {
      const ecart = b - v[i - 1]!;
      if (!i) return true;
      if (unite === 0) return pas < 4 ? ecart > 0 && ecart < 5 : pas < 8 ? ecart === 7 : ecart > 27 && ecart < 32;
      return unite === 1 ? (ecart + 7) % 7 < 4 : ecart === 1 || b < 2;
    }).length;
    if (suivis >= v.length * 0.8 && v.length >= pleines(l.slice([...marques.keys()][0])).length * 0.7) mieux = { ligne, unite, pas, marques };
  });
  return mieux;
}

function lirePlanning(grille: Grille): [Vue<Planning>, number] | undefined {
  const tournee = (grille[0] ?? []).map((_, c) =>
    grille.map((l): Cellule => {
      const x = l[c]!;
      return x.fusion ? { ...x, fusion: [x.fusion[1], x.fusion[0]] } : x;
    }),
  );
  const [droit, tourne] = [false, true].map((transpose) => {
    const g = transpose ? tournee : grille;
    const axes = g.slice(0, transpose ? 6 : 400).map(axe).filter((a) => !!a);
    // Les axes qui se touchent n'en font qu'un (les jours, puis leurs numéros) ; un autre, plus bas, ouvre un nouveau bloc.
    const debuts = axes.filter((a, i) => axes[i - 1]?.ligne !== a.ligne - 1).map((a) => a.ligne);
    const blocs = debuts.map((d, i) => {
      const fin = debuts[i + 1] ?? g.length;
      return lireBloc(g, axes.filter((a) => a.ligne >= d && a.ligne < fin), fin, transpose);
    });
    return blocs.find((b) => b?.[0].jours.some((j) => j.aujourdhui)) ?? blocs.find(Boolean);
  });
  return tourne && tourne[1] > (droit?.[1] ?? 0) ? tourne : droit;
}

function lireBloc(brute: Grille, axes: Axe[], fin: number, transpose: boolean): [Vue<Planning>, number] | undefined {
  const { unite, pas, marques } = axes.reduce((a, b) => (b.marques.size > a.marques.size ? b : a));
  const colonnes = [...marques.keys()];
  const entete = axes.at(-1)!.ligne;
  const g = etendre(brute, entete + 1);
  const corps = g.slice(entete + 1, fin);

  // ---- Les jours. Le mois et l'année sont souvent écrits au-dessus : « Mars 2026 », « du 16/03 au 20/03/2026 ».
  const annonce = brute.slice(0, axes[0]!.ligne).flat().map((c) => c.t).join(" ");
  const [, , moisLu, anneeLue = /20\d\d/.exec(annonce)?.[0]] = /(\d\d?)[/.-](\d\d?)(?:[/.-](\d{4}))?/.exec(annonce) ?? [];
  const mois = moisLu ? +moisLu - 1 : (annonce.split(/[^\p{L}]+/u).map((m) => rang(`month ${m}`)).find((m) => m >= 0) ?? -1);
  const auj = enDate(jour);
  // La semaine d'aujourd'hui, comme on la compte en Europe : celle de son jeudi.
  const jeudi = enDate(jour - ((jour + 5) % 7) + 3);
  const semaine = Math.ceil((+jeudi - Date.UTC(jeudi.getUTCFullYear(), 0, 1) + 1) / 6048e5);
  const jours = colonnes.map((c): Planning["jours"][number] => {
    const lu = (u: number) => axes.find((a) => a.unite === u && a.marques.has(c))?.marques.get(c);
    const t = axes.filter((a) => a.marques.size === colonnes.length).map((a) => brute[a.ligne]![c]!.t).join(" ");
    const mot = /[\p{L}.]{2,}/u.exec(t)?.[0];
    let date = lu(0);
    if (unite === 2) return { nom: propre(t, true), ...(lu(2) === semaine && { aujourdhui: true }) };
    if (unite === 3 || pas > 27)
      return { nom: propre(mot ?? t, true), ...(date && { date }), ...((date ? enDate(date).getUTCMonth() : lu(3)) === auj.getUTCMonth() && { aujourdhui: true }) };
    const numero = date ? String(enDate(date).getUTCDate()) : /\d+/.exec(t)?.[0];
    if (!date && numero && mois >= 0) date = jourExcel(+(anneeLue ?? auj.getUTCFullYear()), mois, +numero) || undefined;
    const semaineLue = lu(1) ?? (date ? (date + 5) % 7 : -1);
    const nom = propre(mot?.replace(/\.$/, "") ?? noms(`${langue} weekday long`)[semaineLue] ?? t, true);
    return { nom, ...(numero && { numero }), ...(date && { date }), ...(date === jour && { aujourdhui: true }) };
  });

  // ---- Qui : la colonne qui a le plus de noms différents, à gauche des jours (à droite, sinon)
  const variete = (c: number) => new Set(corps.map((l) => l[c]!.t).filter(Boolean)).size;
  // L'étage du dessus (les mois, les lettres des jours) fait partie du tableau ; un titre étalé sur toute la largeur, non.
  let haut = axes[0]!.ligne;
  const etage = (l: Cellule[] = []) => colonnes.filter((c) => l[c]?.t).length > 1 && colonnes.reduce((n, c) => n + (l[c]?.t ? (l[c].fusion?.[1] ?? 1) : 0), 0) >= colonnes.length / 2;
  while (etage(brute[haut - 1])) haut--;
  const cotes = g[0]!.map((_, c) => c).filter((c) => (colonnes[0] ? c < colonnes[0] : c > colonnes.at(-1)!) && variete(c));
  const qui = cotes.reduce((a, b) => (variete(b) > variete(a) ? b : a), cotes[0] ?? -1);
  // Autant de renseignements que de jours : c'est une liste, avec quelques cases à cocher par mois.
  if (qui < 0 || cotes.length > colonnes.length * 0.7) return;

  // ---- La légende : une ligne dont le nom porte une couleur de la grille, ou ce qui est coloré à côté
  const legende = new Map<string, string>();
  const teintes = new Set(corps.flatMap((l) => colonnes.map((c) => l[c]!.fond)));
  const ordinaire = mode(corps.map((l) => l[qui]!.fond ?? ""));
  const explique = (l: Cellule[]) => l[qui]!.fond && l[qui]!.fond !== ordinaire && teintes.has(l[qui]!.fond);
  for (const l of corps)
    l.forEach(({ t, fond }, c) => {
      const voisin = l[c + 1];
      const texte = t || (voisin && !voisin.fond ? voisin.t : "");
      if (fond && texte && !legende.has(fond) && (explique(l) || c > colonnes.at(-1)! || !colonnes.some((i) => l[i]!.t))) legende.set(fond, propre(texte));
    });
  // Un fond qui couvre toute une colonne (les week-ends), ou toute une ligne et son nom (une sur deux), est un décor.
  const decor = memo((fond: string) => {
    const lignes = corps.filter((l) => l[qui]!.t);
    return (
      !legende.has(fond) &&
      (lignes.every((l) => l[qui]!.fond === fond || !colonnes.some((c) => !l[c]!.t && l[c]!.fond === fond)) ||
        colonnes.every((c) => {
          const vides = lignes.map((l) => l[c]!).filter((x) => !x.t);
          const n = vides.filter((x) => x.fond === fond).length;
          return !n || (n >= vides.length * 0.8 && n > lignes.length / 2);
        }))
    );
  });

  // ---- Les lignes et leurs blocs
  type Bloc = Planning["lignes"][number]["blocs"][number];
  let lignes: { nom: string; blocs: Bloc[]; l: Cellule[] }[] = [];
  let nom = "";
  for (const l of corps) {
    const tete = l[qui]!;
    if (tete.t) nom = propre(tete.t, false, true);
    const blocs: Bloc[] = [];
    let avant: Bloc | undefined;
    let couvert = -1; // jusqu'où va la case fusionnée en cours
    colonnes.forEach((c, debut) => {
      const x = l[c]!;
      const fond = x.fond && (x.t || !decor(x.fond)) ? x.fond : undefined;
      if (c <= couvert && avant) return void avant.duree++;
      if (x.fusion) couvert = c + x.fusion[1] - 1;
      if (!x.t && !fond) return void (avant = undefined);
      const idem = IDEM.test(x.t);
      // « idem » en début de ligne renvoie à la ligne du dessus.
      const dessus = idem && !avant && lignes.at(-1)?.blocs.find((b) => b.debut <= debut && debut < b.debut + b.duree);
      const libelle = dessus ? dessus.nom : x.t && !idem ? propre(x.t.replace(/[\s?]+$/, "")) : avant?.fond !== fond ? (legende.get(fond!) ?? "") : "";
      const k = cle(libelle) || fond || "";
      if (avant && (idem || !(x.t || libelle) || k === avant.cle)) avant.duree++;
      else blocs.push((avant = { debut, duree: 1, nom: libelle, ...(fond && { fond }), cle: k }));
    });
    if (nom && !explique(l) && !TOTAL.test(simple(nom)) && !((tete.fusion?.[1] ?? 0) > 3) && (tete.t || blocs[0])) lignes.push({ nom, blocs, l });
  }
  // Après la dernière ligne occupée : des notes. Une ligne de chiffres au milieu des mots compte les présents.
  while (lignes[0] && !lignes.at(-1)!.blocs[0]) lignes.pop();
  const chiffree = (l: (typeof lignes)[number]) => l.blocs[0] && l.blocs.every((b) => /^[\d\s.,%]+$/.test(b.nom));
  if (lignes.filter(chiffree).length * 2 < lignes.length) lignes = lignes.filter((l) => !chiffree(l));
  // Deux lignes pour la même personne : on dit laquelle est laquelle (« Matin », « Après-midi »).
  const double = cotes.find((c) => c !== qui && lignes.some((x, i) => lignes[i - 1]?.nom === x.nom && x.l[c]!.t !== lignes[i - 1]!.l[c]!.t));
  if (double !== undefined) for (const x of lignes) x.nom += ` · ${x.l[double]!.t}`;

  const blocs = lignes.flatMap((l) => l.blocs);
  const valeurs = lignes.flatMap(({ l }) => pleines(colonnes.map((c) => l[c]!)));
  // Des nombres dans les cases (des montants, des jours pris) : un tableau de chiffres, pas un planning.
  if (!lignes[1] || !blocs[1] || valeurs.filter((x) => x.k === "nombre").length > valeurs.length * 0.6) return;
  if (transpose) {
    // Des jours en lignes peuvent n'être que la première colonne d'une liste : il faut les mêmes mots d'une colonne à l'autre.
    const ailleurs = blocs.filter((b) => lignes.filter((l) => l.blocs.some((x) => x.cle === b.cle)).length > 1).length;
    if (ailleurs < blocs.length * 0.4 || valeurs.filter((x) => x.k !== "texte").length > valeurs.length * 0.3) return;
  }

  const cles = new Map<string, Planning["cles"][number]>();
  for (const b of blocs) {
    const x = cles.get(b.cle) ?? { cle: b.cle, nom: b.nom, combien: 0 };
    x.combien += b.duree;
    cles.set(b.cle, x);
    b.nom = x.nom; // « Halles » et « halles » : la première écriture vaut pour toutes
  }
  const remplie = (c: number) => corps.filter((l) => l[c]!.t).length;
  const gauche = Math.min(cotes.find((c) => remplie(c) >= remplie(qui) / 2)!, colonnes[0]!);
  const vue: Vue<Planning> = {
    vue: "planning",
    coin: transpose ? { ligne: gauche, colonne: haut } : { ligne: haut, colonne: gauche },
    jours,
    lignes: lignes.map(({ nom, blocs }) => ({ nom, blocs })),
    cles: [...cles.values()].sort((a, b) => b.combien - a.combien),
  };
  return [vue, Math.sqrt(lignes.length * jours.length) * 2];
}

// ---------- La liste ----------

/** Ce que disent les en-têtes, en français, en anglais et en chinois. */
const MOTS = {
  contact: /^(tel|telephone|mobile|portable|gsm|fax|e-?mail|mail|courriel|phone|site)\b|adresse mail|电话|手机|邮箱|微信/,
  date: /\b(date|jour|echeance|livraison|delai|debut|fin|depart|arrivee|le|quand|due|day|deadline)\b|日期|时间|交期/,
  montant: /\b(montant|prix|tarif|total|valeur|ht|ttc|tva|cout|solde|salaire|brut|net|acompte|budget|ca|pu|chiffre|debit|credit|loyer|amount|price|cost|salary|revenue|balance)\b|[€$£¥]|金额|价|费|款|工资/,
  part: /%|\b(avancement|taux|part|remise|progress|completion)\b|进度|率/,
  code: /^(n°|no\b|num|ref|code|id\b|matricule|immat|siret|cp\b|sku|bat|lot\b|etage|semaine|week|annee|year)|#| (no|id)$|[编单]号/,
  statut: /\b(statut|etat|status|situation|etape|phase|avancement|suivi|resultat|stage|state|priorite|priority|urgence)\b|状态|进展|阶段/,
  personne: /(?<!coul|sect|mot|iss|port)eu(r|se)\b|commercial|technicien|responsable|^cond\b|salarie|employe|charge d|^chef|contact|^qui$|affecte|assign|owner|manager|driver|\brep\b|负责人|联系人|员工|司机|业务员|经理/,
  note: /observation|commentaire|remarque|note|divers|comment|remark|备注/,
};
/** Ce qui fait un bon titre de fiche, du meilleur au moins bon. */
const TITRES: [RegExp, number][] = [
  [/chantier|projet|affaire|tache|a faire|candidat|mission|project|task|项目|任务/, 10],
  [/client|societe|raison sociale|entreprise|customer|company|客户|公司/, 9],
  [/^noms?\b|\bname|staff|姓名|名称/, 8],
  [/fournisseur|supplier|vendor|供应商/, 7.5],
  [/designation|article|produit|^lib|intitule|objet|materiel|item|product|title|nature|panne|description|产品|品名/, 7],
  [/salarie|employe/, 6],
];
const ETATS =
  /en cours|termine|fini|livre|pay|regle|annul|attente|a faire|valid|refus|relanc|retard|sold|factur|signe|accept|envoy|expedi|prepar|planifi|confirm|option|clos|ouvert|^[ok]{2}$|done|pending|open|closed|paid|ship|deliver|cancel|progress|late|overdue|hold|已|未|中$|待|完成/;
const OUI = /^(oui|o|yes|y|x|✓|✔|☑|vrai|true|ok|是|1)$/;
const NON = /^(non|n|no|faux|false|☐|否|0)$/;
/** Les noms donnés aux colonnes qui n'en ont pas. */
const SANS_NOM: Record<string, Partial<Record<Genre, string>>> = {
  fr: { titre: "Nom", texte: "Détail", personne: "Nom", date: "Date", montant: "Montant", nombre: "Nombre", part: "Part", statut: "Statut", contact: "Contact" },
  en: { titre: "Name", texte: "Details", personne: "Name", date: "Date", montant: "Amount", nombre: "Number", part: "Share", statut: "Status", contact: "Contact" },
  zh: { titre: "名称", texte: "详情", personne: "姓名", date: "日期", montant: "金额", nombre: "数量", part: "比例", statut: "状态", contact: "联系方式" },
};

/** La ligne d'en-têtes, ou les deux : la première et la dernière. [-1, -1] si le tableau commence sans en-têtes. */
function trouverEntete(g: Grille): [haut: number, bas: number] {
  let [i, record] = [-1, 1];
  g.slice(0, 80).forEach((l, x) => {
    const cases = pleines(l);
    const sous = g.slice(x + 1).filter((y) => y.some((c) => c.t)).slice(0, 30);
    if (!cases[1] || !sous[0]) return;
    const temps = axe(l, x)?.marques;
    let note = -2 * g.slice(0, x).filter((y) => pleines(y).length > cases.length * 0.6).length;
    l.forEach((c, j) => {
      const dessous = pleines(sous.map((y) => y[j]!));
      const autres = dessous.filter((y) => y.k !== c.k).length;
      if (!c.t) note -= dessous.length > sous.length / 2 ? 0.7 : 0;
      else if (temps?.has(j)) note++;
      // Une date ou une année peut nommer une colonne, si ce qu'il y a dessous est d'une autre nature.
      else if (c.k === "nombre") note += c.n! > 1990 && c.n! < 2100 && !dessous.some((y) => Math.abs(y.n! - c.n!) < 100) ? 1 : -1.5;
      else if (c.k !== "texte" || c.t.length > 60) note += dessous[0] && autres === dessous.length ? 1 : -1.5;
      else {
        note += dessous[0] ? 1 : 0.2;
        if (autres * 2 > dessous.length) note++;
        if ([...Object.values(MOTS), ...TITRES.map(([r]) => r)].some((r) => r.test(simple(c.t)))) note += 1.5;
        if (dessous.some((y) => simple(y.t) === simple(c.t))) note -= 2;
        if ((c.gras || c.fond) && !(sous[1]?.[j]?.gras && c.gras) && sous[1]?.[j]?.fond !== c.fond) note += 0.5;
      }
    });
    if (note > record) [i, record] = [x, note];
  });
  if (i < 0) return [i, i];
  // Sur deux lignes : des cases fusionnées en hauteur, un groupe au-dessus (« Livraison » sur deux colonnes)…
  const [l, dessus = [], suite = []] = [g[i]!, g[i - 1], g[i + 1]];
  const haut = Math.max(...l.map((c) => c.fusion?.[0] ?? 1));
  if (haut > 1 && haut < 4) return [i, i + haut - 1];
  if (pleines(dessus)[1] && dessus.some((c) => (c.fusion?.[1] ?? 1) > 1)) return [i - 1, i];
  // … ou un en-tête coupé en deux lignes du même style.
  const style = (x: Cellule[] = []) => pleines(x).map((c) => (c.gras ? "gras" : "") + (c.fond ?? ""))[0];
  return style(l) && style(l) === style(suite) && style(l) !== style(g[i + 2]) && suite.every((c) => c.k === "texte" || !c.t) ? [i, i + 1] : [i, i];
}

function lireListe(grille: Grille): [Vue<Liste>, number] | undefined {
  const [haut, entete] = trouverEntete(grille);
  const g = etendre(grille, entete + 1);

  // ---- Les noms de colonnes : « Livraison » au-dessus de « Date » donne « Date livraison »
  const niveaux = (haut < 0 ? [] : grille.slice(haut, entete + 1)).map((l) => {
    const n: string[] = [];
    l.forEach(({ t, fusion }, i) => t && n.fill(t, i, (n.length = Math.max(n.length, i + (fusion?.[1] ?? 1)))));
    return n;
  });
  const titres = (g[0] ?? []).map((_, i) => {
    const [a = "", b = ""] = niveaux.map((n) => n[i]).filter(Boolean);
    return propre(/^(date|montant|prix|nom|n°|qte|total|ville|adresse|statut)\b/.test(simple(b)) ? `${b} ${a}` : `${a} ${b}`, true);
  });

  // ---- Les lignes : ni vides, ni totaux, ni en-têtes répétés, ni notes
  const nb = (l: number) => pleines(g[l]!).length;
  const mots = (l: number) => g[l]!.filter((c) => c.k === "texte").map((c) => simple(c.t));
  let rangs = g.map((_, l) => l).filter((l) => l > entete && nb(l));
  const habituel = mediane(rangs.map(nb));
  const bavard = mediane(rangs.map((l) => mots(l).length));
  rangs = rangs.filter(
    (l) =>
      !mots(l).some((m) => TOTAL.test(m) && (nb(l) <= habituel * 0.7 + 0.5 || /^((sous|grand)[- ]?)?tota(l|ux)( general)?$|^[合小总]计$/.test(m))) &&
      !(bavard && !mots(l)[0] && nb(l) < habituel * 0.6) &&
      !(entete >= 0 && g[l]!.filter((c, i) => c.t && simple(c.t) === simple(grille[entete]![i]!.t)).length > nb(l) / 2),
  );
  // Une ligne presque vide est une note, sauf si elle porte, sans mise en forme, ce que toutes les autres portent.
  const denses = rangs.filter((l) => habituel < 3 || nb(l) > habituel * 0.34);
  const clef = titres.map((_, i) => denses.filter((l) => g[l]![i]!.t).length).reduce((a, b, i, x) => (b > x[a]! ? i : a), 0);
  rangs = rangs.filter((l) => denses.includes(l) || (l < denses.at(-1)! && g[l]![clef]!.t && !g[l]![clef]!.gras && !g[l]!.some((c) => c.fusion || (c.fond && c.t))));
  // Un autre tableau commence plus bas : une ligne de titres, après un blanc.
  const crie = (l = 0) => pleines(g[l]!).every((c) => c.gras || c.fond);
  const coupe = rangs.findIndex((l, i) => i > 1 && l > rangs[i - 1]! + 1 && crie(l) && !crie(rangs[0]) && !crie(rangs[1]) && mots(l).length === nb(l) && nb(l) > 2);
  if (coupe > 0) rangs = rangs.slice(0, coupe);
  if (!rangs[0] && rangs[0] !== 0) return;

  // ---- Les colonnes : celles qui ont des données, sans les notes griffonnées ni le petit tableau d'à côté
  const remplie = (i: number) => rangs.filter((l) => g[l]![i]!.t).length;
  let sources = titres.map((_, i) => i).filter((i) => remplie(i) > (titres[i] ? 0 : rangs.length * 0.2));
  const style = (i = 0) => entete >= 0 && grille[entete]![i]!.fond;
  const trou = sources.findIndex((s, i) => i > 1 && s > sources[i - 1]! + 1 && sources.slice(i).every((x) => remplie(x) < rangs.length / 2 && !(titres[x] && style(x) === style(sources[0]))));
  if (trou > 0) sources = sources.slice(0, trou);

  const fiches: Fiche[] = [];
  for (const ligne of rangs) {
    const champs = sources.map((s, i) => {
      const { fusion, ...c } = g[ligne]![s]!;
      return IDEM.test(c.t) ? (fiches.at(-1)?.champs[i] ?? null) : c.t ? c : null;
    });
    fiches.push({ champs: champs.map((c) => c && { ...c }) });
  }

  // ---- Nom et prénom séparés : une seule colonne
  const [iNom, iPrenom] = [/^(nom|nom de famille|last name|surname)$/, /^(prenoms?|first name)$/].map((r) => sources.findIndex((s) => r.test(simple(titres[s]!)))) as [number, number];
  if (iNom >= 0 && iPrenom >= 0) {
    sources.splice(iPrenom, 1);
    for (const { champs } of fiches) {
      const [prenom, nom] = [champs[iPrenom], champs[iNom]];
      if (prenom) champs[iNom] = { ...prenom, ...nom, t: `${prenom.t} ${nom ? propre(nom.t, false, true) : ""}`.trim() };
      champs.splice(iPrenom, 1);
    }
  }

  // ---- Le genre de chaque colonne, d'après ses valeurs et son nom
  const colonnes = sources.map((source, i): Colonne => {
    const xs = fiches.flatMap((f) => f.champs[i] ?? []);
    const h = simple(titres[source]!);
    const part = (f: (c: Cellule) => unknown) => xs.filter(f).length / xs.length;
    const varietes = new Set(xs.map((x) => cle(x.t))).size;
    const vrai = (c: Cellule) => (c.k === "bool" ? c.n === 1 : c.k === "texte" && OUI.test(simple(c.t)));
    const devise = part((x) => /[€$£¥]/.test(x.t)) > 0.5;
    const genre = ((): Genre => {
      if (part((x) => /@\w|^(\+|0\d)[\d\s.()-]{8,}$/.test(x.t)) > 0.5 || MOTS.contact.test(h)) return "contact";
      if (part((x) => vrai(x) || x.k === "bool" || (x.k === "texte" && NON.test(simple(x.t)))) > 0.95) return "oui-non";
      if (part((x) => x.k === "date") > (MOTS.date.test(h) ? 0.4 : 0.6)) return "date";
      if (part((x) => x.k === "nombre") > 0.6) {
        if (part((x) => /%/.test(x.t)) > 0.5 || (MOTS.part.test(h) && xs.every((x) => (x.n ?? 0) <= 100))) return "part";
        if (!devise && (MOTS.code.test(h) || part((x) => /^\d\d?[:h]/.test(x.t)) > 0.5)) return "texte";
        // Un total sans devise n'est de l'argent que si une autre colonne en parle ; sinon, il compte des jours, des heures…
        const argent = (t: string) => MOTS.montant.test(t) && !/^(total|solde)$/.test(t);
        return devise || argent(h) || (MOTS.montant.test(h) && titres.some((t) => argent(simple(t)))) ? "montant" : "nombre";
      }
      const etats = part((x) => ETATS.test(simple(x.t))) > 0.6 && !MOTS.note.test(h);
      if (varietes < 13 && ((MOTS.statut.test(h) && mediane(xs.map((x) => x.t.length)) < 25) || (etats && xs.length >= varietes * 1.5))) return "statut";
      return MOTS.personne.test(h) ? "personne" : "texte";
    })();
    const colonne: Colonne = { nom: titres[source]!, genre, vide: fiches.length - xs.length };
    if (genre === "montant" || genre === "nombre") {
      if (!/^(pu|prix|unit|tarif|solde|seuil)|unit|单价/.test(h)) colonne.total = Math.round(xs.reduce((s, x) => s + (x.k === "nombre" ? x.n! : 0), 0) * 100) / 100;
    } else if (/statut|oui/.test(genre) || (/texte|personne/.test(genre) && varietes < 16 && xs.length >= varietes * 2)) {
      // Les variantes d'une même valeur prennent son écriture la plus soignée : avec ses accents, sans crier.
      const parCle = new Map<string, Cellule[]>();
      for (const x of xs) {
        const k = genre === "oui-non" ? String(vrai(x)) : cle(x.t) || x.t;
        parCle.set(k, [...(parCle.get(k) ?? []), x]);
      }
      colonne.valeurs = [...parCle].map(([k, cs]) => {
        // « x », « ok », VRAI : on dit Oui ; sinon, le mot du fichier.
        const ts = cs.map((c) => c.t).filter((t) => genre !== "oui-non" || /^(oui|yes|是|non|no|否)$/i.test(t));
        const soin = (t: string) => (/[^\0-\x7f]/.test(t) ? 1e4 : 0) + (/\p{Ll}/u.test(t) ? 5e3 : 0);
        const nom = ts[0] ? propre(mode(ts, soin), genre === "statut", genre !== "statut" && genre !== "texte") : ({ fr: ["Non", "Oui"], zh: ["否", "是"] }[langue.slice(0, 2)] ?? ["No", "Yes"])[+(k === "true")]!;
        const fond = mode(cs.map((c) => c.fond ?? ""));
        for (const c of cs) {
          c.t = nom;
          if (genre === "oui-non") [c.k, c.n] = ["bool", +(k === "true")];
        }
        return { nom, combien: cs.length, ...(fond && { fond }) };
      });
      colonne.valeurs.sort((a, b) => b.combien - a.combien);
    }
    return colonne;
  });

  // ---- Les rôles : pour chacun, la colonne qui marque le plus de points
  const n = fiches.length;
  const choisir = (note: (c: Colonne, h: string, i: number) => number) => {
    let [mieux, record]: [number | undefined, number] = [undefined, 0];
    colonnes.forEach((c, i) => {
      const x = note(c, simple(c.nom), i) * (1 - c.vide / n) - i / 100;
      if (x > record) [mieux, record] = [i, x];
    });
    return mieux;
  };
  const textes = (i: number) => fiches.map((f) => f.champs[i]?.t ?? "");
  const cherche = (h: string) => (MOTS.code.test(h) ? undefined : TITRES.find(([r]) => r.test(h))?.[1]);
  const titre =
    choisir((c, h, i) => {
      if (c.genre !== "texte" && c.genre !== "personne") return 0;
      const varie = new Set(textes(i)).size / n;
      return (cherche(h) ?? (MOTS.code.test(h) || c.genre === "personne" ? 2 : MOTS.note.test(h) ? 1 : 4)) * (varie < 0.15 ? 0.5 : 1) + varie + (mediane(textes(i).map((t) => t.length)) > 3 ? 1 : 0);
    }) ??
    choisir((c) => ({ statut: 1, contact: 1, date: 0.5 })[c.genre as "date"] ?? 0.2) ??
    0;
  /** Une colonne « 16 » ou « Janv. » est une case du calendrier, pas un renseignement sur la fiche. */
  const role = (genre: Genre, note: (h: string) => number) => choisir((c, h, i) => (i !== titre && c.genre === genre && !/^\d+$/.test(h) && rang(`month ${h}`) < 0 ? note(h) : 0));
  const statut = role("statut", (h) => (/statut|etat|status|状态/.test(h) ? 7 : 5)) ?? role("oui-non", () => 5);
  const vue: Vue<Liste> = { vue: "liste", coin: { ligne: haut < 0 ? rangs[0]! : haut, colonne: sources[0]! }, colonnes, fiches, titre };
  const roles = {
    statut,
    date: role("date", (h) => (/echeance|livraison|prevu|due|deadline|deliver|交/.test(h) ? 6 : /debut|arrivee|rdv|start/.test(h) ? 5.5 : /naissance|embauche|maj|relance|creat/.test(h) ? 3.2 : 5)),
    montant: role("montant", (h) => (/ttc|net|total|amount/.test(h) ? 6 : /^pu|unit|tva|remise|acompte|solde|dont/.test(h) ? 3.5 : 5)) ?? role("nombre", (h) => (/total|总|合计/.test(h) ? 5 : 0)),
    personne: role("personne", (h) => (/contact|interlocuteur|联系/.test(h) ? 4 : 5)),
    sousTitre: role("texte", (h) => (MOTS.note.test(h) ? 0 : (cherche(h) ?? (/poste|emploi|fonction|metier|ville|lieu|adresse|chambre|emplacement|job|city/.test(h) ? 6 : MOTS.code.test(h) ? 5 : 4)))),
  };
  for (const [r, i] of Object.entries(roles)) if (i !== undefined) vue[r as "date"] = i;
  colonnes[titre]!.genre = "titre";
  for (const c of colonnes) c.nom ||= (SANS_NOM[langue.slice(0, 2)] ?? SANS_NOM.en!)[c.genre] ?? "";
  for (const { champs } of fiches) if (champs[titre]?.k === "texte") champs[titre].t = propre(champs[titre].t, false, MOTS.personne.test(simple(colonnes[titre]!.nom)));

  return [vue, Math.sqrt(n * colonnes.length) * (entete < 0 ? 0.5 : 1) * (0.5 + Object.values(roles).filter((i) => i !== undefined).length / 6)];
}
