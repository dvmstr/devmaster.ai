/**
 * Le classeur : l'Excel de chaque métier, tous sur le même papier. De l'un à l'autre, une lumière balaie la page et laisse derrière
 * elle les données du suivant ; le cadre du tableur, lui, ne bouge pas. Tout dépend d'une seule valeur, `at` : le rang de l'Excel
 * qu'on voit, avec ses décimales quand la lumière est entre deux.
 */
import type { Piece } from "./excel";

export interface Leaf {
  el: HTMLElement;
  sheet: HTMLCanvasElement;
  /** Ses mots seuls, en lettres de lumière, et ses cases : pour devenir l'appli (morph.ts). */
  ink?: HTMLCanvasElement;
  pieces: Piece[];
}
const make = <T extends keyof HTMLElementTagNameMap>(tag: T, className = "") => Object.assign(document.createElement(tag), { className });

export class Book {
  at = 0;
  private leaves = new Map<number, Leaf>();
  private light = Object.assign(make("i", "sweep"), { hidden: true });
  private busy?: Promise<void>;
  /** Vidé, ou repris en main : ce qui se tournait tout seul s'arrête. */
  private turns = 0;

  /** `paint` : dessine l'Excel d'un rang. */
  constructor(
    private place: HTMLElement,
    private paint: (rank: number, leaf: Leaf) => void,
  ) {
    place.append(this.light);
  }

  leaf(rank: number) {
    let leaf = this.leaves.get(rank);
    if (leaf) return leaf;
    leaf = { el: make("div", "leaf"), sheet: make("canvas"), pieces: [] };
    leaf.el.append(leaf.sheet);
    this.leaves.set(rank, leaf);
    this.paint(rank, leaf);
    this.light.before(leaf.el);
    return leaf;
  }
  has(leaf: Leaf) {
    return leaf.el.isConnected;
  }
  private drop(rank: number) {
    const { el, sheet, ink } = this.leaves.get(rank)!;
    el.remove();
    for (const canvas of [sheet, ink]) if (canvas) canvas.width = 0;
    this.leaves.delete(rank);
  }
  clear() {
    this.turns++;
    for (const rank of [...this.leaves.keys()]) this.drop(rank);
    this.light.hidden = true;
  }

  /** Montre l'Excel d'un rang ; entre deux, un morceau de chacun. */
  turn(at: number) {
    this.turns++;
    this.show(at);
  }
  private show(at: number) {
    this.at = at;
    const left = Math.floor(at);
    this.split(left, at === left ? left : left + 1, 1 - (at - left));
  }
  /** L'un à gauche, l'autre à droite, et la lumière entre les deux : `part`, de 0 à 1, dans la largeur. */
  private split(left: number, right: number, part: number) {
    const [a, b] = [this.leaf(left), this.leaf(right)];
    const x = left === right ? 0 : part * this.place.clientWidth;
    // La mémoire d'une toile plein écran n'est pas donnée, sur un téléphone : une seule autre attend, celle dont les cases sont
    // peut-être encore en vol, ou la plus proche.
    const others = [...this.leaves].filter(([, leaf]) => leaf !== a && leaf !== b);
    others.sort(([i, one], [k, two]) => +!!two.ink - +!!one.ink || Math.abs(i - left) - Math.abs(k - left));
    others.forEach(([rank, leaf], i) => (i ? this.drop(rank) : (leaf.el.hidden = true)));
    a.el.hidden = b.el.hidden = false;
    // Un cache qui glisse, une image qui glisse d'autant à l'envers : elle ne bouge pas, son bord si.
    for (const [leaf, x0] of [[a, 0], [b, x]] as const) {
      Object.assign(leaf.el.style, { transform: `translate3d(${x0}px, 0, 0)`, zIndex: x0 ? "1" : "" });
      leaf.sheet.style.transform = `translate3d(${-x0}px, 0, 0)`;
    }
    this.light.hidden = left === right;
    // Aux bords de la page, la lumière s'éteint : au repos, on ne la voit pas.
    Object.assign(this.light.style, { transform: `translate3d(${x}px, 0, 0)`, opacity: String(Math.min(1, 10 * part * (1 - part))) });
  }

  /** La lumière balaie toute seule, jusqu'à l'Excel de ce rang ; même loin, d'un seul passage. */
  async sweep(to: number, ms = 440) {
    await this.busy;
    const from = Math.round(this.at);
    if (from === to) return this.show(to);
    // Dessinés d'abord : ensuite, il n'y a plus qu'à les découvrir.
    this.leaf(from);
    this.leaf(to);
    const mine = ++this.turns;
    const start = performance.now();
    this.busy = new Promise((done) => {
      const step = (now: number) => {
        if (mine !== this.turns) return done();
        const u = Math.min(1, Math.max(0, now - start) / ms);
        if (u === 1) return this.show(to), done();
        const part = u * u * (3 - 2 * u);
        this.at = from + (to - from) * part;
        this.split(Math.min(from, to), Math.max(from, to), to > from ? 1 - part : part);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await this.busy;
  }
}
