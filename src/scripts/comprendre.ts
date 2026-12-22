/**
 * Comprend un classeur : trouve le vrai tableau au milieu des titres, des totaux et des notes, puis dit ce que c'est (une
 * liste de fiches ou un planning) et à quoi sert chaque colonne. Des règles, aucun modèle, aucune dépendance.
 */
import { aujourdhuiExcel, deviner, jourExcel, mediane, meilleur, memo, moisDabord, nb, net, noms, rang, simple } from "./lire.ts";
import type { Cellule, Classeur } from "./lire.ts";

export type Genre = "titre" | "personne" | "statut" | "date" | "montant" | "nombre" | "part" | "oui-non" | "contact" | "texte";
export interface Colonne {
  nom: string;
  /** Sa colonne dans la feuille. */
  source: number;
  genre: Genre;
  /** Nombre de cases vides. */
  vide: number;
  /** Les valeurs d'une colonne qui en a peu, de la plus fréquente à la plus rare, variantes d'écriture regroupées. */
  valeurs?: { nom: string; combien: number; fond?: string }[];
}
export interface Fiche {
  /** Sa ligne dans la feuille. */
  ligne: number;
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
interface Bloc {
  debut: number;
  duree: number;
  nom: string;
  fond?: string;
  cle: string;
}
export interface Planning extends Origine {
  vue: "planning";
  /** Les jours, les semaines ou les mois, qu'ils aient été en colonnes ou en lignes. `aujourdhui` : le jour, ou le mois. */
  jours: { nom: string; numero?: string; date?: number; aujourdhui?: boolean; source: number }[];
  /** `debut` et `duree` se comptent en jours affichés. */
  lignes: { nom: string; blocs: Bloc[]; source: number }[];
  /** `source` est un rang dans la feuille : jours en colonnes et personnes en lignes ; ou l'inverse, si `transpose`. */
  transpose: boolean;
  /** `combien` : le nombre de cases occupées. */
  cles: { cle: string; nom: string; combien: number }[];
}

type Grille = Cellule[][];
/** Une vue et sa richesse, pour choisir entre les feuilles. */
type Essai<T> = [vue: Omit<T, "nom" | "feuille">, note: number] | undefined;

// L'appel en cours. `comprendre` ne rend la main qu'une fois fini : il n'y en a jamais deux à la fois.
let jour = 0;
let langue = "fr";
let accents: Map<string, string>;

export function comprendre(c: Classeur, aujourdhui = aujourdhuiExcel()): Liste | Planning | null {
  [jour, langue] = [aujourdhui, c.langue ?? "fr"];
  accents = new Map(DICO);
  const essais = c.feuilles.map((f, feuille) => {
    const grille = nettoyer(f.lignes);
    const [vue, note = 0] = lirePlanning(grille) ?? lireListe(grille) ?? [];
    // La première feuille part avec une longueur d'avance, et celle du mois en cours ; les archives, jamais.
    const actuelle = rang(`month ${f.nom}`) === enDate(jour).getUTCMonth();
    return { vue, feuille, grille, note: /archive/i.test(f.nom) ? note / 9 : note * (feuille ? 1 : 1.5) * (actuelle ? 1.6 : 1) };
  });
  const choisi = meilleur(essais, (e) => e.note);
  if (!choisi?.vue) return null;
  const { vue, feuille, grille } = choisi;
  // Le nom du fichier s'il parle, sinon le titre au-dessus du tableau, sinon l'onglet, sinon ce dont parle chaque ligne.
  const sujet = "colonnes" in vue ? vue.colonnes[vue.titre]!.nom : "";
  const haut = grille
    .slice(0, vue.coin.ligne)
    .flat()
    .filter(parTexte)
    .flatMap((x) => x.t.split(/\s[-–—|:]\s/));
  const nom = titrer([c.nom.replace(/\.\w+$/, ""), ...haut, c.feuilles[feuille]!.nom], sujet) || majuscule(pluriel(sujet)) || parDefaut(0);
  return { ...vue, nom, feuille };
}

const enDate = (n: number) => new Date((n - 25569) * 864e5);
const plein = (c: Cellule) => c.t;
const parTexte = (c: Cellule) => c.k === "texte";
/** Sur combien de lignes (0) ou de colonnes (1) s'étale une case. */
const etendue = (c: Cellule, sens: 0 | 1) => c.fusion?.[sens] ?? 1;

function grouper<T>(xs: T[], cle: (x: T) => string): [cle: string, xs: T[]][] {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = cle(x);
    if (!m.get(k)?.push(x)) m.set(k, [x]);
  }
  return [...m];
}
/** La valeur la plus fréquente ; `poids` en avantage certaines. */
const mode = (xs: string[], poids = (_: string) => 0) =>
  meilleur(
    grouper(xs, (x) => x),
    ([x, tous]) => tous.length + poids(x),
  )?.[0];

/** Erreurs et tirets deviennent des cases vides ; un nombre ou une date écrits en texte prennent leur valeur. */
function nettoyer(lignes: Grille): Grille {
  const textes = lignes.flat().filter(parTexte).map(plein).join(" ");
  apprendre(textes.slice(0, 5e4), accents); // ses accents servent à relire ses titres criés et le nom du fichier
  const mois = moisDabord(textes, langue);
  return lignes.map((l) =>
    l.map((c) =>
      c.k === "erreur" || /^[-–—_./\\ ]+$/.test(c.t)
        ? { ...c, t: "", k: "vide" }
        : parTexte(c)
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
      for (let h = i < debut ? 1 : etendue(c, 0); --h;) if (g[i + h]) g[i + h]![j] = { ...c, fusion: undefined };
    }),
  );
  return g;
}

// ---------- Les mots ----------

