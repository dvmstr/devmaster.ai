/**
 * La parole, en haut de la page : notre phrase, puis un client. Pendant qu'une démo sert, la phrase s'efface comme une buée, et
 * l'avis d'un client prend sa place : il est déjà là, à peine visible, et une lumière le lit, d'une ligne à l'autre. L'Excel suivant
 * le recouvre ; quand il remonte, la phrase est revenue.
 *
 * Rien n'est minuté ici : tout suit le temps du film (`Frame.watched`). Film arrêté, l'avis reste ; film repris du début, ou une
 * autre appli, et la phrase revient.
 */
import { weigh } from "../lib/quote";

export class Voice {
  private quotes: HTMLElement[];
  /** La démo dont le client a la parole. */
  private demo?: number;
  private now?: HTMLElement;
  /** Combien de fois chacune l'a donnée : si elle a plusieurs avis, chacun son tour. */
  private turns: number[] = [];

  /** `hands` : les avis de chaque démo, par leur rang dans la page. */
  constructor(
    readonly place: HTMLElement,
    private hands: number[][],
  ) {
    this.quotes = [...place.querySelectorAll("figure")];
    // Une phrase longue se lit plus longtemps.
    for (const quote of this.quotes) quote.style.setProperty("--long", String(weigh(quote.querySelector("span")!.textContent)));
  }

  /** Aucun avis : la phrase reste. */
  get empty() {
    return !this.quotes.length;
  }
  /** La parole au client de cette démo ; sans démo, elle nous revient. `unseen` : l'Excel est devant, rien ne se voit. */
  say(demo?: number, unseen = false) {
    if (demo === this.demo) return;
    this.demo = demo;
    let next: HTMLElement | undefined;
    if (demo !== undefined) {
      const hand = this.hands[demo] ?? [];
      const turn = (this.turns[demo] = (this.turns[demo] ?? -1) + 1);
      next = this.quotes[hand[turn % hand.length]!];
    }
    if (next === this.now) return;
    const { place, now } = this;
    place.classList.toggle("cut", unseen);
    now?.classList.remove("on");
    next?.classList.add("on");
    place.classList.toggle("given", !!next);
    this.now = next;
    if (!unseen) return;
    void place.offsetWidth;
    place.classList.remove("cut");
  }
}
