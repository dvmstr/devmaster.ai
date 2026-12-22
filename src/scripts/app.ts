/**
 * La mini-appli, d'après ce qu'on a compris du fichier : un planning donne une équipe qui se déplace d'un lieu à l'autre
 * (apps/planning), une liste donne un nombre, une figure dont chaque trait est une ligne du fichier, et une pile de cartes
 * (apps/listes). Aucune ne connaît un fichier en particulier.
 */
import type { Liste, Planning } from "./comprendre";
import { monter as liste } from "./apps/listes";
import { monter as planning } from "./apps/planning";
import type { Box } from "./sheet";

export interface App {
  /** Chaque ligne de l'Excel visible à l'écran : sa hauteur, et ce qui arrive quand le nom passe dessus. */
  cues: [y: number, go: () => void][];
  close(): void;
}
export interface Options {
  /** Le nom à afficher, si on le connaît mieux que le fichier. */
  title?: string;
  /** Ce qui est griffonné autour du tableau : un planning y trouve ses règles. */
  notes?: string[];
  /** Où est, à l'écran, une case de l'Excel (depuis le coin du tableau) ; sans elle, tout apparaît sur place. */
  spot?: (r: number, c: number) => (Box & { color: string }) | undefined;
}

export function mount(place: HTMLElement, content: Liste | Planning, lang: string, { title, notes, spot }: Options = {}): App {
  const data = { ...content, nom: title ?? content.nom, langue: lang.slice(0, 2) };
  const { ligne: top, colonne: left } = content.coin;
  const corner = place.getBoundingClientRect();
  const stage = place.offsetParent!.getBoundingClientRect();
  /** Dans le repère de la mini-appli. */
  const from = (r: number, c: number) => {
    const b = spot?.(r - top, c - left);
    return b && { x: b.x - corner.x + stage.x, y: b.y - corner.y + stage.y, l: b.w, h: b.h, couleur: b.color };
  };
  const cues: App["cues"] = [];
  const cue = (r: number, c: number, go: () => void) => {
    const b = spot?.(r - top, c - left);
    if (b) cues.push([b.y + b.h * 0.6, go]);
  };
  place.className = content.vue;
  place.setAttribute("aria-label", data.nom);
  const langue = lang.slice(0, 2);
  if (content.vue === "planning") {
    const { jours, lignes, transpose } = content;
    const at = (who: number, day: number): [number, number] => (transpose ? [jours[day]!.source, lignes[who]!.source] : [lignes[who]!.source, jours[day]!.source]);
    const app = planning(place, data, { notes: notes ?? [], langue, depart: spot && ((who: number, day: number) => from(...at(who, day))) });
    lignes.forEach((_, i) => cue(...at(i, 0), () => app.liberer(i)));
    return { cues, close: () => app.fermer() };
  }
  const { colonnes, fiches, statut, titre } = content;
  const column = colonnes[statut ?? titre]!.source;
  const app = liste(place, data as Liste, { langue: langue as "fr" | "en" | "zh", depart: spot && ((i) => from(fiches[i]!.ligne, column)) });
  fiches.forEach((f, i) => cue(f.ligne, column, () => app.liberer(i)));
  // Ce qui était plus bas que l'écran arrive avec les autres.
  if (cues.length) cues.push([Math.min(...cues.map(([y]) => y)) - 1, () => app.liberer()]);
  return { cues, close: () => app.fermer() };
}
