#!/usr/bin/env bash
# Orquestra a auditoria completa (3 locales + 2 sites) sem abortar no primeiro
# defeito encontrado — cada etapa roda independente do resultado da anterior,
# e o dashboard unificado + publish no gh-pages sempre acontecem no final. O
# exit code final reflete se ALGUMA etapa encontrou defeito bloqueante
# (Critical/High), mesmo com tudo tendo rodado até o fim.
set -uo pipefail

EXIT_CODE=0

npm run clean

for LOC in br us es; do
  echo ""
  echo "############ locale: $LOC ############"
  QA_LOCALE="$LOC" npm run qa:locale || EXIT_CODE=$?
done

for SITE in proporhealth bcri; do
  echo ""
  echo "############ site: $SITE ############"
  npm run "qa:$SITE" || EXIT_CODE=$?
done

echo ""
echo "=== dashboard unificado ==="
npm run report:unified || EXIT_CODE=$?

npm run report:allure || true

echo ""
echo "=== publish gh-pages ==="
bash scripts/publish-gh-pages.sh || EXIT_CODE=$?

exit $EXIT_CODE
