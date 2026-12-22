#!/bin/sh
# Sur le serveur des démos, lancé par /srv/ops/vitrine, qui tient ce dépôt à jour, donne le jeton du portail (PORTAL_TOKEN) et
# prévient par e-mail si quelque chose n'a pas pu être pris. Les options vont au robot : --due chaque nuit, --new chaque heure.
set -eu
cd "$(dirname "$0")"
etat="$HOME/.local/state/vitrine"
export OUT="$etat/photos" STATE="$etat/envoyees.json"
# Son navigateur à lui : ni partagé avec d'autres projets, ni effacé par leurs installations, ni retéléchargé chaque nuit.
export PLAYWRIGHT_BROWSERS_PATH="$HOME/.local/share/vitrine/navigateur"
# Le jeton ne sert qu'à l'envoi : ni npm, ni le navigateur ne le voient.
jeton=${PORTAL_TOKEN:-}
unset PORTAL_TOKEN

npm ci --silent --no-audit --no-fund
node_modules/.bin/playwright-core install --only-shell chromium >/dev/null
code=0
node robot.mjs "$@" || code=1
PORTAL_TOKEN="$jeton" node send.mjs || code=1
exit "$code"
