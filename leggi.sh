#!/bin/bash
# Lettura dei bandi nuovi con Claude, da questo computer: scarica l'elenco, aggiunge i dettagli, lo rimanda.
# Se non c'è niente da leggere finisce subito, senza usare Claude.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
git pull --quiet --rebase --autostash
esito=0
node dettagli.mjs --elenco bandi.json --stato stato.json || esito=$?
if [ "$esito" != 0 ] && [ "$esito" != 2 ]; then exit "$esito"; fi
node --test prove/*.test.mjs > /dev/null || { echo "Prove non superate: niente è stato inviato"; git checkout -- bandi.json stato.json; exit 1; }
git add bandi.json stato.json
if git diff --cached --quiet; then echo "Niente di nuovo"; else
  git commit --quiet -m "Dettagli dei bandi nuovi"
  git pull --quiet --rebase
  git push --quiet
  echo "Elenco inviato"
fi
exit "$esito"
