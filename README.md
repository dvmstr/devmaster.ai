# Devmaster — site vitrine (devmaster.ai)

Site de **Devmaster** (logiciels sur mesure pour les PME), en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Page | tout tient dans **un écran** (`100svh`), sur ordinateur comme sur téléphone ; à part, seulement les mentions légales et la 404 |
| Poids | un seul fichier d'environ 16 Ko compressé, plus la police Inter (48 Ko) hors Mac et iPhone ; ni image, ni bibliothèque |
| Contenu | fichiers JSON par langue dans `src/content/` ; les **logiciels montrés** viennent du portail client (voir plus bas) |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'idée

« **Nathalie n'est pas là. Son logiciel, si.** » Chaque entreprise a quelqu'un qui sait tout, et une phrase qu'elle
redoute. La page est cette phrase, et sa réponse.

- **« Chez vous, qui sait tout ? »** La question est posée au visiteur, et le prénom surligné en jaune est la réponse à
  compléter, comme dans un modèle de contrat. C'est un vrai champ : il écrit celui de sa Nathalie, et toute la page parle
  d'elle, jusqu'au message WhatsApp déjà commencé (« Quand Sylvie n'est pas là… »). S'il écrit « moi », la page le vouvoie.
- **Deux points, comme un statut de messagerie.** Jaune, elle est absente ; vert, son logiciel est disponible. À
  l'arrivée, le vert passe d'elle à lui, on lui pose une question, il répond.
- **L'heure est la vraie.** Son mur est éclairé comme chez le visiteur, à cette heure-là (soleil ou lune), avec l'ombre de
  son cactus, qui se passe d'elle aussi ; à côté du point jaune, ce qu'elle fait à ce moment. En tirant la lumière, on
  fait passer la journée.
- **La réponse s'ouvre** sur l'écran d'un vrai logiciel, où elle se lit.

À savoir : le prénom est aussi dans l'adresse. **`devmaster.ai/fr/#Sylvie`** ouvre la page au nom de Sylvie : utile pour
un message de prospection.

Le bouton écrit sur WhatsApp, l'enveloppe par e-mail ; la page chinoise n'offre que l'e-mail (WhatsApp est bloqué en
Chine). « Espace client » mène au portail, qui ouvre directement l'espace d'un client déjà connecté.

## Modifier un texte

Tout le texte de l'accueil est dans **`src/content/site/en.json`, `fr.json`, `zh.json`**, et les mentions légales dans
**`src/content/legal/<langue>.json`**. La structure est vérifiée à la publication : un champ manquant ou mal formé dans
une langue bloque le build avec un message clair, le site en ligne n'est jamais cassé. Coordonnées (e-mail, WhatsApp,
hébergeur) : `src/lib/site.ts`.

