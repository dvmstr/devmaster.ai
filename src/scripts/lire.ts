/**
 * Lit un classeur sur l'appareil, sans rien envoyer : .xlsx et .xlsm (un ZIP de fichiers XML), .csv et .tsv.
 * Aucune dépendance. Tourne tel quel dans un navigateur (Safari 16.4 et plus) et dans Node.
 */

export interface Cellule {
  /** Ce qu'on lit dans Excel : « 12/03 », « 1 250,00 € », « 68 % ». Dans un nombre, les espaces sont insécables. */
  t: string;
  /** La valeur. Une date est un nombre de jours Excel (calendrier 1900, même si le fichier suit celui de 1904). */
  n?: number;
  k: "vide" | "texte" | "nombre" | "date" | "bool" | "erreur";
  fond?: string;
  encre?: string;
  gras?: boolean;
  /** Cases fusionnées : la première porte le contenu et la taille, les autres sont vides. */
  fusion?: [lignes: number, colonnes: number];
}
/** Feuilles, lignes et colonnes masquées sont écartées : on garde ce que l'utilisateur voit. */
export interface Feuille {
  nom: string;
  lignes: Cellule[][];
  largeurs: number[];
  /** Prévu, jamais posé : une feuille cachée n'est pas lue. */
  cachee?: boolean;
}
export interface Classeur {
  nom: string;
  feuilles: Feuille[];
  /** Celle de l'utilisateur, donnée à `lire` : elle tranche ce qui est ambigu (12/03, 1,250) et nomme les jours. */
  langue?: string;
}

type Raison = "format" | "protege" | "vide" | "casse" | "trop-gros";
export class Illisible extends Error {
  raison: Raison;
  constructor(raison: Raison, cause?: unknown) {
    super(raison, { cause });
    this.raison = raison;
  }
}

const MO = 2 ** 20;
const VIDE: Cellule = { t: "", k: "vide" };

/** Dans ce module, on lance la raison toute simple (`throw "format"`) ; ici, elle devient un `Illisible`. */
export async function lire(donnees: ArrayBuffer, nom: string, langue = "fr"): Promise<Classeur> {
  try {
    const octets = new Uint8Array(donnees);
    if (octets.length > 20 * MO) throw "trop-gros";
    // Un ZIP commence par « PK », puis deux petits nombres.
    const feuilles = octets[0] === 80 && octets[2]! < 9 ? await lireXlsx(octets, langue) : lireTexte(octets, nom, langue);
    if (!feuilles[0]) throw "vide";
    return { nom: nom.normalize(), feuilles, langue }; // les Mac détachent les accents des noms de fichiers
  } catch (e) {
    throw new Illisible(typeof e === "string" ? (e as Raison) : "casse", e);
  }
}

/** Le premier de ceux qui marquent le plus de points ; rien si aucun n'en marque. */
export const meilleur = <T>(xs: Iterable<T>, note: (x: T) => number): T | undefined => {
  let [mieux, record]: [T | undefined, number] = [undefined, 0];
  for (const x of xs) {
    const n = note(x);
    if (n > record) [mieux, record] = [x, n];
  }
  return mieux;
};
export const nb = <T>(xs: T[], f: (x: T) => unknown) => xs.filter(f).length;

/** Le même objet, sans ses champs indéfinis. */
export const net = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Retient chaque réponse : les mêmes dates et les mêmes mots reviennent sans cesse. */
export const memo = <C, T>(f: (cle: C) => T) => {
  const vus = new Map<C, T>();
  return (cle: C): T => {
    if (!vus.has(cle)) vus.set(cle, f(cle));
    return vus.get(cle)!;
  };
};

// ---------- Le ZIP et le XML ----------

