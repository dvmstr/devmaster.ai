/**
 * La mini-appli, d'après ce qu'on a compris du fichier : un planning donne une équipe qui se déplace d'un lieu à l'autre
 * (apps/planning), une liste donne un nombre, une figure dont chaque trait est une ligne du fichier, et une pile de cartes
 * (apps/listes). Aucune ne connaît un fichier en particulier.
 */
import type { Liste, Planning } from "./comprendre";
import { monter as liste } from "./apps/listes";
import { monter as planning } from "./apps/planning";

export interface App {
  close(): void;
}
export interface Options {
  /** Le nom à afficher, si on le connaît mieux que le fichier. */
  title?: string;
  /** Deux noms qui ne vont jamais ensemble : l'Excel le disait en rouge. */
  apart?: [string, string][];
}

export function mount(place: HTMLElement, content: Liste | Planning, lang: string, { title, apart }: Options = {}): App {
  const data = { ...content, nom: title ?? content.nom, langue: lang.slice(0, 2) };
  place.className = "";
  place.setAttribute("aria-label", data.nom);
  const app = (content.vue === "planning" ? planning(place, data as never, { regles: apart ?? [], jouer: true } as never) : liste(place, data as never, {})) as { fermer?(): void; detruire?(): void };
  return { close: () => ((app.fermer ?? app.detruire)?.(), place.replaceChildren()) };
}