- **Le prénom peut être celui d'un homme, d'une femme, ou une fonction** (« le chef d'atelier ») : les textes `Named` ne
  disent ni « elle » ni « il ».
- **La phrase du bas dit l'offre exacte** : une première version, essayée avant de signer. Ne pas promettre plus.
- **`status`**, ce qu'elle fait : `[heure de début, texte]`, dans l'ordre (17.5 = 17 h 30). `week` pour la semaine, puis
  `saturday` et `sunday` ; `*` prend la raison du jour dans `office` (du dimanche au samedi) ; `special` pour les fêtes et
  les vacances (`MM-JJ`, ou `lunar MM-JJ` pour le calendrier chinois). La vie, jamais un pointage.
- **`answers`**, ce que répond le logiciel : `[heure de début, démo du portail, question, réponse]`. **La réponse doit se
  lire sur la capture que la question ouvre** : à vérifier quand une capture change dans le portail, avec `FOCUS` dans
  `index.astro` (où le téléphone s'ouvre en gros plan).

## Les logiciels montrés

Ce sont des **exemples**, pas un catalogue : un seul à la fois, derrière la réponse du moment, puis « Un autre ». Ni liste,
ni compteur. La page reste la même avec 6 ou 60 logiciels, chaque image n'étant chargée que si on l'ouvre.

Ils ne sont **pas** dans ce dépôt : le portail client (portal.devmaster.ai, dépôt `dvmstr/devmaster-portal`) est leur
seule source. Dans son administration, **Catalogue → une démo → encadré « Site devmaster.ai »** : la montrer ou non, et
son grand visuel (1600×1000 ou plus). L'ordre est celui du catalogue (**Réorganiser**). Chaque enregistrement republie le
site tout seul, en deux à trois minutes. Un nouveau projet apparaît donc sans rien toucher ici ; lui donner une question
dans `answers` lui ouvre aussi la page d'accueil.

À la construction, `src/lib/demos.ts` lit `GET https://portal.devmaster.ai/api/showcase` (public, sans jeton) ; les
visuels sont téléchargés, optimisés (AVIF, WebP) et servis par le site lui-même. Si le portail ne répond pas, la
publication **en production échoue** et Netlify garde le site en ligne tel quel ; en local ou en aperçu, la page est
construite sans logiciel, avec un avertissement. `PORTAL_URL` (facultatif) désigne un autre portail.

## Commandes

```bash
npm install
npm run dev      # http://localhost:4321, rechargement instantané
npm run check    # vérification des types + build complet (à lancer avant de publier)
npm run build    # site dans dist/
npm run preview  # sert dist/ en local
```

Node 22.12 ou plus récent (24 recommandé, voir `.nvmrc`).

## Organisation

```
src/
  content/                    textes (JSON par langue) — schéma dans src/content.config.ts
  components/Lockup.astro     la phrase et l'image : mur, ligne, points, arrivée (accueil et 404)
  pages/[...locale]/          accueil (index.astro) et mentions légales, en / fr / zh
  scripts/hour.js             l'heure du visiteur : lumière sur le mur, statut, réponse (en ligne, avant l'affichage)
  scripts/presence.ts         le prénom et le message, la lumière qu'on tire, les logiciels à ouvrir
  layouts/Base.astro          <head> : SEO, langues alternatives, données structurées, police
  lib/                        langues (i18n.ts), coordonnées (site.ts), logiciels du portail (demos.ts)
  styles/global.css           base commune : couleurs, police
public/                       icônes, images de partage (og/), robots.txt, _headers, _redirects
scripts/                      génération des icônes (make-icons.mjs) et des images de partage (og/)
```

## Choix techniques à connaître

- **La lumière est calculée**, pas photographiée : un petit canvas (380 points de large, 5 ms) agrandi par la page, puis le
  grain d'un enduit, fabriqué une fois et fondu en mode `exclusion`, qui le montre au soleil et l'efface à l'ombre.
  Elle ne touche jamais les lettres. Le cactus est cinq capsules et un pot (`CACTUS`) : garder les bras écartés, une ombre
  toute droite ressemble à autre chose. Rien n'est redessiné tant que l'heure ne change pas.
- **La taille du titre se déduit de la largeur des mots** (`--wn`, `--wa`, `--w1`, `--w2` dans `Lockup.astro`, en
  cadratins) : si le titre change dans une langue, y remettre ses largeurs, sinon il déborde ou rapetisse.
- **Le champ est posé derrière les lettres** : son texte est transparent, on ne voit de lui que le curseur et le jaune.
  Le titre reste donc un vrai texte, net partout.
- **Navigateurs** : vérifié dans Chromium, Firefox et WebKit (le moteur de Safari), styles compris jusqu'à iOS 15.
- **Langue** : à la racine, Netlify suit la langue du navigateur (`public/_redirects`) ; les liens du site vers l'anglais
  ajoutent `?lang=en`. Vraies pages par langue (`lang`, titre, description, `hreflang`, `sitemap-index.xml`, données
  structurées, image de partage). Mentions légales en `noindex`.
- **Police** : sur Mac et iPhone, la police système (San Francisco) ; ailleurs, Inter, incluse dans le site et chargée
  seulement si nécessaire.
- **Aucun appel externe** au chargement, ni cookie, ni traceur (le portail n'est appelé qu'à la construction). Sans
  JavaScript, la page est complète et le bouton écrit.
- **CSP** : ne pas ajouter d'attribut `style="…"` ni de script en ligne dans les gabarits : ils seraient bloqués.
  Les styles vont dans les blocs `<style>` (Astro les déclare). `hour.js` est l'exception : `src/lib/hour.ts` donne son
  empreinte, que chaque page qui s'en sert déclare.
- **Animations** : avec « réduire les animations », tout est en place d'emblée.

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.jpg` (1200×630) : `scripts/og/make-og.mjs` photographie la page. À relancer si le
  titre, la phrase ou la lumière changent.
