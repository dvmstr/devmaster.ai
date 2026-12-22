/** La mini-appli, d'après ce qu'on a compris du fichier. (Provisoire : l'ancien affichage, en attendant.) */
import type { Liste, Planning } from "./comprendre";
import { board, list, type Words } from "./views";

export type { Words };
export interface App {
  /** Ce qui se dévoile, pièce par pièce, au passage du nom. */
  pieces: HTMLElement[];
  close(): void;
}

export function mount(place: HTMLElement, content: Liste | Planning, words: Words, lang: string, title?: string): App {
  if (title) content.nom = title;
  place.setAttribute("aria-label", content.nom);
  const el = content.vue === "planning" ? board(content) : list(content, words, lang, () => {});
  place.replaceChildren(el);
  return { pieces: [...el.querySelectorAll<HTMLElement>(":is(.day, .top > *, .who, .job, .rows li)")].slice(0, 60), close: () => place.replaceChildren() };
}
