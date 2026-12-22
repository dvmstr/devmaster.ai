# Devmaster — site vitrine (devmaster.ai)

Site de l'agence d'automatisation IA **Devmaster**, en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Page | tout tient dans **un écran** (`100svh`), sur ordinateur comme sur téléphone ; à part, seulement les mentions légales et la 404 |
| Scène | un voile de soie simulé en WebGL 2, sans bibliothèque ni framework : environ 9 Ko de script compressé |
| Contenu | fichiers JSON par langue dans `src/content/` ; les **logiciels montrés** viennent du portail client (voir plus bas) |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'idée

Le moment fort de notre métier est le dévoilement : le client essaie son logiciel avant de signer. La page **est** ce
moment. Le champ tape ce qui fait perdre du temps à une entreprise, le voile se lève sur le logiciel créé pour elle,
puis retombe. Après le premier logiciel, puis tous les trois, il reste posé : « Ici, le vôtre. » C'est au visiteur d'écrire, dans ce même
champ ; son message part sur WhatsApp ou par e-mail (la page chinoise n'offre que l'e-mail : WhatsApp y est bloqué).
« Espace client » mène au portail, qui ouvre directement l'espace d'un client déjà connecté.

## Modifier un texte

Tout le texte de l'accueil est dans **`src/content/site/en.json`, `fr.json`, `zh.json`**, et les mentions légales dans
**`src/content/legal/<langue>.json`**. La structure est vérifiée à la publication : un champ manquant ou mal formé dans
une langue bloque le build avec un message clair, le site en ligne n'est jamais cassé. Coordonnées (e-mail, WhatsApp,
hébergeur) : `src/lib/site.ts`.

## Les logiciels montrés

Ce sont des **exemples qui défilent**, pas un catalogue : ni liste, ni compteur, ni pastilles. La page reste la même
avec 6 ou 60 logiciels, chaque visuel n'étant chargé qu'à son tour.

Ils ne sont **pas** dans ce dépôt : le portail client (portal.devmaster.ai, dépôt `dvmstr/devmaster-portal`) est leur
seule source. Dans son administration, **Catalogue → une démo → encadré « Site devmaster.ai »** : la montrer ou non, et
son grand visuel (1600×1000 ou plus). L'ordre est celui du catalogue (**Réorganiser**), sauf le premier dévoilé, choisi dans
`src/lib/site.ts` (`openingDemo`) : il fait la première impression. Chaque enregistrement republie le site tout seul, en deux à trois minutes.

La phrase tapée avant un logiciel est dans `phrases`, par identifiant de démo, dans les trois fichiers de langue. Sans
phrase, la page tape le nom de la démo (« Cockpit hôtelier », tiré du nom) : un nouveau projet s'affiche donc sans rien toucher ici.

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
  pages/[...locale]/          accueil (index.astro : structure et styles) et mentions légales, en / fr / zh
  scripts/stage.ts            le déroulé : phrase tapée, dévoilement, champ, pause
  scripts/veil.ts             le voile : simulation du tissu, rendu WebGL 2, perspective de l'écran
  layouts/Base.astro          <head> : SEO, langues alternatives, données structurées, police
  lib/                        langues (i18n.ts), coordonnées (site.ts), logiciels du portail (demos.ts)
  styles/global.css           base commune : couleurs, police
public/                       icônes, images de partage (og/), robots.txt, _headers, _redirects
scripts/                      génération des icônes (make-icons.mjs) et des images de partage (og/)
```

## Choix techniques à connaître

- **Police** : sur Mac et iPhone, la police système (San Francisco), comme sur l'ancien site ; ailleurs, Inter
  (incluse dans le site, chargée seulement si nécessaire). La police « 1955 » de l'ancien dépôt était corrompue et ne
  s'est jamais affichée.
- **Aucun appel externe** au chargement : pas de Supabase, pas de Google Fonts, pas de traceur (le portail n'est
  appelé qu'à la construction). Sans JavaScript, la page est complète : l'écran s'affiche dévoilé, le champ envoie.
- **L'écran est une image de la page**, pas une texture : nette, dans le format et la taille choisis par le navigateur.
  Le canvas, au-dessus, ne dessine que le voile, le cadre et leurs ombres, avec la même perspective.
- **Rien ne tourne pour rien** : aucune image n'est calculée quand l'écran est dévoilé et que rien ne bouge.
- **SEO** : vraies pages par langue (`lang`, titre, description, `hreflang`, plan du site `sitemap-index.xml`,
  données structurées schema.org, image de partage par langue). Mentions légales en `noindex`.
- **CSP** : ne pas ajouter d'attribut `style="…"` ni de script en ligne dans les gabarits : ils seraient bloqués.
  Les styles vont dans les blocs `<style>` (Astro les déclare). `form-action` autorise WhatsApp et `mailto:`, où
  part le champ.
- **Animations** : avec « réduire les animations », sans carte graphique ou si elle ne suit pas, pas de voile ; on passe d'un logiciel à l'autre avec « › ».

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.png` (1200×630) : `scripts/og/make-og.mjs` photographie la page, voile à demi
  levé. À relancer si le titre ou le premier logiciel changent.
