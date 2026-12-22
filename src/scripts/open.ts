/**
 * Un Excel, compris, et l'application qu'on en fait. Le fichier d'un visiteur est lu ici, sur son appareil : rien n'est
 * envoyé. Chargé après la page, avec le lecteur et la mini-appli.
 */
import { drawing, workbook, type Example } from "./examples";
import { comprendre, type Liste, type Planning } from "./comprendre";
import { Illisible, lire } from "./lire";
import { picture, type Sheet } from "./sheet";

export { mount } from "./app";

export async function read(source: Example | File, lang: string, W: number): Promise<{ content: Liste | Planning; picture: Sheet; notes: string[] }> {
  const example = "key" in source ? source : undefined;
  // Avant de le charger en mémoire : une vidéo déposée par erreur n'y entre pas.
  if (source instanceof File && source.size > 20 * 2 ** 20) throw new Illisible("trop-gros");
  const book = example ? workbook(example, lang) : await lire(await (source as File).arrayBuffer(), (source as File).name, lang);
  const content = comprendre(book);
  if (!content) throw new Illisible("vide");
  return {
    content,
    picture: example ? drawing(example, lang, W) : picture(book, content.feuille, content.coin, W),
    // Ce qui est griffonné autour du tableau : « jamais Karim et Paul ensemble » devient une règle.
    notes: example?.notes ?? book.feuilles[content.feuille]!.lignes.flatMap((row) => row.flatMap(({ t }) => (t.length > 10 && t.length < 200 ? t : []))).slice(0, 400),
  };
}