/** Lit le répertoire central ; rend de quoi déplier le fichier dont le nom finit ainsi, aux chiffres près. "" s'il n'existe pas. */
function ouvrirZip(octets: Uint8Array<ArrayBuffer>): (nom: string) => Promise<string> {
  const vue = new DataView(octets.buffer);
  const u16 = (i: number) => vue.getUint16(i, true);
  const u32 = (i: number) => vue.getUint32(i, true);
  const fichiers: [nom: string, place: number][] = [];
  let reste = 80 * MO; // contre les bombes : au-delà, on arrête de déplier
  let fin = octets.length;
  while (u32(--fin - 21) !== 0x6054b50);
  for (let n = u16(fin - 11), i = u32(fin - 5); n--; i += 46 + u16(i + 28) + u16(i + 30) + u16(i + 32))
    fichiers.push([
      new TextDecoder()
        .decode(octets.subarray(i + 46, i + 46 + u16(i + 28)))
        .toLowerCase()
        .replaceAll("\\", "/"),
      i,
    ]);
  return async (nom) => {
    // « theme.xml » trouve xl/theme/theme1.xml ; « sheet1.xml » ne trouve que lui.
    const i = fichiers.find(([n]) => n.endsWith(nom) || n.replace(/\d/g, "").endsWith(nom))?.[1];
    if (i === undefined) return "";
    let taille = u32(i + 20);
    let place = u32(i + 42);
    if (taille > 0xfffffffe) {
      // ZIP64, courant dans les exports de logiciels Java : les vraies valeurs sont rangées à part.
      let p = i + 46 + u16(i + 28);
      while (u16(p) !== 1) p += 4 + u16(p + 2);
      taille = u32(p + 12);
      if (place > 0xfffffffe) place = u32(p + 20);
    }
    place += 30 + u16(place + 26) + u16(place + 28);
    const flux = new Blob([octets.subarray(place, place + taille)]).stream();
    const lecteur = (u16(i + 10) ? flux.pipeThrough(new DecompressionStream("deflate-raw")) : flux).getReader();
    const decodeur = new TextDecoder();
    for (let texte = ""; ;) {
      const { done, value } = await lecteur.read();
      if (done && texte.includes("<!DOCTYPE")) throw i; // Excel n'en écrit jamais : c'est un piège à entités
      if (done) return texte;
      if ((reste -= value.length) < 0) throw "trop-gros";
      texte += decodeur.decode(value, { stream: true });
    }
  };
}

type Attributs = Record<string, string>;

