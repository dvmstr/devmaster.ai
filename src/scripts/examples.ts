/**
 * Nos Excel d'exemple, écrits comme on les taperait : un nombre dans une colonne de dates est un écart en jours avec
 * aujourd'hui. Les retards et les échéances ont donc toujours un sens, quel que soit le jour de la visite. Une fois mis en
 * classeur, ils suivent le même chemin que le fichier d'un visiteur.
 */
import type { Cellule, Classeur } from "./lire";
import { picture, type Cell, type Sheet } from "./sheet";

export interface Example {
  key: string;
  name: string;
  file: string;
  formula: string;
  tabs: string[];
  /** Pour un planning : le titre de chaque semaine. */
  heading?: string;
  columns: [name: string, type: "text" | "date" | "money" | "number"][];
  rows: (string | number)[][];
  /** La couleur de certains mots. */
  colors: Record<string, string>;
  /** Deux noms qui ne vont jamais ensemble, comme le dit l'alerte. */
  apart?: [string, string][];
  /** Ce qui traîne sous le tableau : une alerte en rouge, un mot surligné, un ordre, un aveu. */
  notes: [alert: string, marked: string, order: string, secret: string];
}

const day = (from: Date, n: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + n);
/** Le numéro d'une semaine : celui de l'année où tombe son jeudi. */
const weekNumber = (monday: Date) => {
  const thursday = day(monday, 3);
  return Math.ceil(((+thursday - +new Date(thursday.getFullYear(), 0, 1)) / 864e5 + 1) / 7);
};
/** Un jour férié : ceux qui ont une date, et ceux qui suivent Pâques (lundi de Pâques, Ascension, lundi de Pentecôte). */
function holiday(d: Date) {
  if (["1-1", "1-5", "8-5", "14-7", "15-8", "1-11", "11-11", "25-12"].includes(`${d.getDate()}-${d.getMonth() + 1}`)) return true;
  const y = d.getFullYear();
  const [a, c] = [y % 19, Math.floor(y / 100)];
  const h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * a + 15) % 30;
  const i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - a) / 11));
  const j = (y + Math.floor(y / 4) + i + 2 - c + Math.floor(c / 4)) % 7;
  const easter = new Date(y, 2, 28 + i - j);
  return [1, 39, 50].some((n) => +day(easter, n) === +d);
}
const now = new Date();
const today = day(now, 0);
/** Une semaine ordinaire, sans jour férié : celle-ci, ou la prochaine. */
let monday = day(today, -((now.getDay() + 6) % 7) + ([0, 6].includes(now.getDay()) ? 7 : 0));
while ([0, 1, 2, 3, 4].some((i) => holiday(day(monday, i)))) monday = day(monday, 7);

const LOCALE: Record<string, [locale: string, currency: string]> = { fr: ["fr-FR", "EUR"], en: ["en-GB", "GBP"], "zh-CN": ["zh-CN", "CNY"] };

/** « {w} » : la semaine du planning, « {w-1} » : la précédente, « {0} » : son lundi, « {d} » : aujourd'hui. */
const fill = (t: string, locale: string, back = 0) =>
  t.replace(/\{(w(?:-1)?|d|\d)\}/g, (_, k: string) =>
    k[0] === "w" ? String(weekNumber(day(monday, -7 * (back + (k === "w" ? 0 : 1))))) : k === "d" ? now.toLocaleDateString(locale).replaceAll("/", "-") : String(day(monday, Number(k) - 7 * back).getDate()),
  );

export function workbook(x: Example, lang: string): Classeur {
  const [locale, currency] = LOCALE[lang] ?? LOCALE.en!;
  const money = new Intl.NumberFormat(locale, { style: "currency", currency });
  const cell = (v: string | number, type: string): Cellule => {
    const fond = x.colors[v];
    if (typeof v === "string") return v ? { t: v, k: "texte", fond } : { t: "", k: "vide" };
    if (type !== "date") return { t: type === "money" ? money.format(v) : String(v), n: v, k: "nombre" };
    const d = day(now, v);
    return { t: d.toLocaleDateString(locale), n: Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5), k: "date" };
  };
  const lignes = [x.columns.map(([t]): Cellule => ({ t: fill(t, locale), k: t ? "texte" : "vide", fond: "#d9e1f2", gras: true })), ...x.rows.map((row) => row.map((v, i) => cell(v, x.columns[i]![1])))];
  const largeurs = x.columns.map((_, i) => Math.min(24, Math.max(7, ...lignes.map((l) => l[i]!.t.length))));
  const [nom, ...autres] = x.tabs.map((t) => fill(t, locale));
  return { nom: fill(x.file, locale), langue: lang.slice(0, 2), feuilles: [{ nom: nom!, lignes, largeurs }, ...autres.map((nom) => ({ nom, lignes: [], largeurs: [] }))] };
}

/** L'image de cet Excel, avec tout ce qui traîne autour. */
export function drawing(x: Example, lang: string, W: number): Sheet {
  const sheet = picture(workbook(x, lang), 0, { ligne: 0, colonne: 0 }, W);
  const [locale] = LOCALE[lang] ?? LOCALE.en!;
  const rows: Sheet["rows"] = [...sheet.rows];
  // Un planning n'est jamais seul : la semaine d'avant est restée dessous.
  if (x.heading) {
    const title = (back: number): Cell[] => [{ t: fill(x.heading!, locale, back), bold: true }];
    rows.unshift(title(0));
    const week = x.rows.map((row, r) => row.map((v, c): Cell => (c ? { t: String(x.rows[(r + 1) % x.rows.length]![c]), bg: x.colors[x.rows[(r + 1) % x.rows.length]![c]!] } : { t: String(v), bold: true })));
    rows.push([], [], title(1), x.columns.map(([t]): Cell => ({ t: fill(t, locale, 1), bg: "#d9e1f2", bold: true })), ...week);
  }
  const at = x.heading ? x.rows.length + 2 : rows.length + 1;
  const [alert, marked, order, secret] = x.notes;
  const put = (r: number, c: number, cell: Cell) => ((rows[r] ??= [])[c] = cell);
  put(at, 0, { t: alert, ink: "#c00000", bold: true });
  const end = rows.length + 1;
  put(end, 2, { t: marked, bg: "#ffff00" });
  put(end + 2, 0, { t: order });
  put(end + 4, 1, { t: secret, italic: true, ink: "#808080" });
  return { ...sheet, formula: x.formula, rows };
}
