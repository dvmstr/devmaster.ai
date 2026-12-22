#!/bin/sh
# Chaque nuit, sur le serveur des démos : photographie les démos qui ont changé, ou dont les photos ont une semaine, et les
# envoie au portail, qui republie le site. Lancé par /srv/ops/vitrine, qui donne le jeton du portail (PORTAL_TOKEN), garde ce
# dépôt à jour et prévient par e-mail si une démo n'a pas pu être prise.
set -eu
cd "$(dirname "$0")"
# Son navigateur à lui, rangé avec lui : ni partagé avec d'autres projets, ni effacé par leurs installations.
export PLAYWRIGHT_BROWSERS_PATH=0
export OUT="${OUT:-$HOME/.local/state/vitrine/photos}" STATE="${STATE:-$HOME/.local/state/vitrine/envoyees.json}"
npm ci --silent --no-audit --no-fund
node_modules/.bin/playwright-core install --only-shell chromium >/dev/null
exec node robot.mjs --due --send "$@"
