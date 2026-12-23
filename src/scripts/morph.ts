/**
 * La métamorphose : quand la lumière quitte une case de l'Excel, la case s'en détache, s'arrondit, prend les couleurs de l'appli
 * et va se poser à sa place. Tant qu'elle n'est pas arrivée, sa place reste vide. Rien n'est inventé : d'un côté l'Excel tel
 * qu'on le voit, de l'autre la première image du film, et entre les deux, un ressort par case.
 */
import type { Piece, Rect } from "./excel";

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const soft = (a: number, b: number, x: number) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));

/** La couleur qu'on trouve le plus autour d'une case de couleur : ce qu'on verrait si elle n'était pas là. */
function around({ data, width, height }: ImageData, [x, y, w, h]: Rect) {
  const seen = new Map<number, number>();
  let [best, most] = ["#000", 0];
  for (let i = 0; i <= 10; i++)
    for (const [px, py] of [[x + (w * i) / 10, y - 3], [x + (w * i) / 10, y + h + 3], [x - 3, y + (h * i) / 10], [x + w + 3, y + (h * i) / 10]] as const) {
      const [u, v] = [Math.round(px), Math.round(py)];
      if (u < 0 || v < 0 || u >= width || v >= height) continue;
      const [red, green, blue] = data.subarray((v * width + u) * 4) as unknown as [number, number, number];
      const family = ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4);
      const n = (seen.get(family) ?? 0) + 1;
      seen.set(family, n);
      if (n > most) [best, most] = [`rgb(${red} ${green} ${blue})`, n];
    }
  return best;
}

export interface Scene {
  /** Là où l'on dessine, et sa taille à l'écran. */
  canvas: HTMLCanvasElement;
  W: number;
  H: number;
  /** L'Excel, dessiné en haut à gauche de la scène ; et ses mots seuls, en lettres de lumière. */
  sheet: HTMLCanvasElement;
  ink: HTMLCanvasElement;
  /** La première image du film, la taille de l'appli, et où elle est posée : sa place, son échelle, et ce qu'on en voit. */
  photo: HTMLImageElement;
  app: { w: number; x: number; y: number; k: number };
  seen: Rect;
  pieces: Piece[];
}

export class Morph {
  private all: (Piece & { line: number; t: number; v: number; far: boolean; behind?: string })[];
  private g: CanvasRenderingContext2D | null;
  private dpr = Math.min(3, devicePixelRatio || 1);
  private last = 0;
  private clean = true;
  /** La première image, décodée une fois pour toutes : on y découpe à chaque instant. */
  private shot?: HTMLCanvasElement;

  constructor(private on: Scene, open: boolean) {
    const { canvas, W, H, pieces, app, seen } = on;
    [canvas.width, canvas.height] = [Math.round(W * this.dpr), Math.round(H * this.dpr)];
    Object.assign(canvas.style, { width: `${W}px`, height: `${H}px` });
    this.g = canvas.getContext("2d");
    this.all = pieces.map((p) => {
      const [x, y, w, h] = p.from;
      const land = app.y + (p.to[1] + p.to[3] / 2) * app.k;
      return {
        ...p,
        // Celles du milieu partent les premières : la vague est un peu plus haute au centre, sous le nom.
        line: y + h * 0.4 - Math.abs(x + w / 2 - W / 2) * 0.05,
        t: open ? 1 : 0,
        v: 0,
        // Sa place est plus bas que ce qu'on voit de l'appli.
        far: land > seen[1] + seen[3],
      };
    });
  }

