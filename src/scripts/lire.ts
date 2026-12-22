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
/** Les lignes et les colonnes masquées sont retirées : on garde ce que l'utilisateur voit. */
export interface Feuille {
  nom: string;
  lignes: Cellule[][];
  largeurs: number[];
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
    return { nom, feuilles, langue };
  } catch (e) {
    throw new Illisible(typeof e === "string" ? (e as Raison) : "casse", e);
  }
}

/** Retient chaque réponse : les mêmes dates et les mêmes mots reviennent sans cesse. */
export const memo = <C, T>(f: (cle: C) => T) => {
  const vus = new Map<C, T>();
  return (cle: C): T => {
    if (!vus.has(cle)) vus.set(cle, f(cle));
    return vus.get(cle)!;
  };
};

// ---------- Le ZIP et le XML ----------

/** Lit le répertoire central ; rend les noms des fichiers, en minuscules, et de quoi en déplier un. */
function ouvrirZip(octets: Uint8Array<ArrayBuffer>): [noms: string[], deplier: (nom?: string) => Promise<string>] {
  const vue = new DataView(octets.buffer);
  const u16 = (i: number) => vue.getUint16(i, true);
  const u32 = (i: number) => vue.getUint32(i, true);
  const fichiers = new Map<string | undefined, number>();
  let reste = 80 * MO; // contre les bombes : au-delà, on arrête de déplier
  let fin = octets.length;
  while (u32(--fin - 21) !== 0x6054b50);
  for (let n = u16(fin - 11), i = u32(fin - 5); n--; i += 46 + u16(i + 28) + u16(i + 30) + u16(i + 32))
    fichiers.set(new TextDecoder().decode(octets.subarray(i + 46, i + 46 + u16(i + 28))).toLowerCase().replaceAll("\\", "/"), i);
  return [
    [...fichiers.keys()] as string[],
    async (nom) => {
      const i = fichiers.get(nom)!;
      let taille = u32(i + 20);
      let place = u32(i + 42);
      if (u16(i + 8) & 1) throw "protege";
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
      for (let texte = ""; ; ) {
        const { done, value } = await lecteur.read();
        if (done) return texte;
        if ((reste -= value.length) < 0) throw "trop-gros";
        texte += decodeur.decode(value, { stream: true });
      }
    },
  ];
}

type Attributs = Record<string, string>;

