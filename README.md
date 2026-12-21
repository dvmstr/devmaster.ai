# Devmaster — site vitrine (devmaster.ai)

Site de **Devmaster** (logiciels sur mesure et automatisation IA), en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Pages | l'accueil, sur **un seul écran** ; `/demos/` (réalisations) et une page par réalisation ; `/process/` (méthode et FAQ) ; `/legal/` |
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Styles | CSS simple, sans framework : `src/styles/global.css` (base commune), `src/styles/stage.css` (la scène de l'accueil), puis un bloc `<style>` par composant |
| Interactions | un seul script, sur l'accueil (`src/scripts/home.ts`, moins de 4 Ko compressé) ; menu, contact, FAQ et filtre fonctionnent sans JavaScript |
| Contenu | fichiers JSON par langue dans `src/content/` ; les **réalisations** viennent du portail client (voir plus bas) |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'accueil

Une phrase s'écrit (« Je passe mes soirées à faire des devis. »), le logiciel affiché s'ouvre en vue éclatée, ses plaques
se réorganisent, et un autre logiciel s'assemble puis travaille. Deux fois par tour, les plaques restent vierges : c'est
la place du visiteur. Il écrit sa phrase, un logiciel se compose à partir de ses mots, et un bouton l'envoie sur WhatsApp
(ou par e-mail). Rien n'est transmis avant ce clic : l'analyse des mots se fait dans le navigateur.

Ces logiciels sont des **illustrations** de besoins, pas un catalogue : leur nombre ne dépend pas de celui des projets.

- **Changer un texte** (phrase, nom, contenu d'une interface) : `src/content/scenes/<langue>.json`, dans les trois langues.
- **Reconnaître un mot de plus** : les racines par logiciel, toutes langues mêlées, dans `src/lib/match.ts`.
- **Ajouter un logiciel** : ses textes dans `scenes/*.json` et le schéma (`src/content.config.ts`), son composant dans
  `src/components/stage/`, sa ligne dans `src/lib/stage.ts` (ordre, plaques utilisées, moment de la notification) et dans
  `Stage.astro`, puis la position de ses plaques dans `src/styles/stage.css` (ordinateur et téléphone).
- **Comment ça bouge** : le script ne fait que changer `data-scene`, `data-state` et `data-live` ; tous les mouvements
  sont en CSS. Chaque plaque porte sa propre perspective (pas de `preserve-3d`), pour un rendu identique dans tous les
  navigateurs. Les tailles sont en `em` : 1 em = 1 unité de la scène.
- **Animations réduites** (réglage du système) : pas de défilement automatique, les points suffisent. **Sans JavaScript** :
  le premier logiciel est affiché terminé, et le champ ouvre WhatsApp directement.

## Modifier un texte

- Pages, navigation, FAQ : **`src/content/site/en.json`, `fr.json`, `zh.json`**.
- Mentions légales : **`src/content/legal/<langue>.json`**.
- Coordonnées (e-mail, WhatsApp, hébergeur cité dans les mentions légales) : `src/lib/site.ts` (le numéro affiché est dans
  `site/<langue>.json`, clé `contact.phone`).

La structure est vérifiée à la publication : un champ manquant ou mal formé dans une langue bloque le build avec un message
clair, le site en ligne n'est jamais cassé. Les espaces insécables du français (« mot ? », « « mot » ») sont posées toutes
seules : écrire des espaces normales.

## Les réalisations (`/demos/`)

Elles ne sont **pas** dans ce dépôt : le portail client (portal.devmaster.ai, dépôt `dvmstr/devmaster-portal`) est leur
seule source. Dans son administration, **Catalogue → une démo → encadré « Site devmaster.ai »** : afficher ou non la
démo sur le site, son secteur, ses solutions mises en avant et son grand visuel ; le nom et la présentation sont ceux de la
fiche, en/fr/zh. L'ordre est celui du catalogue (**Réorganiser**). Chaque enregistrement republie le site tout seul (build
hook Netlify) : il est à jour en deux à trois minutes.

Chaque réalisation a sa page (`/fr/demos/<slug>/`) : c'est l'adresse à envoyer à un prospect du même métier. Il n'y a rien
à faire quand leur nombre augmente : la liste, le filtre par besoin et les pages se construisent seuls.

À la construction, `src/lib/demos.ts` lit `GET https://portal.devmaster.ai/api/showcase` (public, sans jeton) ; les
visuels sont téléchargés puis optimisés (AVIF, WebP, JPEG) et servis par le site lui-même. Si le portail ne répond
pas, la publication **en production échoue** et Netlify garde le site en ligne tel quel (jamais un site sans ses
réalisations) ; en local ou en aperçu, la liste est construite vide, avec un avertissement. `PORTAL_URL` (facultatif)
désigne un autre portail, par exemple un portail de développement.

Les clés des besoins (`emails`, `leads`, `chatbots`, `crm`, `social`, `documents`, `reporting`, `recruitment`) sont les
mêmes des deux côtés (`src/lib/solutions.ts` ici, `src/config/showcase.ts` dans le portail) ; leurs titres sont dans
`site/<langue>.json`, clé `solutions`.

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
  content/            textes (JSON par langue) — schéma dans src/content.config.ts
  pages/[...locale]/  accueil, réalisations, méthode, mentions légales, générées pour en / fr / zh
  components/         barre du haut, pied de page, cartes, icônes ; stage/ : la scène et ses logiciels
  layouts/Base.astro  <head> : SEO, langues alternatives, données structurées, police
  lib/                langues, coordonnées, réalisations, plaques de la scène, reconnaissance des mots
  scripts/home.ts     le déroulé de l'accueil
  styles/             base commune et scène
public/               icônes, images de partage (og/), robots.txt, _headers, _redirects
scripts/              génération des icônes (make-icons.mjs) et des images de partage (og/)
```

## Choix techniques à connaître

- **Police** : sur Mac et iPhone, la police système (San Francisco) ; ailleurs, Inter à taille optique (incluse dans le
  site, chargée seulement si nécessaire).
- **Aucun appel externe** au chargement : ni Google Fonts, ni traceur (le portail n'est appelé qu'à la construction).
- **SEO** : vraies pages par langue (`lang`, titre, description, `hreflang`, plan du site `sitemap-index.xml`,
  données structurées schema.org, image de partage par langue). Mentions légales en `noindex`.
- **CSP** : ne pas ajouter d'attribut `style="…"` ni de script en ligne dans les gabarits : ils seraient bloqués. Les
  styles vont dans les blocs `<style>` des composants (Astro les déclare) ; un script peut changer `element.style`.
- **Navigateurs** : à vérifier dans Chrome, Safari et Firefox après tout changement de la scène.

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.png` (1200×630) : `scripts/og/make-og.mjs` photographie l'accueil ; à relancer si
  le titre ou le premier logiciel changent.
