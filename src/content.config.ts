import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/**
 * Tout le texte du site, un fichier par langue (src/content/site/en.json, fr.json, zh.json).
 * Le schéma est vérifié au build : un champ oublié dans une langue fait échouer la publication.
 */
const text = z.string().min(1);

/** Une scène du film : un titre, une phrase. */
const beat = z.object({ title: text, text });
/** Un logiciel du portail, tel que le film le raconte : ce que le client aurait écrit sur sa touche, pour qui, et les touches ajoutées ensuite. */
const demo = z.object({ need: text.max(34), legend: text, grow: z.array(text.max(14)).length(7) });

const site = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/site" }),
  schema: z.object({
    meta: z.object({ title: text, description: text, ogTitle: text, ogDescription: text }),
    header: z.object({ tag: text, client: text, languages: text }),
    /** Le film, dans l'ordre : le besoin, le logiciel, l'essai, la suite, puis « à vous ». `sent` : le visiteur a appuyé. */
    beats: z.object({ need: beat, software: beat, trial: beat, growth: beat, yours: beat, sent: beat }),
    /** Les quatre repères du film, sur les touches du bas. */
    steps: z.array(text.max(16)).length(4),
    key: z.object({
      /** Nom du champ, pour les lecteurs d'écran ; ce que dit le trou au début du film, puis quand c'est au visiteur ; le bouton au bout de la touche. */
      label: text, empty: text, write: text, press: text,
      /** Deux besoins d'autres métiers, essayés au début du film avant celui du logiciel montré. */
      tries: z.array(text.max(26)).length(2),
      /** Ce que le trou propose à voix basse quand personne n'écrit. */
      ideas: z.array(text.max(34)).min(4),
    }),
    /** Par identifiant de démo dans le portail. Une démo sans texte ici n'entre pas dans le film. */
    demos: z.record(z.string(), demo),
    send: z.object({
      button: text, mail: text, edit: text, direct: text, subject: text,
      message: text.refine((s) => s.includes("{button}"), "doit contenir {button}"),
    }),
    film: z.object({ steps: text, pause: text, play: text, another: text }),
    footer: z.object({ trust: text, legal: text }),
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
