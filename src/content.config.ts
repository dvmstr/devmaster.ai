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
    /** Les Excel au choix, et celui du visiteur. */
    files: z.object({ label: text, yours: text }),
    /** Le panneau où il ouvre le sien. */
    choose: z.object({ title: text, open: text, safe: text, photo: text, message: text }),
    /** Le titre, une fois qu'il l'a ouvert. */
    yours: text,
    /**
     * La bulle du bas. `lines` : l'idée qu'elle propose, selon la mini-appli qu'on regarde (la clé de l'exemple, ou `yours`) ;
     * elle tient sur une ligne au téléphone. `hello`, ou `tried` après son essai : ce qui la précède dans le message envoyé.
     */
    talk: z.object({
      ask: text, hello: z.string().min(1), tried: z.string().min(1), thanks: text, send: text, mail: text, offer: text, subject: text,
      lines: z.record(text, text.max(31)),
    }),
    /** Pourquoi un fichier ne s'ouvre pas (src/scripts/lire.ts), ou rien ne se charge. */
    errors: z.object({ format: text, protege: text, vide: text, casse: text, "trop-gros": text, reseau: text }),
    footer: z.object({ legal: text, languages: text }),
    notFound: z.object({ title: text, text, back: text }),
  }),
});

/** Les Excel d'exemple de l'accueil. Ce qu'un nombre veut dire dans chaque colonne : src/scripts/examples.ts. */
const examples = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/examples" }),
  schema: z.object({
    examples: z.array(
      z.object({
        key: text,
        name: text,
        file: text,
        formula: text,
        tabs: z.array(text).length(3),
        heading: text.optional(),
        columns: z.array(z.tuple([z.string(), z.enum(["text", "date", "money", "number"])])),
        rows: z.array(z.array(z.union([z.string(), z.number()]))),
        colors: z.record(text, z.string().regex(/^#[0-9a-f]{6}$/)),
        notes: z.tuple([text, text, text, text]),
      }),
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

export const collections = { site, examples, legal };