/** Les mots accentués qu'on sait relire dans un en-tête crié (« ECHEANCE ») ou un nom de fichier sans accents. */
const DICO = new Map<string, string>();
function apprendre(texte: string, ou: Map<string, string>) {
  for (const [m] of texte.matchAll(/\p{L}{3,}/gu)) if (/[^\0-\x7f]/.test(m) && !ou.has(simple(m))) ou.set(simple(m), m.toLowerCase());
}
/** Une expression écrite avec ses accents, pour lire un texte passé par `simple` ; ses mots entrent au dictionnaire. */
function mots({ raw: [t = ""] }: TemplateStringsArray) {
  apprendre(t, DICO);
  return new RegExp(simple(t));
}
apprendre(
  "équipe congés prévu prévue quantité qualité sécurité prénom catégorie véhicule dépenses réservation réservations tournées hôtel été reçu écart activité pointé trésorerie contrôle payé impayés gîte création règlement chèque relevé dernière récap",
  DICO,
);

const SIGLES = /^(sarl|eurl|earl|sasu?|gaec|sncf|sav|rtt|cp|ht|ttc|tva|p[au]|ca|epi|vmc|bt|tp|rh|kpi|ok|ko)$/;
const ARTICLES = /^(l[ae]s?|une?|d[ai]|el)$/;
const PETITS = /^(l[ae]s?|une?|de|du|des|d|l|et|a|au|aux|en|sur|pour|par|of|the|and|in|on|to)$/;
const majuscule = (t: string) => t.replace(/./, (x) => x.toUpperCase());

/** La même chose écrite autrement a la même clé : « Livré », « LIVREE », « livrés ». */
const cle = memo((t: string) =>
  simple(t)
    .replace(/[^a-z\d\u3400-\u9fff]+/g, "")
    .replace(/^(...*?)[es]+$/, "$1"),
);

/**
 * Remet un libellé crié en casse normale : « LE GOFF » → « Le Goff ». Les sigles et les codes restent tels quels.
 * `phrase` : seul le premier mot prend une majuscule ; `personne` : un mot court est un prénom, pas un sigle.
 */
