# Devmaster — site vitrine (devmaster.ai)

Site de **Devmaster** (logiciels sur mesure et automatisation IA), en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Pages | **un seul écran** : l'accueil ; les réalisations (`/demos/`, et une adresse par projet) sont le même écran, ouvert dessus ; `/legal/` à part |
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Styles | CSS simple, sans framework : `src/styles/global.css` (base commune), `src/styles/stage.css` (la scène de l'accueil), puis un bloc `<style>` par composant |
| Interactions | `src/scripts/home.ts` (le déroulé) et `src/scripts/glass/` (le verre en 3D, WebGL2, sans bibliothèque) : environ 17 Ko compressés en tout ; menu et contact fonctionnent sans JavaScript |
| Contenu | fichiers JSON par langue dans `src/content/` ; les **réalisations** viennent du portail client (voir plus bas) |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'écran

Un bloc de verre flotte devant le titre et le déforme. Une phrase s'écrit (« Je passe mes soirées à faire des devis. ») :
le bloc se découpe en plaques, qui s'assemblent en logiciel. Puis le verre redevient vierge : c'est la place du visiteur.
La barre comprend trois choses, dans les trois langues (`src/lib/match.ts`) :

- **un besoin** : un logiciel se compose à partir de ses mots, avec le projet réel le plus proche ; un bouton l'envoie sur
  WhatsApp ou par e-mail. Rien n'est transmis avant ce clic : l'analyse des mots se fait dans le navigateur ;
- **une question** (prix, délai, données, outils, arrêt, méthode) : la réponse s'affiche (`answers` dans `site/<langue>.json`) ;
- **un métier**, quand les réalisations sont ouvertes : le rail va au bon projet.

Ces logiciels sont des **illustrations** de besoins, pas un catalogue : leur nombre ne dépend pas de celui des projets.

- **Changer un texte** (phrase, nom, contenu d'une interface) : `src/content/scenes/<langue>.json`, dans les trois langues.
- **Reconnaître un mot de plus** : les racines par logiciel et par question dans `src/lib/match.ts`.
- **Ajouter un logiciel** : ses textes dans `scenes/*.json` et le schéma (`src/content.config.ts`), son composant dans
  `src/components/stage/`, sa ligne dans `src/lib/stage.ts` (ordre, plaques, couleurs, moment de la notification) et dans
  `Stage.astro`, puis la position de ses plaques dans `src/styles/stage.css` (ordinateur et téléphone).

### Comment ça bouge

- `home.ts` ne fait que changer d'état (`data-scene`, `data-state`, `data-faces`, `data-live`).
- **Le verre** : `glass/world.ts` lit la place des plaques dans `stage.css` et y envoie des ressorts ; `glass/shader.ts` suit
  la lumière à travers les plaques (réfraction, reflets, ombres) ; le contenu des interfaces reste du vrai texte, posé
  dessus au pixel près. Dès que plus rien ne bouge, une image fine est calculée et la carte graphique se repose ; après
  deux tours sans geste du visiteur, tout s'arrête.
- **Rapidité** : le titre et la barre s'affichent sans attendre le verre, chargé à part. Un essai de deux images au
  départ mesure l'appareil : trop lent (ou sans WebGL2), la même scène joue en CSS. Ensuite la finesse s'ajuste seule.
- **Animations réduites** (réglage du système) : scène CSS, sans défilement automatique. **Sans JavaScript** : le premier
  logiciel est affiché terminé, et le champ ouvre WhatsApp directement.
- La lueur existe deux fois avec la même formule : `.halo` dans `stage.css` et `halo()` dans `shader.ts`. Changer les deux.

## Modifier un texte

- Accueil, réponses, réalisations, navigation : **`src/content/site/en.json`, `fr.json`, `zh.json`**.
- Mentions légales : **`src/content/legal/<langue>.json`**.
- Coordonnées (e-mail, WhatsApp, hébergeur cité dans les mentions légales) : `src/lib/site.ts` (le numéro affiché est dans
  `site/<langue>.json`, clé `contact.phone`).

La structure est vérifiée à la publication : un champ manquant ou mal formé dans une langue bloque le build avec un message
clair, le site en ligne n'est jamais cassé. Les espaces insécables du français (« mot ? », « « mot » ») sont posées toutes
seules : écrire des espaces normales.

## Les réalisations (`/demos/`)

Elles ne sont **pas** dans ce dépôt : le portail client (portal.devmaster.ai, dépôt `dvmstr/devmaster-portal`) est leur
seule source. Dans son administration, **Catalogue → une démo → encadré « Site devmaster.ai »** : afficher ou non la
démo sur le site, son secteur et son grand visuel ; le nom et la présentation sont ceux de la
fiche, en/fr/zh. L'ordre est celui du catalogue (**Réorganiser**). Chaque enregistrement republie le site tout seul (build
hook Netlify) : il est à jour en deux à trois minutes.

Chaque réalisation a son adresse (`/fr/demos/<slug>/`) : c'est le lien à envoyer à un prospect du même métier. Il n'y a rien
à faire quand leur nombre augmente : le rail, la recherche et les adresses se construisent seuls.

À la construction, `src/lib/demos.ts` lit `GET https://portal.devmaster.ai/api/showcase` (public, sans jeton) ; les
visuels sont téléchargés puis optimisés (AVIF, WebP, JPEG) et servis par le site lui-même. Si le portail ne répond
pas (trois essais), la publication **en production échoue** et Netlify garde le site en ligne tel quel (jamais un site sans ses
réalisations) ; en local ou en aperçu, la liste est construite vide, avec un avertissement. `PORTAL_URL` (facultatif)
désigne un autre portail, par exemple un portail de développement.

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
  pages/[...locale]/  accueil, réalisations, mentions légales, générés pour en / fr / zh
  components/         Home.astro (l'écran), barre du haut, pied de page, icônes ; stage/ : la scène et ses logiciels
  layouts/Base.astro  <head> : SEO, langues alternatives, données structurées, police
  lib/                langues, coordonnées, réalisations, plaques de la scène, reconnaissance des mots
  scripts/            home.ts : le déroulé ; glass/ : le verre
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
- **Navigateurs** : à vérifier dans Chrome, Safari et Firefox après tout changement de la scène, avec et sans WebGL
  (`chromium --disable-3d-apis`). L'adresse `/fr/#lab` force le verre sur une machine sans carte graphique (captures).

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.png` (1200×630) : `scripts/og/make-og.mjs` photographie l'accueil et son bloc de
  verre ; à relancer si le titre ou le verre changent.
