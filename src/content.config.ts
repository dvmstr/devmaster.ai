import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/**
 * Tout le texte du site, un fichier par langue (src/content/site/en.json, fr.json, zh.json).
 * Le schéma est vérifié au build : un champ oublié dans une langue fait échouer la publication.
 */
const text = z.string().min(1);

const site = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/site" }),
  schema: z.object({
    meta: z.object({ title: text, description: text, ogTitle: text, ogDescription: text }),
    header: z.object({ client: text }),
    /** Le titre, en deux lignes au téléphone. */
    hero: z.object({ title: z.tuple([text, text]) }),
    /** Le nom de la rangée de métiers, pour qui ne la voit pas. */
    demos: text,
    /** L'Excel d'avant : ses noms de fichier ({t} : le titre de l'écran, {y} : l'année), et ce qui traîne autour du tableau. */
    excel: z.object({ files: z.array(text).min(1), notes: z.array(text).length(4) }),
    /** Le contact. `message` : ce qui est déjà écrit quand WhatsApp ou l'e-mail s'ouvre ({demo} : le métier qu'on regardait). */
    talk: z.object({ ask: text, mail: text, message: z.string().min(1), thanks: text, subject: text }),
    footer: z.object({ legal: text, languages: text }),
    notFound: z.object({ title: text, text, back: text }),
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

export const collections = { site, legal };
