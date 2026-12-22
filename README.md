# Devmaster — site vitrine (devmaster.ai)

Site de **Devmaster** (logiciels sur mesure pour les PME), en anglais (`/`), français (`/fr/`) et chinois (`/zh/`).

## En bref

| | |
|---|---|
| Outil | [Astro 7](https://astro.build) : chaque page est générée en HTML complet au moment de la publication |
| Page | tout tient dans **un écran**, sans défilement, sur ordinateur comme sur téléphone ; à part, seulement les mentions légales et la 404 |
| Image | dessinée en direct par la carte graphique (WebGL2), sans aucune bibliothèque |
| Contenu | fichiers JSON par langue dans `src/content/` ; captures des logiciels dans `src/assets/film/` |
| Hébergement | Netlify (statique) : chaque push sur `main` publie le site ; chaque pull request a son aperçu |
| Sécurité | politique de contenu (CSP) par empreintes générée par Astro + en-têtes dans `public/_headers` |

## L'idée

« **Il vous manque un bouton.** » Un mur de touches noires, la lumière derrière, et une touche qui manque. La page raconte
Devmaster en un petit film joué dans ce mur, puis laisse la main au visiteur.

| Scène | On lit | On voit |
|---|---|---|
| 1 | Il vous manque un bouton. | le mur est complet, une touche tombe ; trois besoins de trois clients s'écrivent dans le trou |
| 2 | On en fait un logiciel. | la touche s'enfonce, la vague part, le logiciel de ce client sort du mur ; puis ceux des deux autres |
| 3 | Vous l'essayez avant de signer. | un doigt touche l'écran, et le logiciel répond |
| 4 | Un bouton en amène un autre. | d'autres touches s'allument : le logiciel grandit |
| 5 | On commence par lequel ? | le trou se rouvre et attend ; il propose des idées à voix basse |
| 6 | Il ne manque plus que vous. | le bouton du visiteur entre dans le mur : noir, puis toute la lumière repart de lui |

Tout ce qu'on touche est une touche du mur : les repères du film, « Un autre » logiciel, l'envoi. Le message part sur
WhatsApp, ou par e-mail ; la page chinoise n'offre que l'e-mail (WhatsApp est bloqué en Chine). « Espace client » mène au
portail, qui ouvre directement l'espace d'un client déjà connecté.

**Pour la prospection** : `devmaster.ai/fr/#Relancer les impayés` ouvre la page avec ce bouton déjà écrit. Le prospect n'a
plus qu'à appuyer.

## Modifier un texte

Tout le texte de l'accueil est dans **`src/content/site/en.json`, `fr.json`, `zh.json`**, et les mentions légales dans
**`src/content/legal/<langue>.json`**. La structure est vérifiée à la publication : un champ manquant ou trop long dans
une langue bloque le build avec un message clair, le site en ligne n'est jamais cassé. Coordonnées (e-mail, WhatsApp,
hébergeur) : `src/lib/site.ts`.

- **Les titres se lisent d'affilée**, comme une seule histoire : en changer un, c'est relire les six.
- **La scène 3 dit l'offre exacte** : une première version, essayée avant de signer le devis. L'audit est payant : ne
  jamais écrire « gratuit ».
- **`key.ideas`** : ce que le trou propose quand personne n'écrit.
- En chinois, un titre ne se coupe qu'à la ponctuation, ou à l'espace invisible (`\u200b`) placée dans le texte.

## Les logiciels du film

Ce sont des **exemples**, pas un catalogue : trois passent dans le film, « Un autre » montre les suivants. Ni liste, ni
compteur. Deux changent à chaque visite ; le **dernier** de la liste ferme toujours le film, c'est lui qu'on essaie : y
garder le plus spectaculaire.

Un logiciel entre dans le film d'une langue s'il a :

1. **l'accord du portail** : dans son administration, *Catalogue → une démo → encadré « Site devmaster.ai »*, « Afficher ».
   À la construction, `src/lib/demos.ts` lit `GET https://portal.devmaster.ai/api/showcase` (public). Si le portail ne
   répond pas, la publication **en production échoue** et Netlify garde le site en ligne ; en local ou en aperçu, tous les
   logiciels ci-dessous sont montrés ;
2. **ses mots**, dans `demos` de cette langue : ce que le client aurait écrit sur sa touche (`need`, écrit dans le trou au
   début du film), pour quel métier (`legend`, jamais le nom du produit : on croirait que Devmaster le vend), les deux en
   une ligne (`line`), et sept touches ajoutées ensuite (`grow`). L'ordre du fichier est celui du film ;
