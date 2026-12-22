/** Le tableau d'avant : un Excel plein écran, dessiné d'un coup sur un canevas. */
import type { Classeur } from "./lire";

export interface Cell {
  t: string;
  bg?: string;
  ink?: string;
  bold?: boolean;
  italic?: boolean;
  center?: boolean;
}
export interface Sheet {
  file: string;
  formula: string;
  tabs: string[];
  widths: number[];
  rows: (Cell | undefined)[][];
  /** Combien de lignes précèdent le tableau : son titre, s'il en a un. */
  head?: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FACE = "Calibri, Carlito, Arial, sans-serif";
const LINE = "#d6d6d6";
const EDGE = "#c8c8c8";

/** Le bandeau vert a la hauteur de l'en-tête de la page : le nom se pose exactement sur celui du fichier. */
const BAR = 56;
/** Où commencent les cases (sous le bandeau, la formule et les lettres), et la hauteur d'une ligne. */
const frame = (W: number) => (W < 700 ? { left: 26, top: BAR + 54, high: 26.5 } : { left: 40, top: BAR + 54, high: 28 });

/** Une feuille d'un classeur, à partir du coin d'un tableau. */
export function picture(book: Classeur, page: number, corner: { ligne: number; colonne: number }, W: number): Sheet {
  const { lignes, largeurs } = book.feuilles[page]!;
  const rows = lignes.slice(corner.ligne, corner.ligne + 60).map((row) =>
    row.slice(corner.colonne, corner.colonne + 40).map((c): Cell | undefined => (c.t || c.fond ? { t: c.t, bg: c.fond, ink: c.encre, bold: c.gras } : undefined)),
  );
  const phone = W < 700;
  let widths = largeurs.slice(corner.colonne, corner.colonne + 40).map((n) => Math.min(phone ? 130 : 260, Math.max(phone ? 44 : 70, n * 7 + 8)));
  // Au téléphone, un tableau à peine trop large se serre un peu : sa dernière colonne est souvent la plus parlante.
  const used = rows[0]?.findLastIndex((c) => !!c?.t) ?? -1;
  const [need, room] = [widths.slice(0, used + 1).reduce((a, b) => a + b, 0), W - frame(W).left];
  if (phone && need > room && need < room * 1.5) widths = widths.map((w) => (w * room) / need);
  return { file: book.nom, formula: rows[0]?.[0]?.t ?? "", tabs: book.feuilles.filter((f) => !f.cachee).map((f) => f.nom).slice(0, 6), widths: [...widths, phone ? 60 : 90], rows };
}

/** La place d'une case du tableau à l'écran, et sa couleur ; rien si elle est au-delà du bord. */
export function spot(sheet: Sheet, W: number, r: number, c: number): (Box & { color: string }) | undefined {
  const { left, top, high } = frame(W);
  const x = left + sheet.widths.slice(0, c).reduce((a, b) => a + b, 0);
  const row = r + (sheet.head ?? 0);
  if (x > W - 20 || c >= sheet.widths.length) return;
  return { x, y: top + row * high, w: Math.min(sheet.widths[c]!, W - x), h: high, color: sheet.rows[row]?.[c]?.bg ?? "#ffffff" };
}

/** Dessine le tableau, sur toute la largeur W et la hauteur H. */
export function paint(canvas: HTMLCanvasElement, W: number, H: number, sheet: Sheet) {
  const { left, top, high } = frame(W);
  const edges = [left];
  for (let c = 0; edges.at(-1)! < W; c++) edges.push(edges.at(-1)! + (sheet.widths[c] ?? sheet.widths.at(-1)!));

  const dpr = Math.min(3, devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.scale(dpr, dpr);
  g.textBaseline = "middle";
  /** Au pixel près : les traits restent nets. */
  const px = (v: number) => Math.round(v * dpr) / dpr;
  const fill = (color: string, x: number, y: number, w: number, h: number) => ((g.fillStyle = color), g.fillRect(px(x), px(y), w, h));
  const write = (t: string, x: number, y: number, color = "#444", font = "12px Arial, sans-serif", align: CanvasTextAlign = "left") => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(t, x, y);
  };

  // Les cases, et leur quadrillage.
  fill("#fff", 0, 0, W, H);
  const rows = Math.ceil((H - top) / high);
  const line = (r: number) => top + r * high;
  for (let r = 1; r <= rows; r++) fill(LINE, left, line(r) - 1, W, 1);
  for (const x of edges.slice(1)) fill(LINE, x - 1, top, 1, H);
  sheet.rows.slice(0, rows).forEach((row, r) =>
    row.slice(0, edges.length - 1).forEach((cell, c) => {
      if (!cell) return;
      const [x, y, w, h] = [px(edges[c]!), px(line(r)), px(edges[c + 1]!) - px(edges[c]!) - 1, px(line(r + 1)) - px(line(r)) - 1];
      if (cell.bg) fill(cell.bg, x, y, w, h);
      // Comme dans un vrai tableur, un texte long déborde sur les cases vides à sa droite.
      let end = c + 1;
      while (end < edges.length - 1 && !row[end]?.t && !row[end]?.bg) end++;
      g.save();
      g.beginPath();
      g.rect(x, y, edges[end]! - x - 1, h);
      g.clip();
      const font = `${cell.italic ? "italic " : ""}${cell.bold ? "700 " : ""}12.5px ${FACE}`;
      write(cell.t, cell.center ? x + w / 2 : x + 4, y + h / 2 + 1, cell.ink ?? "#000", font, cell.center ? "center" : "left");
      g.restore();
    }),
  );

  // Le cadre du tableur : nom du fichier, formule, lettres, numéros, onglets.
  fill("#217346", 0, 0, W, BAR);
  const title = "600 13px Arial, sans-serif";
  let file = sheet.file;
  g.font = title;
  while (g.measureText(file).width > W - 110) file = `${file.slice(0, -2)}…`;
  write(file, W / 2, BAR / 2 + 1, "#fff", title, "center");
  fill("#fff", 0, BAR, W, 28);
  write("fx", 11, BAR + 14, "#888", "italic 12px Georgia, serif");
  write(sheet.formula, 40, BAR + 14);
  fill("#f3f3f3", 0, top - 26, W, 26);
  fill("#f3f3f3", 0, top, left, H);
  for (const y of [top - 26, top]) fill(EDGE, 0, y - 1, W, 1);
  fill(EDGE, 29, BAR, 1, 27);
  fill(EDGE, left - 1, top - 26, 1, H);
  edges.slice(0, -1).forEach((x, c) => {
    write(String.fromCharCode(65 + (c % 26)), (x + edges[c + 1]!) / 2, top - 12, "#555", undefined, "center");
    fill(EDGE, edges[c + 1]! - 1, top - 26, 1, 26);
  });
  for (let r = 0; r < rows; r++) {
    write(String(r + 1), left / 2, line(r + 0.5) + 1, "#666", "11px Arial, sans-serif", "center");
    fill(EDGE, 0, line(r + 1) - 1, left, 1);
  }
  const tabs = H - 32;
  fill("#f3f3f3", 0, tabs, W, 32);
  fill(EDGE, 0, tabs, W, 1);
  let x = 0;
  sheet.tabs.forEach((t, i) => {
    g.font = `${i ? "" : "700 "}12px Arial, sans-serif`;
    const w = g.measureText(t).width + 24;
    if (!i) fill("#fff", x, tabs, w, 32);
    write(t, x + 12, tabs + 15, i ? (i === 3 ? "#c00" : "#444") : "#217346", g.font);
    x += w;
    fill(EDGE, x - 1, tabs, 1, 32);
  });
}
