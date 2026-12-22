import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/**
 * Tout le texte du site, un fichier par langue (src/content/site/en.json, fr.json, zh.json).
 * Le schéma est vérifié au build : un champ oublié dans une langue fait échouer la publication.
 */
const text = z.string().min(1);
const five = z.array(text).length(5);

const site = defineCollection({
  loader: glob({ pattern: "*.json", base: "./src/content/site" }),
  schema: z.object({
    meta: z.object({ title: text, description: text, ogTitle: text, ogDescription: text }),
    header: z.object({ client: text }),
    /** Le titre en trois morceaux : celui du milieu se touche, et rappelle l'Excel. */
    hero: z.object({ title: z.tuple([text, text, text]), text: z.tuple([text, text]), replay: text }),
    go: z.object({ label: text, write: text, message: text }),
    /** Le panneau qu'ouvre « Et le vôtre ? ». */
    choose: z.object({ title: text, open: text, safe: text, photo: text, message: text }),
    /** D'autres Excel, qu'on fait venir en tirant le nom : un fichier, ses lignes, et la couleur de certains mots. */
    more: z.array(z.object({ file: text, formula: text, tabs: z.array(text).length(3), rows: z.array(five).min(6), colors: z.record(text, z.string().regex(/^#[0-9a-f]{6}$/)) })).length(2),
    /** Après que le visiteur a ouvert son propre fichier. */
    yours: z.object({
      title: text, text: z.tuple([text, text]), talk: text, again: text, subject: text,
      message: text.refine((s) => s.includes("{file}"), "doit contenir {file}"),
    }),
    /** Les mots du petit logiciel. */
    app: z.object({ search: text, all: text, none: text, back: text, done: text, label: text }),
    /** Pourquoi un fichier ne s'ouvre pas (src/scripts/lire.ts). */
    errors: z.object({ format: text, protege: text, vide: text, casse: text, "trop-gros": text }),
    /**
     * L'Excel de l'accueil : un planning d'équipe, comme on en voit partout. {w} : numéro de la semaine ; {0} à {4} : les
     * dates du lundi au vendredi ; {m} : le mois.
     */
    sheet: z.object({
      file: text, formula: text, tabs: z.array(text).length(4), heading: text, days: five, short: five,
      /** Une personne : dans l'Excel, dans le logiciel, et ce que dit le logiciel quand son planning change. */
      team: z.array(z.tuple([text, text, text])).length(3),
      /** Les lieux, et qui y est quel jour : une lettre par case, un point si la personne est libre. */
      places: z.object({ p: text.max(7), l: text.max(7), h: text.max(7), e: text.max(7), o: text.max(8) }),
      plan: z.array(z.string().regex(/^[plheo.]{5}$/)).length(3),
      cells: z.array(five).length(3),
      closed: text,
      /**
       * La règle de la maison : une note rouge dans la marge de l'Excel, un interrupteur dans le logiciel. Elle sépare la
       * première et la troisième personne ; `told` : qui le logiciel prévient ; `no` : ce qu'il répond quand on insiste.
       */
      rule: z.object({ note: text, label: text, told: text, no: text }),
      /** Ce qui traîne autour : ligne, colonne, texte, allure (b gras, r rouge, y surligné, i italique). */
      notes: z.array(z.tuple([z.number(), z.number(), text, z.string()])),
    }),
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