3. **ses captures**, dans `src/assets/film/` : `<démo>-<langue>-<a|b>-<d|m>.webp`. `a`, l'accueil de l'app ; `b`, ce qu'on
   voit après **un vrai clic** ; `d`, ordinateur (fenêtre 1120×700, densité 2) ; `m`, téléphone (390×600, densité 3). La
   position du clic, en parts de la capture `a`, est dans `clics.json`. Si l'app ne parle pas cette langue, le site prend
   l'anglais, puis le français.

Refaire une capture : la méthode est dans `~/ai-config/skills/setup-demo/SKILL.md` (photographier une démo depuis le
serveur, en lecture seule). Rien de gênant à l'écran : ni bandeau de démo, ni note technique, ni conversation.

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
  assets/film/                captures des logiciels du film, et position des clics
  pages/[...locale]/          accueil (index.astro) et mentions légales, en / fr / zh
  scripts/wall.ts             le mur : touches, lumière, vagues, perspective (WebGL2)
  scripts/home.ts             le film, la saisie, l'envoi ; pose la page sur le mur
  layouts/Base.astro          <head> : SEO, langues alternatives, données structurées, police
  lib/                        langues (i18n.ts), coordonnées (site.ts), accord du portail (demos.ts)
  styles/global.css           base commune : couleurs, police, tailles des phrases
public/                       icônes, images de partage (og/), robots.txt, _headers, _redirects
scripts/                      génération des icônes (make-icons.mjs) et des images de partage (og/)
```

## Choix techniques à connaître

- **Une unité = une case du mur.** Chaque touche est un ressort, tiré par ses voisines. Hauteur et lumière sont calculées
  case par case dans `wall.ts`, puis envoyées à la carte graphique dans une petite texture. Coût : environ 1 ms de calcul
  par image.
- **La page est posée sur le mur** : `Wall.lay()` donne à un élément la perspective de sa touche (`matrix3d`). Les textes,
  les liens et les captures restent de vrais éléments, nets et accessibles.
- **Chaque scène fixe des poses**, des ressorts y mènent (`scenes` dans `home.ts`) : on peut sauter de l'une à l'autre à tout
  moment, et tourner le téléphone en plein film.
- **Fluide avant tout** : si l'appareil peine, l'image est calculée en moins de points ; si cela n'accélère rien (mode
  économie d'énergie), la qualité revient. Au repos, l'image se fige après une minute.
- **iPhone** : rien n'est `position: fixed` ni `sticky`. Safari coupe ces éléments au-dessus de sa barre d'adresse et peint
  lui-même le reste d'une couleur unie ; un contenu ordinaire continue sous la barre. Le mur dépasse donc la page en bas
  (`Wall.below`), et seulement là.
- **Sans WebGL**, la touche est dessinée par la page (`.flat`). **Avec « réduire les animations »**, pas de film : le trou
  attend. **Sans JavaScript**, toute l'histoire se lit de haut en bas et les liens marchent.
- **Langue** : à la racine, Netlify suit la langue du navigateur (`public/_redirects`) ; les liens du site vers l'anglais
  ajoutent `?lang=en`. Vraies pages par langue (`lang`, titre, description, `hreflang`, `sitemap-index.xml`, données
  structurées, image de partage). Mentions légales en `noindex`.
- **Police** : sur Mac et iPhone, la police système (San Francisco) ; ailleurs, Inter, incluse dans le site et chargée
  seulement si nécessaire.
- **Aucun appel externe** au chargement, ni cookie, ni traceur (le portail n'est appelé qu'à la construction). Le
  navigateur retient seulement le nombre de visites, pour changer de logiciel.
- **CSP** : ne pas ajouter d'attribut `style="…"` ni de script en ligne dans les gabarits : ils seraient bloqués.
  Les styles vont dans les blocs `<style>` (Astro les déclare).
- **Aperçus Netlify** : Netlify y pose son outil, 48 px fixes en bas de la page. La CSP en bloque le contenu, il n'en
  resterait qu'une bande blanche : `global.css` le cache. Il n'existe pas en production. Un test ne doit donc rien retirer
  d'un aperçu avant de le regarder.

## Images

- Icônes (favicon, apple-touch-icon, 192/512) : `node scripts/make-icons.mjs` à partir de
  `src/assets/brand/logo-source.png`.
- Images de partage `public/og/<langue>.jpg` (1200×630) : `scripts/og/make-og.mjs` photographie la page à l'instant où la
  touche manque. À relancer si le titre, la phrase ou la lumière changent.
