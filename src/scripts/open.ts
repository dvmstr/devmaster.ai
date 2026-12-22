/**
 * Le fichier du visiteur, lu et compris sur son appareil : rien n'est envoyé. Chargé seulement quand on en a besoin.
 */
import { comprendre } from "./comprendre";
import { Illisible, lire } from "./lire";
import type { Cell, Sheet } from "./sheet";
import { board, list, type Words } from "./views";

export { Illisible };

/** `colors` : pour nos exemples, écrits sans couleur, celle de certains mots. */
export async function open(file: File, words: Words, lang: string, toast: (t: string) => void, colors?: Record<string, string>): Promise<{ el: HTMLElement; sheet: Sheet }> {
  const book = await lire(await file.arrayBuffer(), file.name, lang);
  if (colors) book.feuilles[0]!.lignes.forEach((row, r) => row.forEach((c) => Object.assign(c, { fond: r ? colors[c.t] : "#d9e1f2", gras: !r })));
  const data = comprendre(book);
  if (!data) throw new Illisible("vide");
  const el = data.vue === "planning" ? board(data) : list(data, words, lang, toast);

  // Son tableau, tel qu'il le connaît, à partir de ses en-têtes.
  const page = book.feuilles[data.feuille]!;
  const { ligne: top, colonne: left } = data.coin;
  const cell = (c: { t: string; fond?: string; encre?: string; gras?: boolean }): Cell | undefined => (c.t || c.fond ? { t: c.t, bg: c.fond, ink: c.encre, bold: c.gras } : undefined);
  const phone = innerWidth < 700;
  const sheet: Sheet = {
    file: file.name,
    formula: page.lignes[top]?.[left]?.t ?? "",
    tabs: book.feuilles.filter((f) => !f.cachee).map((f) => f.nom).slice(0, 6),
    widths: Array.from({ length: 40 }, (_, c) => Math.min(phone ? 130 : 260, Math.max(phone ? 58 : 70, (page.largeurs[left + c] ?? 11) * 7 + 6))),
    rows: page.lignes.slice(top, top + 60).map((row) => row.slice(left, left + 40).map(cell)),
  };
  return { el, sheet };
}
