/**
 * Ce que le robot a noté en tournant (vitrine/film.mjs) : le chemin de la caméra, et celui de la main. Ils ne sont pas dans la
 * vidéo : on les rejoue par-dessus, à la même seconde. La caméra est donc nette de près, et s'adapte à toutes les fenêtres.
 */
export type Move = [from: number, lasts: number, ...to: number[]];
export interface Track {
  /** La taille de l'appli filmée, et la durée en secondes. */
  w: number;
  h: number;
  length: number;
  /** Où elle regarde (x, y), et de combien elle s'approche. */
  camera: Move[];
  /** Où elle va (x, y) ; un nombre de plus : un doigt qui pousse, et l'élan qu'il prend. */
  hand: Move[];
  /** Quand elle appuie : de telle seconde à telle autre. */
  taps: [from: number, to: number][];
}

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2);

/** Un chemin : à partir de `start`, un trajet après l'autre ; chacun part d'où l'on en est, même au milieu du précédent. */
export function follow(moves: Move[], start: number[]) {
  const legs: { t: number; d: number; from: number[]; to: number[]; push: number }[] = [];
  const at = (t: number) => {
    let i = legs.length;
    while (i-- && legs[i]!.t > t);
    const leg = legs[i];
    if (!leg) return start;
    const u = clamp((t - leg.t) / leg.d);
    const e = leg.push ? u ** leg.push : ease(u);
    return leg.from.map((v, k) => v + (leg.to[k]! - v) * e);
  };
  for (const [t, d, ...to] of moves) legs.push({ t, d, from: at(t), to, push: to[start.length] ?? 0 });
  return at;
}

/** Ce qu'on voit à l'instant `t`, dans une fenêtre de `W` sur `H` : comment poser l'image, et où est la main. */
export function view(film: Track, W: number, H: number) {
  const camera = follow(film.camera, [film.w / 2, film.h / 2, 1]);
  const hand = follow(film.hand, [film.w * 0.62, film.h * 0.78]);
  // L'image remplit la fenêtre ; si elle dépasse, on garde le haut.
  const k = Math.max(W / film.w, H / film.h);
  const inside = (v: number, seen: number, size: number) => Math.min(0, Math.max(seen - size, v));
  return (t: number) => {
    const [cx, cy, zoom] = camera(t) as [number, number, number];
    const z = k * zoom;
    const x = inside(W / 2 - cx * z, W, film.w * z);
    // De près, on regarde là où la caméra regarde ; de loin, le haut de l'appli.
    const y = inside(zoom > 1.001 ? H / 2 - cy * z : 0, H, film.h * z);
    const [hx, hy] = hand(t) as [number, number];
    const near = Math.max(0, ...film.taps.map(([a, b]) => (t < a ? clamp((t - a + 0.75) / 0.25) : t > b ? 1 - clamp((t - b - 0.08) / 0.3) : 1)));
    return { x, y, z, hand: { x: x + hx * z, y: y + hy * z, near, down: film.taps.some(([a, b]) => t >= a && t <= b) } };
  };
}
