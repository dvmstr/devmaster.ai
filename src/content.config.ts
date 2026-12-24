import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { MOST, weigh } from "./lib/quote";

/**
 * Tout le texte du site, un fichier par langue (src/content/site/en.json, fr.json, zh.json).
 * Le schéma est vérifié au build : un champ oublié dans une langue fait échouer la publication.
 */
const text = z.string().min(1);

const site = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/site" }),
  schema: z.object({
    meta: z.object({ title: text, description: text, ogTitle: text, ogDescription: text }),
    /** Le portail, à droite ; à gauche, le menu : les langues, et les mentions légales. */
    header: z.object({ client: text, menu: text, legal: text }),
    /** Le titre, en deux lignes au téléphone. */
    hero: z.object({ title: z.tuple([text, text]) }),
    /** Le nom de la rangée de métiers, pour qui ne la voit pas. */
    demos: text,
    /** La signature d'un avis inventé, en attendant les vrais : elle le dit, toujours. */
    example: text,
    /** L'Excel d'avant : ses noms de fichier ({t} : le titre de l'écran, {y} : l'année), et ce qui traîne autour du tableau. */
    excel: z.object({ files: z.array(text).min(1), notes: z.array(text).length(4) }),
    /**
     * La barre. `ask` : son bouton ; `hint` : ce qu'elle attend ; `any` : l'idée d'une démo qui n'en a pas dans son guide ;
     * `message` : ce qui est déjà écrit pour qui n'a rien écrit ({demo} : le métier qu'on regardait).
     */
    talk: z.object({ ask: text, hint: text, label: text, any: text, mail: text, message: z.string().min(1), thanks: text, subject: text }),
    notFound: z.object({ title: text, text, back: text }),
  }),
});

/**
 * Ce que disent nos clients (src/content/reviews.json) : l'avis et sa signature, en trois langues, et la démo de leur métier.
 * `example` : une phrase inventée, en attendant ; elle n'a pas de signature à elle, la page écrit dessous qu'elle est inventée.
 */
const words = (most: number) => {
  const short = text.refine((s) => weigh(s) <= most, { error: `trop long : ${most} caractères au plus (${Math.floor(most / 2.4)} en chinois)` });
  return z.object({ fr: short, en: short, zh: short });
};
const reviews = defineCollection({
  loader: glob({ pattern: "reviews.json", base: "./src/content" }),
  schema: z.object({
    reviews: z.array(
      z
        .strictObject({ demo: text.optional(), text: words(MOST), who: words(48).optional(), example: z.boolean().default(false) })
        .refine((r) => r.example === !r.who, { error: "un vrai avis a une signature (who) ; un exemple n'en a pas, la page dit qu'il est inventé" }),
    ),
  }),
});

const legal = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/legal" }),
  schema: z.object({
    meta: z.object({ title: text, description: text }),
    backLink: text,
    pageTitle: text,
    sections: z.array(z.object({
      title: text,
      content: z.array(z.object({ label: z.string().optional(), text })).default([]),
      details: z.array(z.object({ label: z.string().optional(), text })).optional(),
      attribution: z.string().optional(),
      subsections: z.array(z.object({ title: text, content: z.array(z.object({ text })) })).optional(),
    })),
  }),
});

export const collections = { site, reviews, legal };
