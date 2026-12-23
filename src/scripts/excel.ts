/**
 * L'Excel d'avant. Personne ne l'a dessiné : il est calculé à partir de la première image du film. Le robot (vitrine/robot.mjs) a
 * noté chaque mot et sa place ; on range ces mots dans des cases, dans le même ordre, avec les couleurs qu'on y mettrait à la
 * main. Chaque case sait donc ce qu'elle devient dans l'appli : c'est ce qui permet de l'y envoyer (morph.ts).
 */
export type Word = [text: string, x: number, y: number, w: number, h: number, size: number, bold: number, kind: number];
export type Rect = [x: number, y: number, w: number, h: number];
export interface Shot {
  w: number;
  h: number;
  words: Word[];
  /** Les pastilles et les barres : leur rectangle, puis leur couleur. */
  blocks: number[][];
  /** Des rangées de frères côte à côte : leur haut, leur hauteur, puis chaque bord. Et des piles : gauche, largeur, bords. */
  cols: number[][];
  rows: number[][];
}
/** Où l'appli se retrouve dans la feuille, et la place que prend le cadre du tableur. */
export interface Place {
  W: number;
  H: number;
  x: number;
  y: number;
  /** De combien on l'agrandit, en largeur et en hauteur : un Excel remplit tout l'écran. */
  kx: number;
  ky: number;
  /** Jusqu'où l'appli descend dans la feuille. */
  end: number;
  /** Le bandeau vert, la barre de formule, les lettres, les numéros, les onglets. */
  band: number;
  formula: number;
  letters: number;
  left: number;
  tabs: number;
}
/** Un morceau de l'Excel, et ce qu'il devient : une place dans la feuille, une place dans l'appli. */
export interface Piece {
  from: Rect;
  to: Rect;
  /** Une case de couleur : dans l'appli, une barre, une pastille. */
  block?: boolean;
  /** Un mot : de combien ses lettres grandissent, de la feuille à l'appli. */
  grow?: number;
}
export interface Labels {
  file: string;
  title: string;
  tabs: string[];
  /** Ce qui traîne toujours dans un Excel, hors du tableau. */
  notes: string[];
}

interface Merge {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
  lines: string[];
  color: string;
  was: Rect;
}
interface Cell {
  text: string;
  bold: boolean;
  center: boolean;
  ink?: string;
  was?: Rect;
  size?: number;
}

