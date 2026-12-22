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
    header: z.object({ signIn: text, languages: text }),
    /** Le titre, ligne par ligne. */
    hero: z.object({ title: z.array(text).min(1), lead: text,
      /** À la place de `lead`, sur les petits écrans. */
      short: text }),
    field: z.object({ label: text, send: text, sendOn: text, mail: text, mailSubject: text, defaultMessage: text }),
    stage: z.object({
      examples: text, note: text, pause: text, play: text, next: text, yoursPhrase: text,
      /** Sous l'écran, [en clair, en gris] : au tour du visiteur, puis une fois son message parti. */
      yours: z.tuple([text, text]), done: z.tuple([text, text]),
    }),
    /** La phrase tapée avant chaque logiciel, par identifiant de démo. Absente : on tape le nom de la démo. */
    phrases: z.record(z.string(), text),
    footer: z.object({ trust: text, legal: text }),
    notFound: z.object({ title: text, description: text, back: text }),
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