  /** Avance d'un instant ; `at` : où est la lumière. Rend vrai quand tout est posé. */
  step(at: number, dt: number) {
    const down = at > this.last;
    this.last = at;
    let calm = true;
    for (const p of this.all) {
      // Quand la lumière redescend, les morceaux redeviennent des cases un peu avant qu'elle n'arrive.
      const goal = at < p.line - (down ? 70 : 0) ? 1 : 0;
      for (let left = dt; left > 0; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240);
        p.v += (96 * (goal - p.t) - 15.5 * p.v) * h;
        p.t += p.v * h;
      }
      if (Math.abs(goal - p.t) < 0.003 && Math.abs(p.v) < 0.03) [p.t, p.v] = [goal, 0];
      else calm = false;
    }
    return calm;
  }

  private source() {
    const { photo, app } = this.on;
    if (this.shot || !photo.complete || !photo.naturalWidth) return this.shot;
    const shot = document.createElement("canvas");
    [shot.width, shot.height] = [Math.round(app.w * this.dpr), Math.round((app.w * this.dpr * photo.naturalHeight) / photo.naturalWidth)];
    shot.getContext("2d")?.drawImage(photo, 0, 0, shot.width, shot.height);
    // En petit, pour y lire les couleurs.
    const small = document.createElement("canvas");
    [small.width, small.height] = [app.w, Math.round((app.w * shot.height) / shot.width)];
    const g = small.getContext("2d", { willReadFrequently: true });
    g?.drawImage(shot, 0, 0, small.width, small.height);
    const pixels = g?.getImageData(0, 0, small.width, small.height);
    if (pixels) for (const p of this.all) if (p.block) p.behind = around(pixels, p.to);
    return (this.shot = shot);
  }
  draw(at: number) {
    const { g, dpr, on } = this;
    if (!g) return;
    const { W, H, sheet, ink, app, seen } = on;
    const moving = this.all.filter((p) => p.t !== 1 && p.from[1] + p.from[3] > at);
    if (!moving.length && this.clean) return;
    this.clean = !moving.length;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const photo = moving.length ? this.source() : undefined;
    if (!photo) return;
    const px = photo.width / app.w;
    const s = sheet.width / Math.max(1, parseFloat(sheet.style.width));
    const land = ([x, y, w, h]: Rect): Rect => [app.x + x * app.k, app.y + y * app.k, w * app.k, h * app.k];

    // Sa place l'attend : on l'efface avec ce qui l'entoure.
    g.save();
    g.beginPath();
    g.rect(...seen);
    g.clip();
    for (const p of moving) {
      if (p.far) continue;
      const [x, y, w, h] = p.to;
      const e = p.block ? 1 : 0.5;
      const [X, Y, w1, h1] = land([x - e, y - e, w + 2 * e, h + 2 * e]);
      if (p.behind) {
        g.fillStyle = p.behind;
        g.fillRect(X, Y, w1, h1);
      } else g.drawImage(photo, Math.max(0, (x - 2) * px), Math.max(0, (y - e) * px), px, Math.max(1, (h + 2 * e) * px), X, Y, w1, h1);
    }
    g.restore();

    for (const p of moving) {
      const [x, y, w, h] = p.from;
      const [X, Y, w1, h1] = land(p.to);
      const t = p.t;
      const u = clamp(t);
      // Elle se soulève un peu en route.
      const lift = Math.sin(Math.PI * u);
      const mix = (a: number, b: number) => a + (b - a) * t;
      const [cx, cy] = [mix(x + w / 2, X + w1 / 2), mix(y + h / 2, Y + h1 / 2) - lift * 5];
      const grow = 1 + lift * 0.07;
      const [rw, rh] = [Math.max(1, mix(w, w1)) * grow, Math.max(1, mix(h, h1)) * grow];
      const [rx, ry] = [cx - rw / 2, cy - rh / 2];
      const turned = p.block ? soft(0.15, 0.7, u) : soft(0.3, 0.62, u);
      const there = p.far ? 1 - soft(0.35, 0.8, u) : 1;
      g.save();
      if (p.block) {
        g.beginPath();
        // Les iPhone de 2016 ne savent pas arrondir : la case reste carrée.
        if (g.roundRect) g.roundRect(rx, ry, rw, rh, Math.min(rh / 2, 9 * u * app.k));
        else g.rect(rx, ry, rw, rh);
        g.clip();
      }
      if (turned < 1) {
        g.globalAlpha = there * (p.block ? 1 : 1 - turned);
        if (p.block) g.drawImage(sheet, x * s, y * s, w * s, h * s, rx, ry, rw, rh);
        else {
          // Ses lettres grandissent sans se déformer, et leur lueur déborde un peu.
          const k = mix(1, (p.grow ?? 1) * app.k);
          const e = 8;
          g.drawImage(ink, (x - e) * s, (y - e) * s, (w + 2 * e) * s, (h + 2 * e) * s, rx - e * k, cy - (h / 2 + e) * k, (w + 2 * e) * k, (h + 2 * e) * k);
        }
      }
      if (turned > 0) {
        g.globalAlpha = there * turned;
        g.drawImage(photo, p.to[0] * px, p.to[1] * px, p.to[2] * px, p.to[3] * px, rx, ry, rw, rh);
      }
      if (p.block && lift > 0.02) {
        g.globalAlpha = there * lift * 0.5;
        g.fillStyle = "#67e8f9";
        g.fillRect(rx, ry, rw, rh);
      }
      g.restore();
    }
  }
  /** Fini : plus rien à dessiner. */
  end() {
    for (const p of this.all) [p.t, p.v] = [1, 0];
    this.draw(0);
    // La mémoire d'une toile plein écran n'est pas donnée, sur un téléphone.
    for (const canvas of [this.on.canvas, this.on.sheet, this.on.ink, this.shot]) if (canvas) canvas.width = 0;
  }
}