const FACE = "Calibri, Carlito, Arial, sans-serif";
/** La taille des lettres dans une case. */
const LETTERS = 12.5;
const [LINE, EDGE] = ["#d4d4d4", "#c4c4c4"];
/** Les couleurs qu'on trouve sous le petit pot de peinture. */
const PAINT = ["#ffff00", "#92d050", "#00b0f0", "#ffc000", "#ff99cc", "#b4a7d6", "#f4b084", "#ff7c80"];
const hash = (t: string) => [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Des bords : ceux de l'écran là où il est aligné, réguliers ailleurs. */
function edges(found: number[], from: number, to: number, step: number, min: number) {
  const out = [from];
  for (const v of [...new Set(found.map(Math.round))].sort((a, b) => a - b).filter((v) => v < to).concat(to)) {
    const a = out.at(-1)!;
    if (v - a < min) continue;
    const n = Math.max(1, Math.round((v - a) / step));
    for (let i = 1; i <= n; i++) out.push(a + ((v - a) * i) / n);
  }
  return out;
}
/** À droite de la dernière colonne connue, l'en-tête en annonce parfois d'autres : les jours d'un planning, les heures. */
function beyond(header: Word[], last: number) {
  const right = header.filter((w) => w[1] > last);
  const line = right.map((w) => right.filter((o) => Math.abs(o[2] - w[2]) < 4).sort((a, b) => a[1] - b[1])).reduce((a, b) => (b.length > a.length ? b : a), []);
  const middles = line.map((w) => w[1] + w[3] / 2);
  const steps = middles.slice(1).map((v, i) => v - middles[i]!).sort((a, b) => a - b);
  return line.length > 3 ? middles.map((v) => v - steps[steps.length >> 1]! / 2).filter((v) => v > last) : [];
}
/** La case où tombe une position. */
const at = (list: number[], v: number) => {
  let i = 0;
  while (i < list.length - 2 && v >= list[i + 1]!) i++;
  return i;
};

/** La place de ses lettres, sans l'interligne : dans une pastille ronde, on n'en déborde pas. */
const glyphs = ([x, y, w, h]: Rect, size: number): Rect => (h < 1.9 * size ? [x, y + (h - 1.2 * size) / 2, w, 1.2 * size] : [x, y, w, h]);
/** Ce qui irait dans un tableur : ni les menus de l'appli, ni ses boutons, ni ce qui est accroché à l'écran. */
const datum = (w: Word) => w[7] === 0;
/** Où commencent les données : dans l'appli, un menu occupe souvent la gauche ; dans un Excel, on commence en A1. */
export function origin(shot: Shot): [x: number, y: number] {
  const data = shot.words.filter(datum);
  return data.length ? [Math.max(0, Math.min(...data.map((w) => w[1])) - 14), Math.max(0, Math.min(...data.map((w) => w[2])) - 14)] : [0, 0];
}

/** `ink` : les mêmes mots, sans le papier, en lettres de lumière : ce qu'il en reste quand la feuille s'en va. */
export function draw(canvas: HTMLCanvasElement, shot: Shot, place: Place, labels: Labels, ink?: HTMLCanvasElement): Piece[] {
  const { W, H, kx, ky, band, left } = place;
  const top = band + place.formula + place.letters;
  const phone = W < 700;
  const [X, Y] = [(x: number) => place.x + x * kx, (y: number) => place.y + y * ky];

  // ---------- La grille ----------
  const inside = (list: number[], size: number) => list.slice(2).filter((v) => v >= -1 && v <= size + 1);
  // La plus riche des rangées donne les colonnes ; la plus grande pile, les lignes.
  const main = shot.cols.filter((c) => inside(c, shot.w).length > 3 && Y(c[0]!) < place.end).sort((a, b) => inside(b, shot.w).length - inside(a, shot.w).length || a[0]! - b[0]!)[0];
  const piles = shot.rows.filter((r) => r.length > 5).sort((a, b) => b.length * b[1]! - a.length * a[1]!);
  const pile = piles[0];
  // Son en-tête : la première des rangées qui ont les mêmes bords.
  const twins = main ? shot.cols.filter((c) => c.length === main.length && c.slice(2).every((v, i) => Math.abs(v - main[i + 2]!) < 4)).sort((a, b) => a[0]! - b[0]!) : [];
  const head = main && twins[0]!;
  // Une rangée haute n'est pas un en-tête (ce sont des cartes côte à côte), ni celle qui contient déjà des chiffres (une année,
  // si).
  const first = head ? shot.words.filter((w) => w[2] >= head[0]! - 2 && w[2] + w[4] <= head[0]! + head[1]! + 2 && w[1] >= head[2]! - 2) : [];
  const plain = !head || head[1]! > 70 || (twins.length < 2 && head.length < 9) || first.some((w) => /\d[\s\u00a0\u202f]?\d{3}|\d{3}|\d\s?[€$£¥%]|[€$£¥]\s?\d/.test(w[0].replace(/\b(?:19|20)\d\d\b/, "")));
  const zone = main && { x: X(Math.max(0, main[2]!)) - 4, y: Y(head![0]!) - 4, head: plain ? 0 : Y(head![0]! + head![1]!) };
  // Des colonnes étroites et serrées (les mois d'une année) gardent chacune la leur.
  const steps = main ? main.slice(3).map((v, i) => (v - main[i + 2]!) * kx).sort((a, b) => a - b) : [];
  const tight = steps.length > 9 ? Math.max(17, Math.min(26, steps[steps.length >> 1]! - 2)) : 26;
  const xs = edges(main ? [...main.slice(2), ...beyond(first, main.at(-1)!)].map(X) : [], left, W + 90, phone ? 62 : 84, phone ? 28 : tight);
  const ys = edges(
    [...(head ? [Y(head[0]!), Y(head[0]! + head[1]!)] : []), ...shot.rows.filter((r) => pile && Math.abs(r[0]! - pile[0]!) < 40).flatMap((r) => r.slice(2)).map(Y)].filter((v) => v < place.end),
    top, H + 22, 21, 14,
  );
  const cells = new Map<number, Cell | Merge>();
  const key = (r: number, c: number) => r * 1000 + c;
  const shown = (y: number, h: number) => Y(y) > top - 8 && Y(y + h) < place.end + 4;

  // ---------- Les couleurs : une barre de l'appli, des cases fusionnées ----------
  const taken = new Set<Word>();
  const within = (a: number[], b: number[]) => a[0]! >= b[0]! - 2 && a[1]! >= b[1]! - 2 && a[0]! + a[2]! <= b[0]! + b[2]! + 4 && a[1]! + a[3]! <= b[1]! + b[3]! + 4;
  const merges: Merge[] = [];
  // Large comme l'écran et haute, c'est une carte, pas une étiquette.
  const bars = shot.blocks.filter((b) => b[2]! * kx > 26 && b[3]! * ky > 14 && b[2]! < shot.w * (b[3]! < 40 ? 0.93 : 0.8) && shown(b[1]!, b[3]!));
  for (const b of bars) {
    if (bars.some((o) => o !== b && o[2]! * o[3]! > b[2]! * b[3]! * 1.5 && within(b, o))) continue;
    if (zone && Y(b[1]!) < zone.head) continue;
    const words = shot.words.filter((w) => !taken.has(w) && w[7] !== 3 && within(w.slice(1, 5) as number[], b)).sort((a, z) => a[2] - z[2] || a[1] - z[1]);
    const lines = words.filter((w) => w[0].length > 2).map((w) => w[0]);
    // Un bouton de couleur n'est pas une donnée.
    if (words.some((w) => w[7] === 1) || (words.some((w) => w[7] === 2) && !(zone && X(b[0]!) > zone.x && Y(b[1]!) > zone.y))) continue;
    let c0 = at(xs, X(b[0]!) + 8);
    let c1 = Math.max(c0, at(xs, X(b[0]! + b[2]!) - 8));
    const [y0, y1] = [Y(b[1]!), Y(b[1]! + b[3]!)];
    const over = ys.slice(0, -1).flatMap((y, i) => (Math.min(y1, ys[i + 1]!) - Math.max(y0, y) > (ys[i + 1]! - y) * 0.45 ? [i] : []));
    const [r0, r1] = over.length ? [over[0]!, over.at(-1)!] : [at(ys, (y0 + y1) / 2), at(ys, (y0 + y1) / 2)];
    const area = () => Array.from({ length: (r1 - r0 + 1) * (c1 - c0 + 1) }, (_, i) => key(r0 + Math.floor(i / (c1 - c0 + 1)), c0 + (i % (c1 - c0 + 1))));
    // Deux voisines se disputent une colonne : la seconde se serre, du côté de l'autre (à gauche, presque toujours).
    const busy = (c: number) => ys.some((_, r) => r >= r0 && r <= r1 && cells.has(key(r, c)));
    while (c0 < c1 && busy(c0)) c0++;
    while (c1 > c0 && busy(c1)) c1--;
    const spots = area();
    if (spots.some((k) => cells.has(k))) continue;
    const merge: Merge = { c0, c1, r0, r1, lines, color: PAINT[hash(lines[0] ?? `${b[0]}`) % PAINT.length]!, was: b.slice(0, 4) as Rect };
    for (const k of spots) cells.set(k, merge);
    words.forEach((w) => taken.add(w));
    merges.push(merge);
  }

  // ---------- Les mots ----------
  // Écrits sur une même ligne, ils vont dans la même rangée, quelle que soit leur taille.
  const lines: Word[][] = [];
  for (const w of [...shot.words].sort((a, b) => a[2] + a[4] / 2 - b[2] - b[4] / 2)) {
    const line = lines.at(-1);
    const gap = line && w[2] + w[4] / 2 - (line[0]![2] + line[0]![4] / 2);
    if (gap !== undefined && gap < Math.min(w[4], line![0]![4]) * 0.45) line!.push(w);
    else lines.push([w]);
  }
  const level = new Map(lines.flatMap((line) => {
    const main = line.reduce((a, b) => (b[5] > a[5] ? b : a));
    return line.map((w) => [w, main[2] + main[4] / 2] as const);
  }));
  const moved: [r: number, c: number, cell: Cell][] = [];
  for (const w of [...shot.words].sort((a, b) => b[5] - a[5] || a[2] - b[2])) {
    const [text, x, y, width, h, size, bold, kind] = w;
    // L'initiale d'un avatar, un point entre deux mots.
    if (/^(?:\p{L}|[^\p{L}\p{N}]+)$/u.test(text)) continue;
    const mid = Y(level.get(w)!);
    const table = !!zone && X(x) > zone.x && mid > zone.y;
    if (taken.has(w) || kind === 1 || kind === 3 || (kind === 2 && !table) || !shown(y, h)) continue;
    const heading = table && mid < zone.head;
    const c = at(xs, X(x) + 6);
    const r = at(ys, mid);
    const cell: Cell = { text, bold: !!bold || heading, center: heading && width * kx < xs[c + 1]! - xs[c]!, was: [x, y, width, h], size };
    if (cells.has(key(r, c))) moved.push([r, c, cell]);
    else cells.set(key(r, c), cell);
  }
  // La case était prise : juste en dessous, ou à côté ; jamais à la place d'un autre.
  for (const [r, c, cell] of moved) {
    const k = [key(r + 1, c), key(r, c + 1), key(r - 1, c)].find((k) => !cells.has(k));
    if (k !== undefined) cells.set(k, cell);
  }
  // Ce qui traîne : au-dessus et au-dessous de l'appli, sur des lignes vides.
  const low = at(ys, place.end) + 1;
  const wide = Math.max(1, at(xs, W - 130) - 1);
  const empty = (r: number) => r < ys.length - 1 && ![...cells.keys()].some((k) => Math.floor(k / 1000) === r);
  const spots: [r: number, c: number, ink?: string][] = [[low + 1, 1, "#c00000"], [0, wide], [low + 3, 2], [low + 2, wide, "#808080"]];
  labels.notes.forEach((text, i) => {
    const [r, c, ink] = spots[i % spots.length]!;
    if (empty(r)) cells.set(key(r, c), { text, bold: !i, center: false, ink });
  });

  // ---------- Le dessin ----------
  const dpr = Math.min(3, devicePixelRatio || 1);
  [canvas.width, canvas.height] = [W * dpr, H * dpr];
  Object.assign(canvas.style, { width: `${W}px`, height: `${H}px` });
  const g = canvas.getContext("2d");
  if (!g) return [];
  const pieces: Piece[] = [];
  g.scale(dpr, dpr);
  if (ink) [ink.width, ink.height] = [canvas.width, canvas.height];
  const glow = ink?.getContext("2d");
  if (glow) {
    glow.scale(dpr, dpr);
    glow.textBaseline = "middle";
    glow.fillStyle = "#f2feff";
    glow.shadowColor = "rgb(34 211 238 / 0.9)";
    glow.shadowBlur = 9 * dpr;
  }
  g.textBaseline = "middle";
  const px = (v: number) => Math.round(v * dpr) / dpr;
  const fill = (color: string, x: number, y: number, w: number, h: number) => ((g.fillStyle = color), g.fillRect(px(x), px(y), px(x + w) - px(x), px(y + h) - px(y)));
  const write = (t: string, x: number, y: number, color = "#444", font = "12px Arial, sans-serif", align: CanvasTextAlign = "left") => {
    [g.font, g.fillStyle, g.textAlign] = [font, color, align];
    g.fillText(t, x, y);
  };
  const clip = (x: number, y: number, w: number, h: number, go: () => void) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    go();
    g.restore();
  };

  fill("#fff", 0, 0, W, H);
  for (const x of xs.slice(1)) fill(LINE, x - 1, top, 1, H);
  for (const y of ys.slice(1)) fill(LINE, left, y - 1, W, 1);
  if (zone)
    ys.slice(0, -1).forEach((y, r) => {
      const mid = (y + ys[r + 1]!) / 2;
      if (mid > zone.y && mid < zone.head) for (let c = 0; c < xs.length - 1; c++) if (xs[c + 1]! > zone.x + 12 && xs[c]! < X(main!.at(-1)!) - 4) fill("#d9e1f2", xs[c]!, y, xs[c + 1]! - xs[c]! - 1, ys[r + 1]! - y - 1);
    });
  for (const m of merges) {
    const [x, y, w, h] = [xs[m.c0]!, ys[m.r0]!, xs[m.c1 + 1]! - xs[m.c0]! - 1, ys[m.r1 + 1]! - ys[m.r0]! - 1];
    fill("#000", x - 1, y - 1, w + 2, h + 2);
    fill(m.color, x, y, w, h);
    pieces.push({ from: [x - 1, y - 1, w + 2, h + 2], to: m.was, block: true });
    const lines = m.lines.slice(0, m.r1 - m.r0 + 1);
    clip(x, y, w, h, () => lines.forEach((t, i) => write(t, x + 4, y + (h / lines.length) * (i + 0.5) + 1, "#000", `${i ? "" : "700 "}${LETTERS}px ${FACE}`)));
  }
  for (const [k, cell] of cells) {
    if (!("text" in cell)) continue;
    const [r, c] = [Math.floor(k / 1000), k % 1000];
    if (r >= ys.length - 1 || c >= xs.length - 1) continue;
    // Comme dans un vrai tableur, un texte long déborde sur les cases vides à sa droite.
    let end = c + 1;
    while (end < xs.length - 1 && !cells.has(key(r, end))) end++;
    const [x, y, h] = [xs[c]!, ys[r]!, ys[r + 1]! - ys[r]!];
    const font = `${cell.bold ? "700 " : ""}${LETTERS}px ${FACE}`;
    g.font = font;
    const long = g.measureText(cell.text).width;
    const center = cell.center && long < xs[c + 1]! - x - 4;
    clip(x, y, xs[end]! - x - 2, h, () => write(cell.text, center ? (x + xs[c + 1]!) / 2 : x + 4, y + h / 2 + 1, cell.ink ?? "#000", font, center ? "center" : "left"));
    if (!cell.was) continue;
    const start = center ? (x + xs[c + 1]! - long) / 2 : x + 4;
    pieces.push({ from: [start - 1, y + 1, Math.min(long, xs[end]! - x - 6) + 2, h - 3], to: glyphs(cell.was, cell.size ?? LETTERS), grow: (cell.size ?? LETTERS) / LETTERS });
    if (glow) (glow.font = font), glow.fillText(cell.text, start, y + h / 2 + 1);
  }

  // Le cadre du tableur : nom du fichier, formule, lettres, numéros, onglets.
  fill("#217346", 0, 0, W, band);
  const title = `600 ${band > 40 ? 13 : 12}px Arial, sans-serif`;
  let file = labels.file;
  g.font = title;
  while (g.measureText(file).width > W - 110) file = `${file.slice(0, -2)}…`;
  write(file, W / 2, band / 2 + 1, "#fff", title, "center");
  fill("#fff", 0, band, W, place.formula);
  if (place.formula) {
    write("fx", 11, band + place.formula / 2, "#888", "italic 12px Georgia, serif");
    write(labels.title, 40, band + place.formula / 2);
    fill(EDGE, 29, band, 1, place.formula);
  }
  fill("#f3f3f3", 0, top - place.letters, W, place.letters);
  fill("#f3f3f3", 0, top, left, H);
  for (const y of [top - place.letters, top]) fill(EDGE, 0, y - 1, W, 1);
  fill(EDGE, left - 1, top - place.letters, 1, H);
  xs.slice(0, -1).forEach((x, c) => {
    write(String.fromCharCode(65 + (c % 26)), (x + xs[c + 1]!) / 2, top - place.letters / 2 + 1, "#555", "11.5px Arial, sans-serif", "center");
    fill(EDGE, xs[c + 1]! - 1, top - place.letters, 1, place.letters);
  });
  ys.slice(0, -1).forEach((y, r) => {
    write(String(r + 1), left / 2, (y + ys[r + 1]!) / 2 + 1, "#666", "11px Arial, sans-serif", "center");
    fill(EDGE, 0, ys[r + 1]! - 1, left, 1);
  });
  const foot = H - place.tabs;
  fill("#f3f3f3", 0, foot, W, place.tabs);
  fill(EDGE, 0, foot, W, 1);
  const width = (t: string) => ((g.font = `${t === labels.title ? "700 " : ""}12px Arial, sans-serif`), g.measureText(t).width + 24);
  // Trop d'onglets pour la largeur : on a fait défiler jusqu'à celui qu'on regarde.
  let x = Math.min(0, W - 34 - labels.tabs.slice(0, labels.tabs.indexOf(labels.title) + 1).reduce((sum, t) => sum + width(t), 0));
  for (const t of labels.tabs) {
    const now = t === labels.title;
    const w = width(t);
    if (now) fill("#fff", x, foot, w, place.tabs);
    write(t, x + 12, foot + Math.min(16, place.tabs / 2 + 1), now ? "#217346" : "#444", g.font);
    x += w;
    fill(EDGE, x - 1, foot, 1, place.tabs);
  }
  return pieces;
}