const ENTITES: Attributs = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** Seules comptent les entités du XML et les codes de caractères ; une autre reste telle quelle : rien ne se déplie. */
const clair = (t: string) =>
  t.includes("&")
    ? t.replace(/&(#x?)?(\w+);/g, (tout, code, x) => (code ? String.fromCodePoint(+((code[1] ? "0x" : "") + x)) : (ENTITES[x] ?? tout)))
    : t;

/**
 * Lit un XML d'un trait : chaque balise ouvrante dont le nom, sans préfixe, est dans `lecteurs` appelle sa fonction avec ses
 * attributs et le texte qui la suit. Fermetures, commentaires et consignes sont sautés.
 */
function parcourir(xml: string, lecteurs: Record<string, ((a: Attributs, texte: string) => void) | undefined>) {
  const balises = /<(?:\w+:)?(\w+)([^<>]*)>(?:<!\[CDATA\[)?([^<]*)/g;
  const attributs = /(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (let m, p; (m = balises.exec(xml));) {
    const lecteur = lecteurs[m[1]!];
    if (!lecteur) continue;
    const a: Attributs = {};
    while ((p = attributs.exec(m[2]!))) a[p[1]!] = clair(p[2] ?? p[3]!);
    lecteur(a, clair(m[3]!.replace("]]>", "")));
  }
}

// ---------- Le classeur ----------

const oui = (v = "") => /^(1|true)$/.test(v);

async function lireXlsx(octets: Uint8Array<ArrayBuffer>, langue: string): Promise<Feuille[]> {
  const deplier = ouvrirZip(octets);
  const [classeur, liens, xmlMots, xmlStyles, xmlTheme] = await Promise.all(
    ["workbook.xml", "workbook.xml.rels", "sharedstrings.xml", "styles.xml", "theme.xml"].map(deplier),
  );
  if (!classeur) throw "format"; // .ods, .numbers, .docx, .xlsb…

  const cibles: Attributs = {};
  parcourir(liens!, { Relationship: (a) => (cibles[a.Id!] = a.Target!.toLowerCase().replace(/^\//, "")) });
  let ecart = 0; // le calendrier de 1904, celui des vieux Mac, commence 1 462 jours plus tard
  const feuilles: Attributs[] = [];
  parcourir(classeur, { workbookPr: (a) => (ecart = oui(a.date1904) ? 1462 : 0), sheet: (a) => feuilles.push(a) });

  // Les textes partagés : le texte riche est recollé ; la prononciation (rPh), toujours à la fin, est écartée.
  const mots: string[] = [];
  let muet = false;
  parcourir(xmlMots!, {
    si: () => (muet = !mots.push("")),
    rPh: () => (muet = true),
    t: (_, t) => (mots[mots.length - 1] += muet ? "" : t),
  });
  const styles = lireStyles(xmlStyles!, xmlTheme!, langue);

  // Les feuilles visibles : la première qui n'est pas vide est toujours lue, les suivantes tant que leur XML reste léger.
  const lues: Feuille[] = [];
  let poids = 0;
  for (const a of feuilles) {
    if (/hidden/i.test(a.state!) || (lues[0] && poids > 4 * MO)) continue;
    const xml = await deplier(cibles[a.id!]!);
    if (!/<([\w:]*sheet)\b[^]*<\/\1>/.test(xml)) throw a; // absente ou coupée : mieux vaut le dire que montrer une moitié
    poids += xml.length;
    const f = lireFeuille(xml, a.name ?? "", mots, styles, ecart, langue);
    if (f) lues.push(f);
  }
  return lues;
}

/** « B12 » → [11, 1] : ligne et colonne, à partir de 0. */
function adresse(ref: string): [ligne: number, colonne: number] {
  let c = 0;
  let i = 0;
  for (let code; (code = ref.charCodeAt(i)) > 64; i++) c = c * 26 + (code & 31);
  return [+ref.slice(i) - 1, c - 1];
}

/** #REF!, #N/A, #NOM?, et les ##### d'une colonne trop étroite. */
const ERREUR = /^#(N\/A|#+|[A-Z/0]+[!?])$/;

function lireFeuille(xml: string, nom: string, mots: string[], styles: Style[], ecart: number, langue: string): Feuille | undefined {
  const cases: Cellule[][] = [];
  const cachees: boolean[] = [];
  const tailles: number[] = [];
  const fusions: number[][] = [];
  let [l, c, bas, droite, valeur] = [-1, -1, -1, -1, ""];
  let a: Attributs = {};
  const ajouter = (_: unknown, t: string) => (valeur += t);
  /** Range la case en cours : rien ne dit qu'elle est finie, sinon le début de la suivante. */
  const ranger = () => {
    const { aspect, date, ecrire } = styles[+a.s! || 0] ?? SANS_STYLE;
    let k: Cellule["k"] = "texte";
    let n: number | undefined;
    let t = valeur;
    if (a.t === "s")
      t = mots[parseInt(t)] ?? ""; // parfois sans numéro : la case est vide
    else if (t && a.t === "b") {
      k = "bool";
      n = +oui(t);
      t = (langue.startsWith("fr") ? ["FAUX", "VRAI"] : ["FALSE", "TRUE"])[n]!;
    } else if (t && (a.t ?? "n") === "n" && isFinite(+t)) {
      n = +t + (date ? ecart : 0);
      k = date ? "date" : "nombre";
      t = ecrire(n);
    }
    t = t.replace(/_x000D_|\r/g, "").trim();
    if ((t || aspect.fond) && l < 1e5 && c < 1e3) {
      const x: Cellule = { t, k: !t ? "vide" : ERREUR.test(t) ? "erreur" : k, ...aspect };
      if (t && n !== undefined) x.n = n;
      (cases[l] ??= [])[c] = x;
      if (t && !cachees[l] && tailles[c] !== 0) {
        bas = Math.max(bas, l);
        droite = Math.max(droite, c);
      }
    }
    valeur = "";
    a = {};
  };

  parcourir(xml, {
    col(b) {
      for (let i = +b.min! - 1; i < +b.max! && i < 1e3; i++) tailles[i] = oui(b.hidden) ? 0 : +b.width!;
    },
    row(b) {
      ranger();
      l = b.r ? +b.r - 1 : l + 1;
      c = -1;
      cachees[l] = oui(b.hidden);
    },
    c(b) {
      ranger();
      c = b.r ? adresse(b.r)[1] : c + 1;
      a = b;
    },
    v: ajouter,
    t: ajouter,
    mergeCell: (b) => fusions.push(b.ref!.split(":").flatMap(adresse)),
  });
  ranger();
  if (bas < 0) return;

  const lignes = [...Array(bas + 1).keys()].filter((i) => !cachees[i]);
  const colonnes = [...Array(Math.min(droite + 1, (8e6 / (bas + 1)) | 0)).keys()].filter((i) => tailles[i] !== 0);
  // Au-delà de cent millions de comparaisons, on laisse les dernières fusions.
  for (const [l1, c1, l2 = l1, c2 = c1] of fusions.slice(0, 1e8 / (bas + 1)) as [number, number, number?, number?][]) {
    const x = cases[l1]?.[c1];
    const [i, j] = [lignes.filter((i) => i >= l1 && i <= l2), colonnes.filter((j) => j >= c1 && j <= c2)];
    for (const p of i) for (const q of j) (cases[p] ??= [])[q] = { ...cases[p][q], ...VIDE };
    if (i[0]! + j[0]! >= 0) cases[i[0]!]![j[0]!] = { ...VIDE, ...x, fusion: [i.length, j.length] };
  }
  return { nom, lignes: lignes.map((i) => colonnes.map((j) => cases[i]?.[j] ?? VIDE)), largeurs: colonnes.map((j) => tailles[j] || 10.7) }; // la largeur ordinaire d'un Excel français
}

// ---------- Les styles ----------

interface Style {
  aspect: Pick<Cellule, "fond" | "encre" | "gras">;
  date?: boolean;
  ecrire(n: number): string;
}
const SANS_STYLE: Style = { aspect: {}, ecrire: String };

/** La palette d'origine d'Excel, à partir de la couleur 8 : deux signes par couleur, trois rangs dans TONS, en base 9. */
const PALETTE = "00cnb91905cibe1edi1i06f0do1ohpf67n72cmae4kcx0ma506beci1edodi1o0515aeadcl7wc49wcc2w3d7rc9c0br53k80b32092i70722l2j";
const TONS = "00336699ccff80c096";

function lireStyles(xml: string, xmlTheme: string, langue: string): Style[] {
  const theme: string[] = [];
  parcourir(xmlTheme, { sysClr: (a) => theme.push(a.lastClr!), srgbClr: (a) => theme.push(a.val!) });

  type Aspect = { gras?: boolean; couleur?: Attributs };
  const codes: Attributs = {};
  const polices: Aspect[] = [];
  const fonds: Aspect[] = [];
  let formes: Attributs[] = [];
  let x: Aspect = {}; // la police ou le fond en cours
  const couleur = (a: Attributs) => (x.couleur ??= a);
  parcourir(xml, {
    numFmt: (a) => (codes[a.numFmtId!] = a.formatCode!),
    font: () => polices.push((x = {})),
    b: (a) => (x.gras = a.val !== "0" || undefined),
    color: couleur,
    fill: () => fonds.push((x = {})),
    patternFill: (a) => a.patternType === "none" && couleur({}),
    fgColor: couleur,
    bgColor: couleur,
    borders: () => (x = {}),
    cellXfs: () => (formes = []),
    xf: (a) => formes.push(a),
  });
  // Les huit premières couleurs reviennent deux fois.
  const base = PALETTE.match(/../g)!.map((x) =>
    parseInt(x, 36)
      .toString(9)
      .padStart(3, "0")
      .replace(/./g, (r) => TONS.substr(+r * 2, 2)),
  );
  const palette = [...base.slice(0, 8), ...base];

  /** Une couleur en « #rrggbb » ; rien si c'est `neutre`, la couleur ordinaire. */
  const hexa = (a: Attributs = {}, neutre: string) => {
    const i = +a.theme!;
    const c = (a.rgb ?? theme[i < 4 ? i ^ 1 : i] ?? palette[+a.indexed!])?.slice(-6).match(/../g); // Excel numérote le clair avant le foncé
    if (!c) return;
    const rvb = c.map((v) => parseInt(v, 16) / 255);
    // La teinte éclaircit ou assombrit sans changer la couleur : seule la luminosité bouge.
    const teinte = +a.tint! || 0;
    const l = (Math.min(...rvb) + Math.max(...rvb)) / 2;
    const m = teinte < 0 ? l * (1 + teinte) : l + (1 - l) * teinte;
    const k = (1 - Math.abs(2 * m - 1)) / (1 - Math.abs(2 * l - 1));
    const rendu =
      "#" +
      rvb
        .map((v) =>
          Math.round((m + ((v - l) * k || 0)) * 255 + 256)
            .toString(16)
            .slice(1),
        )
        .join("");
    return rendu === neutre ? undefined : rendu;
  };
  const format = memo((id: string) => preparer(codes[id] ?? standard(+id), langue));
  return formes.map((a) => {
    const police = polices[+a.fontId!];
    const aspect = { fond: hexa(fonds[+a.fillId!]?.couleur, "#ffffff"), encre: hexa(police?.couleur, "#000000"), gras: police?.gras };
    return { ...format(a.numFmtId!), aspect: net(aspect) };
  });
}

// ---------- Les formats de nombre ----------

/** Les mois, ou les jours à partir du lundi, d'une langue : « fr month long ». */
export const noms = memo((cle: string) => {
  const [langue, quoi, style] = cle.split(" ");
  const f = new Intl.DateTimeFormat(langue, { [quoi!]: style, timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, i) => f.format(Date.UTC(2001, quoi === "month" ? i : 0, i + 1)));
});

/** Les formats courants : le fichier n'en donne que le numéro. « § » : la date du pays, courte ; « §§ » : en toutes lettres. */
const standard = (id: number) =>
  "|0|0.00|#,##0|#,##0.00|||||0%|0.00%||||§|d-mmm-yy|d-mmm|mmm-yy|hh:mm|hh:mm:ss|hh:mm|hh:mm:ss|§ hh:mm|||||||||yyyy年m月d日||||||||||||||mm:ss|[h]:mm:ss|mm:ss||||||||||yyyy年m月|m月d日".split(
    "|",
  )[id] || "General";

/** Déplace des caractères vers une zone à l'abri, où ils ne sont plus lus comme des codes de format ; et retour. */
const bascule = (t: string, motif: RegExp) => t.replace(motif, (c) => String.fromCharCode(c.charCodeAt(0) ^ 0xe000));

/** Prépare un format d'Excel : ce qu'il écrit pour une valeur, et s'il s'agit d'un jour. */
function preparer(code: string, langue: string): Pick<Style, "date" | "ecrire"> {
  if (/\$-(F800|x-sysdate)/i.test(code)) code = "§§";
  const sections = code
    .replace(/"([^"]*)"|\\(.)|_.|\*.|\[\$([^\]-]*).*?]|\[(?![hms]+]).*?]| ?AM\/PM/gi, (j, cite, echappe, symbole) =>
      j[0] === "_" ? " " : bascule(cite ?? echappe ?? symbole ?? "", /[!-~]/g),
    )
    .split(";");
  const ecrits = sections.map((s) => (/[ymdhs§]/i.test(s) ? ecrireDate : ecrireNombre)(s, langue));
  return {
    date: /[yd§]|^[^hs]*m[^hs]*$/i.test(sections[0]!),
    ecrire(n) {
      const i = n < 0 && ecrits[1] ? 1 : n === 0 && ecrits[2] ? 2 : 0;
      return bascule((n < 0 && !i ? "-" : "") + ecrits[i]!(Math.abs(n)), /[\ue000-\ue0ff]/g);
    },
  };
}

function ecrireDate(section: string, langue: string) {
  const [courte, longue] = ([undefined, "full"] as const).map(
    (dateStyle) => new Intl.DateTimeFormat(langue, { dateStyle, timeZone: "UTC" }),
  );
  return memo((n: number) => {
    if (n > 3e6) return "###"; // trop loin pour être une date : comme Excel, on ne l'écrit pas
    // Excel croit que 1900 était bissextile : ses soixante premiers jours sont décalés.
    const d = new Date(Math.round((n + +(n < 60) - 25569) * 86400) * 1000);
    const [an, mois, jour, h, min, s] = d.toISOString().split(/\D/) as [string, string, string, string, string, string];
    let avant = "";
    return section.replace(/\[?([ymdhs])\1*]?|a{3,4}|§+/gi, (j, _, i: number) => {
      const l = j.length;
      if (j[0] === "§") return (l > 1 ? longue : courte)!.format(d);
      const x = j.replace("[", "")[0]!.toLowerCase();
      // « m » dit les minutes après une heure ou avant des secondes, le mois sinon.
      const minutes = avant === "h" || /^[^a-z]*s/i.test(section.slice(i + l));
      avant = x;
      if (j[0] === "[") return String(Math.floor(n * (x === "h" ? 24 : 1440) + 1e-6)); // une durée : « 37:30 »
      if (l > 2 && x !== "y")
        return noms(`${langue} ${x === "m" ? "month" : "weekday"} ${l > 3 ? "long" : "short"}`)[
          x === "m" ? +mois - 1 : Math.floor(n + 5) % 7
        ]!;
      const v = { y: l > 2 ? an : an.slice(2), m: minutes ? min : mois, d: jour, h, s }[x as "y"];
      return String(+v).padStart(l, "0");
    });
  });
}

function ecrireNombre(section: string, langue: string): (n: number) => string {
  const pourcent = section.includes("%");
  section = section
    .replace(/\?/g, "")
    .replace("# ##0", "#,##0")
    .replace(/\s*%/, langue.startsWith("fr") ? "\u202f%" : "%")
    .trim()
    .replace(/ +/g, "\u00a0");
  const [motif, entiers = "", decimales = "", milliers = ""] = /([0#](?:[0#,]*[0#])?)(?:\.([0#]*))?(,*)|General|@/i.exec(section) ?? [];
  if (/[0#][^0#.,]+[0#]/.test(section))
    // « 0# ## ## ## ## » : les chiffres se posent un à un, le premier emplacement prend ceux qui dépassent.
    return (n) => {
      const places = section.match(/[0#]/g)!.length;
      const chiffres = [...n.toFixed().padStart(places, "0")];
      chiffres.unshift(chiffres.splice(0, chiffres.length - places + 1).join(""));
      return section.replace(/[0#]/g, () => chiffres.shift()!);
    };
  const zeros = (t: string) => t.split("0").length - 1;
  const f = new Intl.NumberFormat(langue, {
    minimumIntegerDigits: zeros(entiers) || 1,
    minimumFractionDigits: zeros(decimales),
    maximumFractionDigits: entiers ? decimales.length : 6,
    useGrouping: entiers.includes(","),
  });
  // Un soupçon de plus, pour arrondir comme Excel : 1,005 devient 1,01, pas 1,00.
  const facteur = ((pourcent ? 100 : 1) / 1e3 ** milliers.length) * (1 + 1e-15);
  return (n) => (motif ? section.replace(motif, () => (n || /0|^$/.test(entiers) ? f.format(n * facteur) : "")) : section);
}

// ---------- Le texte (CSV) ----------

function lireTexte(octets: Uint8Array<ArrayBuffer>, nom: string, langue: string): Feuille[] {
  const decoder = (codage: string, fatal?: boolean) => new TextDecoder(codage, { fatal }).decode(octets);
  const [a, b] = octets;
  // Un ancien .xls, ou un .xlsx protégé par mot de passe : Office range les deux dans la même boîte.
  if (a === 0xd0 && b === 0xcf) throw decoder("utf-16le").includes("EncryptedPackage") ? "protege" : "format";
  let texte: string;
  try {
    texte = decoder(a === 255 || b === 0 ? "utf-16le" : a === 254 || a === 0 ? "utf-16be" : "utf-8", true);
  } catch {
    // Pas de l'UTF-8 : du chinois (GBK) si les octets hauts vont par deux, sinon du Windows d'ici, où un accent est seul.
    texte = decoder("windows-1252");
    const hauts = texte.match(/[^\0-\x7f]+/g)!;
    if (nb(hauts, (x) => x[1]) * 2 > hauts.length) texte = decoder("gb18030");
  }
  if (/[\0-\x08\x0e-\x1a]|^\s*[<%{]/.test(texte)) throw "format";

  // Le séparateur : celui qui découpe le plus de lignes en un même nombre de champs.
  const note = (s: string) => {
    const n = decouper(texte.slice(0, 2e4), s).map((l) => l.length - 1);
    return nb(n, (x) => x && x === mediane(n));
  };
  const table = decouper(texte, meilleur([";", "\t", ",", "|"], note) ?? ";");
  table.length = table.findLastIndex((l) => l.some(Boolean)) + 1;
  if (!table[0]) return [];
  const largeurs: number[] = [];
  for (const l of table) l.forEach((t, i) => (largeurs[i] = Math.min(60, Math.max(largeurs[i] ?? 8, t.length))));
  const mois = moisDabord(texte, langue);
  const lignes = table.map((l) =>
    largeurs.map((_, i): Cellule => {
      const t = l[i];
      return t
        ? { t, ...(ERREUR.test(t) ? { k: "erreur" } : (deviner(t, aujourdhuiExcel(), mois, !langue.startsWith("fr")) ?? { k: "texte" })) }
        : VIDE;
    }),
  );
  return [{ nom: nom.replace(/\.\w+$/, ""), lignes, largeurs }];
}

/** Découpe un CSV : guillemets doublés, retours à la ligne dans un champ. Un guillemet jamais refermé reste du texte. */
function decouper(texte: string, s: string): string[][] {
  const table: string[][] = [[]];
  for (const [, cite, reste, fin] of texte.matchAll(new RegExp(`(?:"([^"]*(?:""[^"]*)*)")?([^${s}\r\n]*)([${s}]|\r?\n|\r|$)`, "g"))) {
    table.at(-1)!.push(((cite?.replaceAll('""', '"') ?? "") + reste).trim());
    if (fin !== s) table.push([]);
  }
  return table;
}

// ---------- Les valeurs écrites en toutes lettres ----------

export const mediane = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1] ?? 0;

/** Sans accent ni majuscule. */
export const simple = (t: string) => (/[^\0-\x7f]/.test(t) ? t.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : t).toLowerCase();

/** Le numéro d'un jour, comme Excel le compte ; NaN s'il n'existe pas, comme le 31 juin. */
export const jourExcel = (annee: number, mois: number, jour: number) => {
  const n = Date.UTC(annee, mois, jour);
  return new Date(n).getUTCMonth() === mois ? n / 864e5 + 25569 : NaN;
};
export const aujourdhuiExcel = () => Math.floor((Date.now() / 6e4 - new Date().getTimezoneOffset()) / 1440) + 25569;

const calendrier = memo((quoi: string) =>
  ["fr", "en", "zh"].flatMap((l) => noms(`${l} ${quoi} long`).slice(0, quoi === "month" ? 12 : 7)).map(simple),
);
/** Le rang d'un mois (« month mars » : 2) ou d'un jour (« weekday lundi » : 0), même abrégé, dans nos trois langues ; ou -1. */
export const rang = memo((cle: string) => {
  const [quoi, mot = ""] = simple(cle)
    .replace(/ (周|礼拜)/, " 星期")
    .split(/[ .]/);
  const n = quoi === "month" ? 12 : 7;
  const i = mot[n > 7 ? 2 : 1] ? calendrier(quoi!).findIndex((x) => x.startsWith(mot)) : -1;
  return i < 0 ? i : i % n;
});

/** Les dates sont-elles écrites à l'américaine, le mois d'abord ? Un nombre au-dessus de 12 le dit ; sinon, la langue. */
export function moisDabord(texte: string, langue: string) {
  for (const [, a, b] of texte.matchAll(/\b(\d\d?)[/.-](\d\d?)[/.-](?:\d{4}|\d\d)\b/g)) if (+a! > 12 !== +b! > 12) return +b! > 12;
  return langue.startsWith("en");
}

/** Un nombre, un montant, une part ou une date écrits en texte : ce qu'Excel aurait compris. */
export function deviner(t: string, aujourdhui: number, mois: boolean, anglais: boolean): { k: "nombre" | "date"; n: number } | undefined {
  if (!/\d/.test(t) || t.length > 40) return;

  const [, moins, corps, unite] = /^([-(]?)[+€$£¥\s]*(\d[\d\s.,'’]*?)((?:[\s%€$£¥元)]|eur|chf|ht|ttc)*)$/i.exec(t) ?? [];
  if (corps) {
    // Le dernier signe sépare les décimales, sauf s'il revient (1.250.000) ou si l'anglais y met des milliers (1,250).
    const signes = corps.replace(/[^.,]/g, "");
    const signe = signes.at(-1);
    const coupe = !signe || (signes[1] ? signes[0] === signe : anglais && /,\d{3}$/.test(corps)) ? corps.length : corps.lastIndexOf(signe);
    const entier = corps.slice(0, coupe);
    const n = ((moins ? -1 : 1) * +`${entier.replace(/\D/g, "")}.${corps.slice(coupe + 1)}`) / (unite!.includes("%") ? 100 : 1);
    // Un zéro devant ou trop de chiffres : un téléphone, un code postal, un SIRET ; pas un nombre.
    if (/^(0|[1-9]\d{0,11}|[1-9]\d?\d?([\s.,'’]\d{3})+)$/.test(entier) && n === n) return { k: "nombre", n };
  }

  // Jour, mois, année, et peut-être l'heure ; le mois parfois en lettres. « 1er mars », « March 12, 2026 », « 12.03.26 08:30 ».
  const x =
    /^(?:([a-z]+)\.?,? (?=\d))?(\d+|[a-z]+)[^\da-z]+(\d+|[a-z]+)(?:[^\da-z:]+(\d{1,4}))?日?(?:[ t]+(?:a )?(\d\d?)[h:](\d\d)?.*)?$/.exec(
      simple(t).replace(/(\d)(er|st|nd|rd|th)\b/, "$1"),
    );
  if (!x) return;
  let [, avant, j, m, a, h = 0, min = 0] = x as unknown as [string, string, string | undefined, string, string?, string?, string?];
  if (avant && +m > 99) [m, a] = [avant, m]; // « March 12, 2026 » ; sinon, « jeudi » ne dit rien de plus
  if (/[a-z]/.test(j!)) [j, m, a] = a ? [m, j!, a] : ["1", j!, m];
  else if (j![3]) [j, a] = [a, j];
  else if (t.includes("月")) [j, m] = [m, j!];
  else if (+m) {
    if (!a && !/\d\/\d\d/.test(t)) return; // « 1/5 » est une note, pas une date
    if (mois ? +m < 32 && +j! < 13 : +m > 12) [j, m] = [m, j!];
  }
  if (a && a.length % 2) return;
  const rangMois = +m ? +m - 1 : rang(`month ${m}`);
  // Sans année, la date la plus proche d'aujourd'hui.
  const base = new Date((aujourdhui - 25569) * 864e5).getUTCFullYear();
  const jours = (a ? [+a + (a[2] ? 0 : 2000)] : [base, base - 1, base + 1]).map((x) => jourExcel(x, rangMois, +j!));
  const n = meilleur(jours, (x) => 1 / (1 + Math.abs(x - aujourdhui)));
  return n ? { k: "date", n: n + (+h + +min / 60) / 24 } : undefined;
}