const ENTITES: Attributs = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** Seules comptent les entités du XML et les codes de caractères ; une autre reste telle quelle : rien ne se déplie. */
const clair = (t: string) =>
  t.includes("&") ? t.replace(/&(#x?)?(\w+);/g, (tout, code, x) => (code ? String.fromCodePoint(+((code[1] ? "0x" : "") + x)) : (ENTITES[x] ?? tout))) : t;

/**
 * Lit un XML d'un trait : chaque balise ouvrante dont le nom, sans préfixe, est dans `lecteurs` appelle sa fonction avec ses
 * attributs et le texte qui la suit. Fermetures, commentaires et consignes sont sautés.
 */
function parcourir(xml: string, lecteurs: Record<string, ((a: Attributs, texte: string) => void) | undefined>) {
  xml = xml.replace(/<!\[CDATA\[(.*?)]]>/gs, (_, t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
  const balises = /<(?:\w+:)?(\w+)([^<>]*)>([^<]*)/g;
  const attributs = /(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (let m, p; (m = balises.exec(xml)); ) {
    const lecteur = lecteurs[m[1]!];
    if (!lecteur) continue;
    const a: Attributs = {};
    while ((p = attributs.exec(m[2]!))) a[p[1]!] = clair(p[2] ?? p[3]!);
    lecteur(a, clair(m[3]!));
  }
}

// ---------- Le classeur ----------

const oui = (v?: string) => v === "1" || v === "true";

async function lireXlsx(octets: Uint8Array<ArrayBuffer>, langue: string): Promise<Feuille[]> {
  const [noms, deplier] = ouvrirZip(octets);
  const [classeur, liens, xmlMots, xmlStyles, xmlTheme] = await Promise.all(
    ["workbook.xml", "workbook.xml.rels", "sharedstrings.xml", "styles.xml", "theme.xml"].map((f) => {
      const nom = noms.find((n) => n.replace(/\d+/g, "").endsWith(f)); // theme1.xml, parfois workbook2.xml
      return nom ? deplier(nom) : "";
    }),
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

  // Les feuilles visibles d'abord ; les cachées seulement s'il n'y a rien d'autre. La première qui n'est pas vide est toujours
  // lue, les suivantes tant que leur XML reste léger.
  const lues: Feuille[] = [];
  let poids = 0;
  const cachee = (a: Attributs) => /h/.test(a.state!); // hidden, veryHidden ; mais pas visible
  for (const a of [...feuilles.filter((a) => !cachee(a)), ...feuilles.filter(cachee)]) {
    if (lues[0] && (cachee(a) || poids > 4 * MO)) break;
    const xml = await deplier(noms.find((n) => n.endsWith(cibles[a.id!]!)));
    poids += xml.length;
    const f = lireFeuille(xml, a.name!, mots, styles, ecart, langue);
    if (f && cachee(a)) f.cachee = true;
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
  let [l, c, bas, droite, defaut, valeur] = [-1, -1, -1, -1, 10.7, ""];
  let a: Attributs = {};
  const ajouter = (_: unknown, t: string) => (valeur += t);
  /** Range la case en cours : rien ne dit qu'elle est finie, sinon le début de la suivante. */
  const ranger = () => {
    const { aspect, date, ecrire } = styles[+a.s! || 0] ?? SANS_STYLE;
    let k: Cellule["k"] = "texte";
    let n: number | undefined;
    let t = valeur;
    if (a.t === "s") t = mots[+t] ?? "";
    else if (a.t === "b") [k, n, t] = ["bool", +t, (langue.startsWith("fr") ? ["FAUX", "VRAI"] : ["FALSE", "TRUE"])[+t]!];
    else if (t && (a.t ?? "n") === "n") {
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
    sheetFormatPr: (b) => (defaut = +b.defaultColWidth! || defaut),
    col(b) {
      for (let i = +b.min! - 1; i < +b.max! && i < 1e3; i++) tailles[i] = oui(b.hidden) ? 0 : +b.width! || defaut;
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

  const visibles = (n: number, cachee: (i: number) => unknown) => Array.from({ length: n }, (_, i) => i).filter((i) => !cachee(i));
  const lignes = visibles(bas + 1, (i) => cachees[i]);
  const colonnes = visibles(Math.min(droite + 1, 8e6 / bas), (i) => tailles[i] === 0);
  let budget = 1e8;
  for (const [l1, c1, l2 = l1, c2 = c1] of fusions as [number, number, number?, number?][]) {
    const x = cases[l1]?.[c1];
    const [i, j] = [lignes.filter((i) => i >= l1 && i <= l2), colonnes.filter((j) => j >= c1 && j <= c2)];
    if ((budget -= lignes.length + i.length * j.length * 9) < 0) break;
    for (const p of i) for (const q of j) (cases[p] ??= [])[q] = cases[p][q]?.fond ? { ...VIDE, fond: cases[p][q].fond } : VIDE;
    if (i[0]! + j[0]! >= 0) cases[i[0]!]![j[0]!] = { ...VIDE, ...x, fusion: [i.length, j.length] };
  }
  return { nom, lignes: lignes.map((i) => colonnes.map((j) => cases[i]?.[j] ?? VIDE)), largeurs: colonnes.map((j) => tailles[j] ?? defaut) };
}

// ---------- Les styles ----------

interface Style {
  aspect: Pick<Cellule, "fond" | "encre" | "gras">;
  date?: boolean;
  ecrire(n: number): string;
}
const SANS_STYLE: Style = { aspect: {}, ecrire: String };

/** La palette d'origine d'Excel, à partir de la couleur 8 : un signe par composante, « 8 » vaut 80, « g » c0 et « h » 96. */
const PALETTE =
  "000ffff000f000fff0f0f0ff800080008880808088ggg88899f936ffccff606f8806cccf008f0fff00ff80880008800f0cfcffcfcff99cff9cc9ffc936f3cc9c0fc0f90f60669hhh036396030330930936339333";

function lireStyles(xml: string, xmlTheme: string, langue: string): Style[] {
  const theme: string[] = [];
  parcourir(xmlTheme, { sysClr: (a) => theme.push(a.lastClr!), srgbClr: (a) => theme.push(a.val!) });

  type Aspect = { gras?: boolean; couleur?: Attributs };
  const codes: Attributs = {};
  const polices: Aspect[] = [];
  const fonds: Aspect[] = [];
  let palette: string[] = [];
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
    rgbColor: (a) => palette.push(a.rgb!),
  });
  if (!palette[0]) {
    const base = PALETTE.replace(/./g, (s) => ({ 8: "80", g: "c0", h: "96" })[s] ?? s + s).match(/.{6}/g)!;
    palette = [...base.slice(0, 8), ...base];
  }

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
    const rendu = "#" + rvb.map((v) => Math.round((m + ((v - l) * k || 0)) * 255 + 256).toString(16).slice(1)).join("");
    return rendu === neutre ? undefined : rendu;
  };
  const format = memo((id: string) => preparer(codes[id] ?? standard(+id), langue));
  return formes.map((a) => {
    const police = polices[+a.fontId!];
    const aspect = { fond: hexa(fonds[+a.fillId!]?.couleur, "#ffffff"), encre: hexa(police?.couleur, "#000000"), gras: police?.gras };
    return { ...format(a.numFmtId!), aspect: JSON.parse(JSON.stringify(aspect)) }; // sans les champs indéfinis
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
  "|0|0.00|#,##0|#,##0.00|||||0%|0.00%||||§|d-mmm-yy|d-mmm|mmm-yy|h:mm AM/PM|h:mm:ss AM/PM|hh:mm|hh:mm:ss|§ hh:mm|||||||||yyyy年m月d日||||||#,##0|#,##0|#,##0.00|#,##0.00|#,##0|#,##0|#,##0.00|#,##0.00|mm:ss|[h]:mm:ss|mm:ss||||||||||yyyy年m月|m月d日"
    .split("|")[id] || "General";

/** Déplace des caractères vers une zone à l'abri, où ils ne sont plus lus comme des codes de format ; et retour. */
const bascule = (t: string, motif: RegExp) => t.replace(motif, (c) => String.fromCharCode(c.charCodeAt(0) ^ 0xe000));

/** Prépare un format d'Excel : ce qu'il écrit pour une valeur, et s'il s'agit d'un jour. */
function preparer(code: string, langue: string): Pick<Style, "date" | "ecrire"> {
  if (/\$-(F800|x-sysdate)/i.test(code)) code = "§§";
  const sections = code
    .replace(/"([^"]*)"|\\(.)|_.|\*.|\[\$([^\]-]*).*?]|\[(?![hms]).*?]/gi, (j, cite, echappe, symbole) =>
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
  const [courte, longue] = ([undefined, "full"] as const).map((dateStyle) => new Intl.DateTimeFormat(langue, { dateStyle, timeZone: "UTC" }));
  return memo((n: number) => {
    // Excel croit que 1900 était bissextile : ses soixante premiers jours sont décalés.
    const d = new Date(Math.round((n + +(n < 60) - 25569) * 86400) * 1000);
    const h = d.getUTCHours();
    let avant = "";
    return section.replace(/\[?([ymdhs])\1*]?|a{3,4}|AM\/PM|§+/gi, (j, _, i: number) => {
      const l = j.length;
      if (j[0] === "§") return (l > 1 ? longue : courte)!.format(d);
      if (l > 4 && j[2] === "/") return h < 12 ? "AM" : "PM";
      const x = j.replace("[", "")[0]!.toLowerCase();
      // « m » dit les minutes après une heure ou avant des secondes, le mois sinon.
      const minutes = avant === "h" || /^[^a-z]*s/i.test(section.slice(i + l));
      avant = x;
      if (j[0] === "[") return String(Math.floor(n * { h: 24, m: 1440, s: 86400 }[x as "h"] + 1e-6));
      if (l > 2 && x !== "y") return noms(`${langue} ${x === "m" ? "month" : "weekday"} ${l > 3 ? "long" : "short"}`)[x === "m" ? d.getUTCMonth() : (d.getUTCDay() + 6) % 7]!;
      const v = { y: d.getUTCFullYear() % (l > 2 ? 1e4 : 100), m: minutes ? d.getUTCMinutes() : d.getUTCMonth() + 1, d: d.getUTCDate(), h: section.includes("/P") ? h % 12 || 12 : h, s: d.getUTCSeconds() };
      return String(v[x as "y"]).padStart(l, "0");
    });
  });
}

function ecrireNombre(section: string, langue: string): (n: number) => string {
  const pourcent = section.includes("%");
  section = section
    .replace(/\?/g, "")
    .replace("# ##0", "#,##0")
    .replace(/\s*%/, new Intl.NumberFormat(langue, { style: "percent" }).format(0).slice(1))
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
    texte = decoder(langue.startsWith("zh") ? "gb18030" : "windows-1252");
  }
  if (/[\0-\x08\x0e-\x1a]|^\s*(<|%PDF|\{)/.test(texte)) throw "format";

  // Le séparateur annoncé par « sep=; », ou celui qui découpe le plus de lignes en un même nombre de champs.
  const [entete = "", choisi] = /^sep=(.)\s+/i.exec(texte) ?? [];
  texte = texte.slice(entete.length);
  const note = (s: string) => {
    const n = decouper(texte.slice(0, 2e4), s).map((l) => l.length - 1);
    return mediane(n) * n.filter((x) => x === mediane(n)).length;
  };
  const table = decouper(texte, choisi ?? [";", "\t", ",", "|"].reduce((x, y) => (note(y) > note(x) ? y : x)));
  while (table[0] && !table.at(-1)!.some(Boolean)) table.pop();
  if (!table[0]) return [];
  const largeurs: number[] = [];
  for (const l of table) l.forEach((t, i) => (largeurs[i] = Math.min(60, Math.max(largeurs[i] ?? 8, t.length))));
  const [mois, anglais] = [moisDabord(texte, langue), !langue.startsWith("fr")];
  const lignes = table.map((l) =>
    largeurs.map((_, i): Cellule => {
      const t = l[i];
      return t ? { t, ...(ERREUR.test(t) ? { k: "erreur" } : (deviner(t, aujourdhuiExcel(), mois, anglais) ?? { k: "texte" })) } : VIDE;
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
export const simple = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Le numéro d'un jour, comme Excel le compte ; NaN s'il n'existe pas, comme le 31 juin. */
export const jourExcel = (annee: number, mois: number, jour: number) => {
  const n = Date.UTC(annee, mois, jour);
  return new Date(n).getUTCMonth() === mois ? n / 864e5 + 25569 : NaN;
};
export const aujourdhuiExcel = () => Math.floor((Date.now() / 6e4 - new Date().getTimezoneOffset()) / 1440) + 25569;

/** Le rang d'un mois (« month mars » : 2) ou d'un jour (« weekday lundi » : 0) en français ou en anglais, même abrégé ; ou -1. */
export const rang = memo((cle: string) => {
  const [quoi, mot = ""] = simple(cle).split(/[ .]/);
  const n = quoi === "month" ? 12 : 7;
  const i = mot[n > 7 ? 2 : 1] ? ["fr", "en"].flatMap((l) => noms(`${l} ${quoi} long`).slice(0, n)).findIndex((x) => simple(x).startsWith(mot)) : -1;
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

  const [, moins, corps, unite] = /^([-(]?)[+€$£¥\s]*(\d[\d\s.,'’]*?)((?:[\s%€$£¥元)]|eur|chf|usd|ht|ttc)*)$/i.exec(t) ?? [];
  if (corps) {
    // Le dernier signe sépare les décimales, sauf s'il revient (1.250.000) ou si l'anglais y met des milliers (1,250).
    const signes = corps.replace(/[^.,]/g, "");
    const signe = signes.at(-1);
    const coupe = !signe || (signes[1] ? signes[0] === signe : anglais && /,\d{3}$/.test(corps)) ? corps.length : corps.lastIndexOf(signe);
    const entier = corps.slice(0, coupe);
    // Un zéro devant ou trop de chiffres : un téléphone, un code postal, un SIRET ; pas un nombre.
    if (/^(0|[1-9]\d{0,11}|[1-9]\d?\d?([\s.,'’]\d{3})+)$/.test(entier))
      return { k: "nombre", n: ((moins ? -1 : 1) * +`${entier.replace(/\D/g, "")}.${corps.slice(coupe + 1)}`) / (unite!.includes("%") ? 100 : 1) };
  }

  const [, date = "", h = 0, min = 0] =
    /^(?:[a-z]+\.?,? (?=\d))?([\da-z .,/年月日-]+?)(?:[ t]+(?:a )?(\d\d?)[h:](\d\d)?[\d:.z]*)?$/.exec(simple(t).replace(/(\d)(er|st|nd|rd|th)\b/, "$1")) ?? [];
  const p = date.split(/[^\da-z]+/).filter(Boolean);
  let [j, m, a] = p as [string | number, string | number, string?];
  const lettres = p.findIndex((x) => /^[a-z]/.test(x));
  if (!m || p[3]) return;
  if (lettres >= 0) {
    m = rang(`month ${p.splice(lettres, 1)[0]}`) + 1;
    [j, a] = p[1] || lettres ? (p as [string, string?]) : [1, p[0]]; // « 12 mars », « March 12, 2026 » ou « mars 2026 »
  } else if (p[0]![3]) [a, m, j] = p as [string, string, string];
  else if (date.includes("月")) [m, j] = p as [string, string];
  else if (!a && !/^\d\d?\/\d\d$/.test(date)) return; // « 1/5 » est une note, pas une date
  else if (mois ? +m < 32 && +j < 13 : +m > 12) [j, m] = [m, j];
  if (a && a.length % 2) return;
  // Sans année, la date la plus proche d'aujourd'hui.
  const base = new Date((aujourdhui - 25569) * 864e5).getUTCFullYear();
  const n = (a ? [+a + (a[2] ? 0 : 2000)] : [base, base - 1, base + 1])
    .map((x) => jourExcel(x, +m - 1, +j))
    .reduce((x, y) => (Math.abs(y - aujourdhui) < Math.abs(x - aujourdhui) ? y : x));
  return n > 0 ? { k: "date", n: n + (+h + +min / 60) / 24 } : undefined;
}
