import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/**
 * Tout le texte du site, un fichier par langue (src/content/site/en.json, fr.json, zh.json).
 * Le schéma est vérifié au build : un champ oublié dans une langue fait échouer la publication.
 */
const text = z.string().min(1);

/**
 * Emploi du temps : [heure de début (17.5 = 17 h 30), ce que fait la personne à partir de là], dans l'ordre.
 * « * » : la raison du jour (`office`).
 */
const schedule = z.array(z.tuple([z.number().min(0).max(24), text])).min(1);
/** « MM-JJ », ou « lunar MM-JJ » (calendrier chinois). */
const day = z.string().regex(/^(lunar )?\d\d-\d\d$/);
/** Deux phrases, une par ligne. */
const lead = z.tuple([text, text]);

const site = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/site" }),
  schema: z.object({
    meta: z.object({ title: text, description: text, ogTitle: text, ogDescription: text }),
    header: z.object({ tag: text, client: text, languages: text }),
    /** « {name} n'est pas là. Son logiciel, si. » Les textes « Named » servent quand le visiteur a écrit un prénom. */
    hero: z.object({
      name: text, away: text, here: text, hereNamed: text, lead, leadNamed: lead,
      /** Quand la personne qui sait tout, c'est le visiteur : `words` sont ses réponses possibles (« moi »). */
      you: z.object({ words: z.array(text).min(1), name: text, away: text, here: text, status: text, lead }),
    }),
    contact: z.object({
      /** La question du champ : le prénom du titre est sa réponse. */
      ask: text,
      button: text, buttonNamed: text, buttonYou: text, on: text, mail: text,
      message: text.refine((s) => s.includes("{name}"), "doit contenir {name}"), messageYou: text, messageEmpty: text, subject: text,
    }),
    /** À côté du point jaune : ce que fait la personne, à l'heure où on lit. */
    status: z.object({
      slider: text,
      /** L'emploi du temps de chaque jour, du dimanche au samedi. */
      days: z.array(z.enum(["week", "saturday", "sunday"])).length(7),
      /** Pourquoi elle n'est pas là aux heures de bureau, du dimanche au samedi. Jamais un pointage : la vie. */
      office: z.array(z.string()).length(7).optional(),
      week: schedule, saturday: schedule.optional(), sunday: schedule.optional(),
      /** Jours à part, prioritaires pendant ces heures. */
      special: z.array(z.object({ from: day, to: day, hours: z.tuple([z.number(), z.number()]), text })),
    }),
    /**
     * À côté du point vert : ce que le logiciel vient de répondre, selon l'heure : [heure de début, identifiant de la
     * démo dans le portail, question, réponse]. La réponse se lit vraiment sur la capture que la question ouvre. Une
     * démo sans réponse n'apparaît qu'en passant d'un logiciel à l'autre.
     */
    answers: z.array(z.tuple([z.number().min(0).max(24), z.string(), text, text])),
    proof: z.object({ open: text, note: text, next: text, close: text, list: text }),
    footer: z.object({ city: text, legal: text }),
    notFound: z.object({ title: text, name: text, away: text, here: text, back: text }),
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