function propre(t: string, phrase?: boolean, personne?: boolean): string {
  t = t.replace(/[\s_]+/g, " ").replace(/^[\s*•:-]+|[\s*:-]+$/g, "") || t;
  const crie = !/\p{Ll}/u.test(t);
  let avant = "";
  t = t.replace(/[^\s\d]*\d\S*|\p{L}+/gu, (m, i: number) => {
    const s = simple(m);
    // « Villa du Parc », « Hôtel de la Plage », mais « Jean Le Goff ».
    const petit = i && /[ '’]/.test(t[i + m.length] ?? "") && PETITS.test(s) && (!ARTICLES.test(s) || PETITS.test(avant));
    const minuscule = m.toLowerCase();
    const accent = phrase || crie ? accents.get(s) : undefined;
    // On rend ses accents à un mot qui n'en a pas, et son É à « Echéance ».
    const bas = accent && (s === minuscule || accent[0] !== s[0]) ? accent : minuscule;
    avant = s;
    if (/[\d\u3400-\u9fff]/.test(m)) return m;
    if (!petit && (SIGLES.test(s) || m === "OF")) return m.toUpperCase(); // OF : un ordre de fabrication, pas le « of » anglais
    if (m !== m.toUpperCase()) return bas === minuscule ? m : m[0] === minuscule[0] ? bas : majuscule(bas);
    if (!petit && (!t[2] || !m[1] || !/[aeiouy]/.test(s) || (m.length < 4 && !(crie && (personne || phrase || ARTICLES.test(s))))))
      return m;
    return petit || (phrase && i) ? bas : majuscule(bas);
  });
  t = t.replace(/^a (?=\S+(er|ir|re)\b)/i, "À "); // « A FAIRE », « a relancer »
  return phrase || personne || t.length > 3 ? majuscule(t) : t; // « kg », « ml », « x » restent petits
}

/** Les abréviations des noms de fichiers, au singulier. */
const ABREGES: Record<string, string> = {
  cde: "commandes",
  cmd: "commandes",
  fact: "factures",
  clt: "clients",
  fourn: "fournisseurs",
  interv: "interventions",
  resa: "réservations",
  plg: "planning",
};
/** Ce qui ne dit rien de l'application. Un mot avec un chiffre non plus : Classeur1, v3, S12, 2026. */
const BRUIT =
  /\d|^(suivis?|listes?|fichier|exports?|copie|copy|finale?|v?def|definiti\w*|vf|new|nouveau|nouvelle|old|ancien|ok|maj|bis|test|modele|version|sans|titre|draft|tracker|tracking|list|sem|semaines?|weeks?|data|donnees|最终版?|副本|新)$/;

/** « Fournisseur » → « Fournisseurs », « Customer name » → « Customers » ; une colonne « Nom » ne dit rien. */
const pluriel = (t: string) => {
  const mot = t.replace(/^nom (du |de la |de l'|de )?| name$/i, "");
  return /^(noms?|name|姓名|名称|)$/i.test(mot) ? "" : mot + (/[sxz\u3400-\u9fff]$| /.test(mot) ? "" : /[ae]u$/.test(mot) ? "x" : "s");
};

/** Un titre court pour l'application : le premier de ces textes qui dit quelque chose, débarrassé des dates et des versions. */
function titrer(textes: string[], sujet: string) {
  const courts = textes.map((texte) => {
    const mots = texte
      .replace(/\([^)]*\)|\d+[年月日周]|en cours|tableaux?(?! de bord)/gi, " ")
      .split(/[\s_.,;:|–—-]+/)
      .filter((m) => m && !BRUIT.test(simple(m)) && rang(`month ${m}`) < 0)
      .map((m) => ABREGES[simple(m).replace(/s$/, "")] ?? m);
    const vide = (m = "") => m !== "OF" && PETITS.test(simple(m));
    while (mots[0] && vide(mots[0])) mots.shift();
    while (mots[0] && vide(mots.at(-1))) mots.pop();
    // « Chantiers avancement » : chaque ligne est un chantier, la suite n'est qu'un détail.
    const i = mots.findIndex((m) => cle(m) === cle(sujet));
    if (i >= 0) mots.splice(i, 99, i ? mots[i]! : pluriel(mots[i]!));
    return propre(
      mots
        .slice(0, 5)
        .join(" ")
        .replace(/^[dl]['’]|表$/gi, ""),
      true,
    );
  });
  return meilleur(courts, (t) => (!t ? 0 : /^planning$|^\w\w$/i.test(t) ? 1 : 2));
}

// ---------- Le planning ----------

const TOTAL = /^((sous|grand)[- ]?)?tota(l|ux)\b|^(sub-?total|sum|somme|cumul|moyenne|average)\b|^[合小总]计/;
const IDEM = /^(idem|id\.?|ditto|["〃]|''|同上)$/i;
const DEMIS = /^(mat|midi|ap|a-?m$|pm|soir|nuit|morn|aft|eve|m$|s$|上午|下午|晚)/;

/** Ce qu'une case dit du temps, lue comme date, jour de la semaine, semaine, mois ou numéro ; -1 si ce n'en est pas un. */
const REPERES: ((c: Cellule) => number)[] = [
  ({ k, n }) => (k === "date" ? Math.floor(n!) : -1),
  (c) => (parTexte(c) ? rang(`weekday ${c.t}`) : -1),
  (c) => (parTexte(c) ? +(/^(?:s|sem|semaine|w|wk|week|第)[ .]*(\d\d?)(?!\d)/i.exec(c.t)?.[1] ?? -1) : -1),
  (c) => (parTexte(c) ? Math.max(rang(`month ${c.t}`), +(/^(\d\d?)月/.exec(c.t)?.[1] ?? 0) - 1) : -1),
  ({ k, n = 0 }) => (k === "nombre" && n % 1 === 0 && n > 0 && n < 54 ? n : -1),
];
interface Axe {
  ligne: number;
  /** Le rang de l'unité dans REPERES. */
  unite: number;
  /** L'écart entre les deux premiers repères. */
  pas: number;
  /** Colonne → repère. */
  marques: Map<number, number>;
}
/** Une ligne est un axe de temps si ses repères se suivent et la remplissent. */
const axe = (l: Cellule[], ligne: number): Axe | undefined =>
  meilleur(
    REPERES.map((repere, unite) => {
      const marques = new Map(l.map((c, i) => [i, repere(c)] as const).filter(([, v]) => v >= 0));
      const [a, b] = marques.values();
      return { ligne, unite, marques, pas: b! - a! };
    }),
    ({ unite, marques, pas }) => {
      const v = [...marques.values()];
      const suivis = nb([...v.keys()], (i) => {
        const ecart = v[i]! - v[i - 1]!;
        if (!i) return true;
        // Des dates gardent le même écart, à un week-end près ; des jours se suivent, au week-end près aussi.
        return !unite ? ecart > 0 && Math.abs(ecart - pas) < 4 : unite < 2 ? (ecart + 7) % 7 < 4 : ecart === 1 || v[i]! < 2;
      });
      const remplit = suivis >= v.length * 0.8 && v.length >= nb(l.slice([...marques.keys()][0]), plein) * 0.7;
      return remplit && v.length > (unite > 3 ? 4 : 2) ? v.length : 0;
    },
  );

function lirePlanning(grille: Grille): Essai<Planning> {
  // La feuille tournée, pour les plannings dont les jours sont en lignes : trois ans au plus.
  const tournee = (grille[0] ?? []).map((_, c) =>
    grille.slice(0, 1100).map((l): Cellule => {
      const x = l[c]!;
      return x.fusion ? { ...x, fusion: [x.fusion[1], x.fusion[0]] } : x;
    }),
  );
  const blocs = [false, true].flatMap((transpose) => {
    const g = transpose ? tournee : grille;
    const axes = g.slice(0, transpose ? 6 : 400).flatMap((l, i) => axe(l, i) ?? []);
    // Les axes qui se touchent n'en font qu'un (les jours, puis leurs numéros) ; un autre, plus bas, ouvre un nouveau bloc.
    const debuts = axes.filter((a, i) => axes[i - 1]?.ligne !== a.ligne - 1).map((a) => a.ligne);
    return debuts.map((d, i) => {
      const fin = debuts[i + 1] ?? g.length;
      return lireBloc(
        g,
        axes.filter((a) => a.ligne >= d && a.ligne < fin),
        fin,
        transpose,
      );
    });
  });
  return meilleur(blocs, (b) => b?.[1] ?? 0);
}

function lireBloc(brute: Grille, axes: Axe[], fin: number, transpose: boolean): Essai<Planning> {
  const { unite, pas, marques } = meilleur(axes, (a) => a.marques.size)!;
  // « Matin » et « Après-midi » sous chaque jour : chaque demi-journée a sa colonne.
  let debut = axes.at(-1)!.ligne + 1;
  const sous = brute[debut] ?? [];
  const demis = [...sous.keys()].filter((c) => DEMIS.test(simple(sous[c]!.t)));
  const partage = demis.length > marques.size;
  if (partage) debut++;
  const colonnes = partage ? demis : [...marques.keys()];
  const [premiere, derniere] = [colonnes[0]!, colonnes.at(-1)!];
  const corps = etendre(brute.slice(debut, fin), 0);

  // ---- Les jours. Le mois et l'année sont souvent écrits au-dessus : « Mars 2026 », « du 16/03 au 20/03/2026 ».
  let haut = axes[0]!.ligne;
  const annonce = brute.slice(0, haut).flat().map(plein).join(" ");
  const anneeLue = /20\d\d/.exec(annonce)?.[0];
  const moisLu = /\d[/.-](\d\d?)/.exec(annonce)?.[1];
  const mois = moisLu
    ? +moisLu - 1
    : (annonce
        .split(/[^\p{L}]+/u)
        .map((m) => rang(`month ${m}`))
        .find((m) => m >= 0) ?? -1);
  const auj = enDate(jour);
  const jours = colonnes.map((colonne): Omit<Planning["jours"][number], "source"> => {
    const c = [...marques.keys()].findLast((x) => x <= colonne) ?? premiere;
    const lu = (u: number) => axes.find((a) => a.unite === u)?.marques.get(c);
    const t = axes
      .filter((a) => a.marques.size === marques.size)
      .map((a) => brute[a.ligne]![c]!.t)
      .join(" ");
    const mot = /[\p{L}.]{2,}/u.exec(t)?.[0];
    let date = lu(0);
    if (unite === 2) return { nom: propre(t, true) }; // une semaine
    if (unite === 3 || pas > 27)
      return {
        nom: propre(mot ?? t, true),
        date,
        aujourdhui: (date ? enDate(date).getUTCMonth() : lu(3)) === auj.getUTCMonth() || undefined,
      };
    const numero = date ? String(enDate(date).getUTCDate()) : /\d+/.exec(t)?.[0];
    if (!date && numero && mois >= 0) date = jourExcel(+(anneeLue ?? auj.getUTCFullYear()), mois, +numero) || undefined;
    // « Lundi », « lun. » ; mais dans « 9 mars », mars n'est pas le nom du jour.
    const lisible = mot && (rang(`month ${mot}`) < 0 || rang(`weekday ${mot}`) >= 0);
    const nom = lisible ? mot.replace(/\.$/, "") : (noms(`${langue} weekday long`)[lu(1) ?? (date ? (date + 5) % 7 : -1)] ?? "");
    return {
      nom: propre(nom, true) + (partage ? " " + sous[colonne]!.t.toLowerCase() : ""),
      numero,
      date,
      aujourdhui: date === jour || undefined,
    };
  });
  // L'étage du dessus (les mois, les lettres des jours) fait partie du tableau ; un titre étalé sur toute la largeur, non.
  const etage = (l: Cellule[]) => {
    const pleines = colonnes.map((c) => l[c]!).filter(plein);
    return pleines[1] && pleines.length * etendue(pleines[0]!, 1) * 2 >= colonnes.length;
  };
  while (haut && etage(brute[haut - 1]!)) haut--;

  // ---- Qui : la colonne qui a le plus de noms différents, à gauche des jours (à droite, sinon)
  const variete = (c: number) => new Set(corps.map((l) => l[c]!.t).filter(Boolean)).size;
  const cotes = [...brute[0]!.keys()].filter((c) => (premiere ? c < premiere : c > derniere) && variete(c));
  const qui = meilleur(cotes, variete);
  // Autant de renseignements que de jours : c'est une liste, avec quelques cases à cocher par mois.
  if (qui === undefined || cotes.length > colonnes.length * 0.7) return;

  const rangees = corps.map((l, i) => ({ l, tete: l[qui]!, cases: colonnes.map((c) => l[c]!), source: debut + i }));

  // ---- La légende : une ligne dont le nom porte une couleur de la grille, ou ce qui est coloré à côté
  const legende = new Map<string | undefined, string>();
  const teintes = new Set(rangees.flatMap((r) => r.cases.map((x) => x.fond)));
  const ordinaire = mode(rangees.map((r) => r.tete.fond ?? ""));
  const explique = ({ fond }: Cellule) => fond && fond !== ordinaire && teintes.has(fond);
  for (const { l, tete, cases } of rangees)
    l.forEach(({ t, fond }, c) => {
      const texte = t || (l[c + 1]?.fond ? "" : l[c + 1]?.t);
      if (fond && texte && !legende.has(fond) && (explique(tete) || c > derniere || !cases.some(plein))) legende.set(fond, propre(texte));
    });
  // Un fond qui couvre toute une colonne (les week-ends), ou toute une ligne et son nom (une sur deux), est un décor.
  const decor = memo((fond: string) => {
    const nommees = rangees.filter((r) => r.tete.t);
    const nu = (x: Cellule) => !x.t && x.fond === fond;
    const couvre = (_: number, j: number) => {
      const colonne = nommees.map((r) => r.cases[j]!);
      return !colonne.some(nu) || nb(colonne, nu) * 2 > colonne.length;
    };
    return !legende.has(fond) && (colonnes.every(couvre) || nommees.every((r) => r.tete.fond === fond || !r.cases.some(nu)));
  });

  // ---- Les lignes et leurs blocs
  let lignes: { nom: string; blocs: Bloc[]; l: Cellule[]; cases: Cellule[]; source: number }[] = [];
  let nom = "";
  for (const { l, tete, cases, source } of rangees) {
    if (tete.t) nom = propre(tete.t, false, true);
    const blocs: Bloc[] = [];
    let avant: Bloc | undefined;
    let couvert = 0; // jusqu'où va la case en cours
    cases.forEach((x, debut) => {
      const { t } = x;
      const fond = x.fond && (t || !decor(x.fond)) ? x.fond : undefined;
      const c = colonnes[debut]!;
      if (c < couvert && avant) return void avant.duree++;
      couvert = c + etendue(x, 1);
      if (!t && !fond) return void (avant = undefined);
      const idem = IDEM.test(t);
      // « idem » en début de ligne renvoie à la ligne du dessus.
      const dessus = idem && !avant && lignes.at(-1)?.blocs.find((b) => b.debut <= debut && debut < b.debut + b.duree);
      const libelle = dessus
        ? dessus.nom
        : t && !idem
          ? propre(t.replace(/[\s?]+$/, ""))
          : (avant?.fond !== fond && legende.get(fond)) || "";
      const k = cle(libelle) || fond || "";
      if (avant && (idem || !(t || libelle) || k === avant.cle)) avant.duree++;
      else blocs.push((avant = { debut, duree: 1, nom: libelle, fond, cle: k }));
    });
    if (nom && !explique(tete) && !TOTAL.test(simple(nom)) && etendue(tete, 1) < 4 && (tete.t || blocs[0]))
      lignes.push({ nom, blocs, l, cases, source });
  }
  // Après la dernière ligne occupée : des notes. Une ligne de chiffres au milieu des mots compte les présents.
  while (lignes[0] && !lignes.at(-1)!.blocs[0]) lignes.pop();
  const chiffree = (l: (typeof lignes)[number]) => l.blocs[0] && l.blocs.every((b) => /^[\d\s.,%]+$/.test(b.nom));
  if (nb(lignes, chiffree) * 2 < lignes.length) lignes = lignes.filter((l) => !chiffree(l));
  // Deux lignes pour la même personne : le renseignement d'à côté dit laquelle est laquelle (« Matin », « Soir »).
  const autre = cotes.find((c) => c !== qui) ?? -1;
  for (const [, memes] of grouper(lignes, (x) => x.nom))
    if (memes[1]) for (const x of memes) x.nom = [x.nom, x.l[autre]?.t].filter(Boolean).join(" · ");

  const blocs = lignes.flatMap((l) => l.blocs);
  const valeurs = lignes.flatMap((l) => l.cases.filter(plein));
  // Des nombres ou des dates dans les cases (des montants, des jours pris, des échéances) : une liste, pas un planning.
  if (!lignes[1] || !blocs[1] || nb(valeurs, parTexte) < valeurs.length * 0.4) return;
  const cles = grouper(blocs, (b) => b.cle).map(([cle, bs]) => {
    for (const b of bs) b.nom = bs[0]!.nom; // « Halles » et « halles » : la première écriture vaut pour toutes
    return { cle, nom: bs[0]!.nom, combien: bs.reduce((n, b) => n + b.duree, 0) };
  });
  if (transpose) {
    // Des jours en lignes peuvent n'être que la première colonne d'une liste : il faut les mêmes mots d'une colonne à l'autre.
    const dites = lignes.map((l) => new Set(l.blocs.map((b) => b.cle)));
    const partages = nb(blocs, (b) => nb(dites, (d) => d.has(b.cle)) > 1);
    if (partages < blocs.length * 0.4 || nb(valeurs, parTexte) < valeurs.length * 0.7) return;
  }

  const remplie = (c: number) => nb(corps, (l) => l[c]!.t);
  const gauche = Math.min(
    cotes.find((c) => remplie(c) >= remplie(qui) / 2)!,
    premiere,
  );
  const [ligne, colonne] = transpose ? [gauche, haut] : [haut, gauche];
  cles.sort((a, b) => b.combien - a.combien);
  const vue: Omit<Planning, "nom" | "feuille"> = {
    vue: "planning",
    coin: { ligne, colonne },
    jours: jours.map((j, i) => ({ ...j, source: colonnes[i]! })),
    lignes: lignes.map(({ nom, blocs, source }) => ({ nom, blocs, source })),
    transpose,
    cles,
  };
  // De plusieurs semaines empilées, on montre celle d'aujourd'hui.
  return [net(vue), Math.sqrt(lignes.length * jours.length) * (jours.some((j) => j.date === jour) ? 20 : 12)];
}

// ---------- La liste ----------

/** Ce que disent les en-têtes, en français, en anglais et en chinois. */
const MOTS = {
  contact: mots`^(tél|téléphone|mobile|portable|e?-?mail|courriel|phone)|adresse mail|电话|手机|邮箱`,
  date: mots`\b(date|jour|échéance|livraison|délai|début|fin|départ|arrivée|le|quand|due)\b|日期|时间|交期`,
  montant: mots`\b(montant|prix|tarif|total|valeur|ht|ttc|tva|coût|solde|reste|salaire|brut|net|acompte|budget|ca|pu|chiffre|débit|crédit|loyer|horaire|amount|price|cost|salary)\b|[€$£¥]|金额|价|费|款|工资`,
  part: mots`%|\b(avancement|taux(?! h)|part|remise|progress)\b|进度|率`,
  code: mots`^(n°|no\b|numéro|réf|référence|code|id\b|matricule|immat|siret|cp\b|lot\b|étage|semaine|week)|#| (no|id)$|[编单]号`,
  statut: mots`\b(statut|état|status|étape|avancement|suivi|résultat|stage|state|priorité|priority)\b|状态|进展|阶段`,
  personne: mots`(?<!coul|sect|mot|iss|port)eu(r|se)\b|commercial|technicien|^resp|^cond\b|salarié|employé|^chef|contact|^qui$|affecté|assign|owner|man(ager)?\b|driver|负责人|联系人|员工|司机|业务员|经理`,
  note: mots`observation|remarque|note|comment|备注`,
};
/** Ce qui fait un bon titre de fiche. L'ordre compte : « Chef de projet » est une personne, pas un projet. */
const TITRES = [
  MOTS.code,
  mots`salari|employ`,
  MOTS.personne,
  mots`chantier|projet|affaire|tâche|a faire|candidat|project|task|项目|任务`,
  mots`client|société|raison|entreprise|customer|company|客户|公司`,
  mots`^noms?\b|\bname|staff|姓名|名称`,
  mots`désignation|article|produit|^lib|libellé|intitulé|objet|matériel|item|product|title|nature|panne|description|产品|品名`,
  mots`fournisseur|supplier|vendor|供应商`,
];
const ETATS = mots`en cours|terminé|livré|pay|réglé|annulé|attente|a faire|validé|refus|relanc|retard|factur|signé|accept|envoyé|expédi|prépar|planifié|confirmé|clos|ouvert|^[ok]{2}$|pending|paid|ship|deliver|cancel|progress|overdue|已|未|中$|待|完成`;
/** Une case cochée (premier groupe) ou non. */
const COCHE = /^(?:(oui|o|yes|y|x|✓|✔|☑|vrai|true|ok|是|1)|non|n|no|faux|false|☐|否|0)$/;
/** Les mots qu'on ajoute, dans la langue de la page : une liste sans nom, une case cochée ou non. */
const DEFAUTS: Record<string, string> = {
  fr: "Liste,Non,Oui",
  en: "List,No,Yes",
  zh: "列表,否,是",
};
const parDefaut = (i: number) => (DEFAUTS[langue.slice(0, 2)] ?? DEFAUTS.en!).split(",")[i]!;

const style = (c?: Cellule) => (c?.gras ? "gras" : "") + (c?.fond ?? "");

/** La ligne d'en-têtes, ou les deux : la première et la dernière. [-1, -1] si le tableau commence sans en-têtes. */
function trouverEntete(g: Grille): [haut: number, bas: number] {
  const i = meilleur(g.slice(0, 40).keys(), (x) => {
    const l = g[x]!;
    const sous = g
      .slice(x + 1, x + 90)
      .filter((y) => y.some(plein))
      .slice(0, 30);
    if (nb(l, plein) < 2 || !sous[0]) return 0;
    const temps = axe(l, x)?.marques;
    let note = -1 - 2 * nb(g.slice(0, x), (y) => nb(y, plein) > nb(l, plein) * 0.6);
    l.forEach((c, j) => {
      const dessous = sous.map((y) => y[j]!).filter(plein);
      const autres = nb(dessous, (y) => y.k !== c.k);
      if (!c.t) note -= dessous.length > sous.length / 2 ? 0.7 : 0;
      else if (temps?.has(j)) note++;
      else if (!parTexte(c) || c.t[60]) {
        // Une date ou une année ne nomme une colonne que si ce qu'il y a dessous est d'une autre nature.
        const nomme = dessous.every((y) => y.k !== c.k || (c.n! > 1990 && c.n! < 2100 && Math.abs(y.n! - c.n!) > 99));
        note += dessous[0] && nomme ? 1 : -1.5;
      } else {
        note += dessous[0] ? 1 : 0.2;
        if (autres * 2 > dessous.length) note++;
        if ([...Object.values(MOTS), ...TITRES].some((r) => r.test(simple(c.t)))) note += 1.5;
        if (dessous.some((y) => y.t === c.t)) note -= 2; // répété dessous : une donnée
        if (style(c) && style(c) !== style(sous[1]?.[j])) note += 0.5;
      }
    });
    return note;
  });
  if (i === undefined) return [-1, -1];
  // Sur deux lignes : des cases fusionnées en hauteur, un groupe au-dessus (« Livraison » sur deux colonnes)…
  const [l, dessus = [], suite = []] = [g[i]!, g[i - 1], g[i + 1]];
  const haut = Math.max(...l.map((c) => etendue(c, 0)));
  if (haut > 1 && haut < 4) return [i, i + haut - 1];
  if (nb(dessus, plein) > 1 && dessus.some((c) => etendue(c, 1) > 1)) return [i - 1, i];
  // … ou un en-tête coupé en deux lignes du même style.
  const [a, b, c] = [l, suite, g[i + 2]].map((x) => style(x?.find(plein)));
  return [i, a && a === b && a !== c && suite.every((c) => parTexte(c) || !c.t) ? i + 1 : i];
}

function lireListe(grille: Grille): Essai<Liste> {
  const [haut, entete] = trouverEntete(grille);
  const g = etendre(grille, entete + 1);

  // ---- Les noms de colonnes : « Livraison » au-dessus de « Date » donne « Date livraison »
  const niveaux = (haut < 0 ? [] : grille.slice(haut, entete + 1)).map((l) => {
    const n: Cellule[] = [];
    l.forEach((c, i) => {
      for (let k = c.t ? etendue(c, 1) : 0; k--;) n[i + k] = c;
    });
    return n;
  });
  const titres = (g[0] ?? []).map((_, i) => {
    const [a, sous] = niveaux.flatMap((n) => n[i] ?? []);
    const [x, b] = [a?.t ?? "", sous?.t ?? ""];
    // « Coordonnées », au-dessus de « Adresse » et de « Ville », n'apprend rien ; « Montant », au-dessus de « HT », si.
    const seul = a && etendue(a, 1) > 1 && (b[3] || MOTS.code.test(simple(b))) && nb(niveaux.at(-1)!, (c) => c?.t === b) < 2;
    return propre(
      seul ? b : /^(date|montant|prix|nom|n°|qte|total|ville|adresse|statut)\b/.test(simple(b)) ? `${b} ${x}` : `${x} ${b}`.trim(),
      true,
    );
  });

  // ---- Les lignes : ni vides, ni totaux, ni en-têtes répétés, ni notes
  const pleines = memo((l: number) => nb(g[l]!, plein));
  const mots = memo((l: number) => g[l]!.filter(parTexte).map((c) => simple(c.t)));
  let rangs = [...g.keys()].filter((l) => l > entete && pleines(l));
  const habituel = rangs.map(pleines).sort((a, b) => a - b)[Math.floor(rangs.length * 0.75)]!;
  const bavard = mediane(rangs.map((l) => mots(l).length));
  const dense = (l: number) => pleines(l) >= habituel * 0.6;
  rangs = rangs.filter(
    (l) =>
      (mots(l)[0] || !bavard) &&
      // Une ligne de total a moins de mots que les autres : le fournisseur « Total » n'en est pas une.
      !(mots(l).some((m) => TOTAL.test(m)) && (!dense(l) || mots(l).length < Math.max(bavard, 2))) &&
      !(entete >= 0 && nb(grille[entete]!, (c) => c.t && mots(l).includes(simple(c.t))) > pleines(l) / 2),
  );
  // Une ligne à trous reste si elle porte ce que toutes portent (la colonne clef) et si elle n'a pas l'air d'une note : pas
  // trop vide, ou bien au milieu des autres et sans mise en forme.
  const clef = meilleur(titres.keys(), (i) => nb(rangs, (l) => dense(l) && g[l]![i]!.t)) ?? 0;
  const [debut, fin] = [rangs.find(dense)!, rangs.findLast(dense)!];
  const nue = (l: number) => l > debut && l < fin && !g[l]!.some((c) => c.t && (c.fusion || style(c)));
  rangs = rangs.filter((l) => dense(l) || (g[l]![clef]!.t && (pleines(l) > habituel * 0.34 || nue(l))));
  // Un autre tableau commence plus bas : une ligne de titres, après un blanc.
  const crie = (l = 0) => g[l]!.filter(plein).every(style);
  const coupe = rangs.findIndex(
    (l, i) => i > 1 && l > rangs[i - 1]! + 1 && crie(l) && !crie(rangs[0]) && mots(l).length === pleines(l) && pleines(l) > 2,
  );
  if (coupe > 0) rangs.length = coupe;
  const n = rangs.length;
  if (!n) return;

  // ---- Les colonnes : celles qui ont des données, sans les notes griffonnées ni le petit tableau d'à côté
  const remplie = (i: number) => nb(rangs, (l) => g[l]![i]!.t);
  const sources = [...titres.keys()].filter((i) => remplie(i) > (titres[i] ? 0 : n * 0.2));
  const trou = sources.findIndex(
    (s, i) =>
      i > 1 &&
      s > sources[i - 1]! + 1 &&
      sources
        .slice(i)
        .every((x) => remplie(x) < n / 2 && !(titres[x] && style(grille[entete]![x]) === style(grille[entete]![sources[0]!]))),
  );
  if (trou > 0) sources.length = trou;

  const fiches: Fiche[] = [];
  for (const l of rangs) {
    const dessus = fiches.at(-1)?.champs;
    fiches.push({
      ligne: l,
      champs: sources.map((s, i) => {
        const { fusion, ...c } = g[l]![s]!;
        return IDEM.test(c.t) ? (dessus?.[i] ?? null) : c.t ? c : null;
      }),
    });
  }

  // ---- Nom et prénom séparés : une seule colonne
  const [iNom, iPrenom] = [/^(nom|last name)$/, /^(prenoms?|first name)$/].map((r) =>
    sources.findIndex((s) => r.test(simple(titres[s]!))),
  ) as [number, number];
  if (iNom >= 0 && iPrenom >= 0) {
    sources.splice(iPrenom, 1);
    for (const { champs } of fiches) {
      const [prenom, nom] = [champs[iPrenom], champs[iNom]];
      if (prenom) champs[iNom] = { ...prenom, ...nom, t: `${prenom.t} ${propre(nom?.t ?? "", false, true)}` };
      champs.splice(iPrenom, 1);
    }
  }

  // ---- Le genre de chaque colonne, d'après ses valeurs et son nom
  const colonnes = sources.map((source, i): Colonne => {
    const xs = fiches.flatMap((f) => f.champs[i] ?? []);
    const h = simple(titres[source]!);
    // Trois cents valeurs suffisent à juger une colonne.
    const textes = xs.slice(0, 300).map((x) => simple(x.t));
    const dit = (r: RegExp) => nb(textes, (t) => r.test(t)) / textes.length;
    const part = (k: string) => nb(xs, (x) => x.k === k) / xs.length;
    const varietes = () => new Set(xs.map((x) => cle(x.t))).size;
    const devise = dit(/[€$£¥]/) > 0.5;
    // Un total ou un reste sans devise n'est de l'argent que s'il a des centimes, ou si une autre colonne en parle ; sinon, il
    // compte des jours, des heures…
    const argent = (t: string) => MOTS.montant.test(t) && !/^(total|solde|reste)\b/.test(t);
    const genre = ((): Genre => {
      if (dit(/@\w|^(\+|0[1-9])[\d\s.()-]{8,}$/) > 0.5 || MOTS.contact.test(h)) return "contact";
      if (dit(COCHE) > 0.95 && (dit(/^0$/) || !part("nombre"))) return "oui-non"; // des 1 sans aucun 0 sont des quantités
      if (part("date") > (MOTS.date.test(h) ? 0.4 : 0.6)) return "date";
      if (part("nombre") > 0.6) {
        if (dit(/%/) > 0.5 || (!devise && MOTS.part.test(h) && xs.every((x) => (x.n ?? 0) <= 100))) return "part";
        // Des heures, ou des numéros : codes postaux, postes, années… tous autant de chiffres, sans rien qui parle d'argent ni
        // de quantité.
        const numeros =
          !MOTS.montant.test(h) &&
          !/^(q|nb|km|stock|heure|surface|poids)/.test(h) &&
          textes.every((t) => /^\d{4,}$/.test(t) && t.length === textes[0]!.length);
        if (!devise && (MOTS.code.test(h) || numeros || dit(/^\d\d?[:h]/) > 0.5)) return "texte";
        return devise || argent(h) || (MOTS.montant.test(h) && (dit(/[.,]\d\d$/) > 0.5 || titres.some((t) => argent(simple(t)))))
          ? "montant"
          : "nombre";
      }
      const etats = dit(ETATS) + dit(COCHE) > 0.6 && !MOTS.note.test(h) && xs.length >= varietes() * 1.5;
      if ((etats || (MOTS.statut.test(h) && mediane(textes.map((t) => t.length)) < 25)) && varietes() < 13) return "statut";
      return MOTS.personne.test(h) ? "personne" : "texte";
    })();
    const colonne: Colonne = { nom: titres[source]!, source, genre, vide: n - xs.length };
    if (/statut|oui/.test(genre) || (/texte|personne/.test(genre) && varietes() < 16 && xs.length >= varietes() * 2)) {
      // Les variantes d'une même valeur prennent son écriture la plus soignée : avec ses accents, sans crier.
      const soin = (t: string) => (/[^\0-\x7f]/.test(t) ? 1e4 : 0) + (/\p{Ll}/u.test(t) ? 5e3 : 0);
      colonne.valeurs = grouper(xs, (x) => {
        const c = genre === "oui-non" && COCHE.exec(simple(x.t));
        return c ? (c[1] ? "1" : "0") : " " + (cle(x.t) || x.t);
      }).map(([k, cs]) => {
        // « x », « ok », VRAI : une case cochée se lit Oui, dans la langue de la page. « Partiel » reste « Partiel ».
        const coche = k[0] !== " ";
        const nom = coche ? parDefaut(1 + +k) : propre(mode(cs.map(plein), soin)!, genre === "statut", genre === "personne");
        for (const c of cs) {
          c.t = nom;
          if (coche) [c.k, c.n] = ["bool", +k];
        }
        return net({ nom, combien: cs.length, fond: mode(cs.map((c) => c.fond ?? "")) || undefined });
      });
      colonne.valeurs.sort((a, b) => b.combien - a.combien);
    }
    return colonne;
  });

  // ---- Les rôles : pour chacun, la colonne qui marque le plus de points ; les plus remplies, puis les premières, d'abord
  const choisir = (note: (c: Colonne, h: string, i: number) => number) =>
    meilleur(colonnes.keys(), (i) => note(colonnes[i]!, simple(colonnes[i]!.nom), i) * (1 - colonnes[i]!.vide / n) - i / 100);
  const cherche = (h: string) => [2, 6, undefined, 10, 9, 8, 7, 6][TITRES.findIndex((r) => r.test(h))];
  /** La part de valeurs différentes. */
  const diversite = (i: number) => new Set(fiches.map((f) => f.champs[i]?.t)).size / n;
  // Le titre est un texte ou une personne, jamais un nombre, une heure ou une date ; la première colonne s'il n'y a rien qui parle.
  const titre =
    choisir(({ genre }, h, i) => {
      const textes = fiches
        .flatMap((f) => f.champs[i] ?? [])
        .filter(parTexte)
        .map(plein);
      if (!/texte|personne/.test(genre) || textes.length < n / 2) return 0;
      const varie = diversite(i);
      const valeur = cherche(h) ?? (genre === "personne" && varie < 0.9 ? 2 : MOTS.note.test(h) ? 1 : 4);
      // Une société qui revient dix fois nomme moins bien la fiche qu'un stagiaire unique ; des codes, encore moins ; et des
      // initiales qui se répètent, pas du tout.
      const parle = nb(textes, (t) => /\p{L}{4}|\p{Ll}{2}|[\u3400-\u9fff]/u.test(t)) * 2 > n;
      return valeur * (parle ? Math.max(varie, 0.4) : varie * 0.3 - 0.1);
    }) ?? 0;
  // Une colonne « 16 » ou « Janv. » est une case du calendrier, pas un renseignement sur la fiche.
  const role = (genre: Genre, note: (h: string, i: number) => number) =>
    choisir((c, h, i) => (i !== titre && c.genre === genre && !/^\d+$/.test(h) && rang(`month ${h}`) < 0 ? note(h, i) : 0));
  const parmi = (genre: Genre, mieux?: RegExp, moins?: RegExp) => role(genre, (h) => (mieux?.test(h) ? 6 : moins?.test(h) ? 3 : 5));
  const roles = net({
    statut: parmi("statut", /statut|etat|status|状态/) ?? parmi("oui-non"),
    date: parmi("date", /echeance|livraison|prevu|prochain|next|due|deadline|deliver|交/, /naissance|embauche|relance/),
    montant:
      parmi("montant", /ttc|net|total|amount/, /^pu|unit|tva|remise|acompte|solde|dont/) ?? role("nombre", (h) => +/total|总|合计/.test(h)),
    personne: role("personne", (_, i) => 2 - diversite(i)), // qui s'en occupe revient souvent ; un contact, non
    // « Id : 3 » ou « Réglé : non » n'apprend rien sous un titre.
    sousTitre: role("texte", (h, i) =>
      MOTS.note.test(h) || nb(fiches, (f) => /.{4}|[\u3400-\u9fff]/.test(f.champs[i]?.t ?? "")) * 2 < n
        ? 0
        : MOTS.code.test(h)
          ? 5
          : (cherche(h) ?? (/poste|emploi|fonction|ville|adresse|chambre|emplacement/.test(h) ? 6 : 4)),
    ),
  });
  const personne = MOTS.personne.test(simple(colonnes[titre]!.nom));
  colonnes[titre]!.genre = "titre";
  // Sans en-tête, une colonne porte en français le nom de son genre ; dans une autre langue, la page le dira.
  const autres: Record<string, string> = { titre: "nom", texte: "détail" };
  if (langue.startsWith("fr")) for (const c of colonnes) c.nom ||= majuscule(autres[c.genre] ?? c.genre);
  for (const { champs } of fiches) if (champs[titre]?.k === "texte") champs[titre].t = propre(champs[titre].t, false, personne);

  const coin = { ligne: haut < 0 ? rangs[0]! : haut, colonne: sources[0]! };
  return [{ vue: "liste", coin, colonnes, fiches, titre, ...roles }, Math.sqrt(n * colonnes.length) * (3 + Object.keys(roles).length)];
}
