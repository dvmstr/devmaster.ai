import { z } from "astro/zod";

/**
 * L'accord du portail client pour les logiciels du film. Dans son administration (*Catalogue → une démo → « Site
 * devmaster.ai »*), on choisit ceux que ce site peut montrer ; chaque enregistrement republie le site. Il est lu une fois,
 * à la construction : GET https://portal.devmaster.ai/api/showcase (public, sans jeton). Les captures et les textes, eux,
 * sont dans ce dépôt (src/assets/film/, src/content/site/).
 *
 * Portail injoignable, ou rien à montrer : la construction de production ÉCHOUE, et Netlify garde le site en ligne tel
 * quel. Ailleurs (local, aperçus), tous les logiciels du dépôt sont montrés, avec un avertissement. PORTAL_URL désigne
 * un autre portail (http://localhost:3000).
 */
export const PORTAL = process.env.PORTAL_URL?.replace(/\/+$/, "") || "https://portal.devmaster.ai";

const demo = z.object({
  slug: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/),
  /** Ce que fait le logiciel : lu à la place de sa capture par les lecteurs d'écran. */
  summary: z.object({ en: z.string(), fr: z.string(), zh: z.string() }),
});
export type ShowcaseDemo = z.infer<typeof demo>;

let demos: Promise<ShowcaseDemo[]> | undefined;

async function read(): Promise<ShowcaseDemo[]> {
  const url = `${PORTAL}/api/showcase`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
  const parsed = z.object({ demos: z.array(demo).min(1) }).safeParse(await res.json());
  if (!parsed.success) throw new Error(`${url} : réponse inattendue (${parsed.error.issues[0]?.message ?? "invalide"})`);
  return parsed.data.demos;
}

/** Les logiciels que le portail permet de montrer ; liste vide : portail injoignable, hors production. */
export function showcaseDemos(): Promise<ShowcaseDemo[]> {
  demos ??= read().catch((e: unknown) => {
    const why = e instanceof Error ? e.message : String(e);
    if (process.env.CONTEXT === "production") throw new Error(`[démos] le portail est nécessaire pour publier : ${why}`);
    console.warn(`[démos] portail injoignable (${why}) : tous les logiciels du dépôt sont montrés`);
    return [];
  });
  return demos;
}
