#!/usr/bin/env bash
# Roda todas as categorias de um locale (QA_LOCALE) em sequência, SEM abortar
# no primeiro defeito. Cada categoria falha o próprio teste de propósito
# quando encontra defeito High/Critical (severity-gate) — mas isso não deve
# impedir as demais categorias de rodar, nem o dashboard de ser gerado. Sem
# isso, um link quebrado achado em `qa:links` impedia `qa:images`, `qa:visual`
# etc. de sequer rodar.
set -uo pipefail

CATEGORIES=(smoke links images network api content responsive performance visual)
EXIT_CODE=0

for cat in "${CATEGORIES[@]}"; do
  echo ""
  echo "=== qa:$cat (locale=${QA_LOCALE:-?}) ==="
  npm run "qa:$cat" || EXIT_CODE=$?
done

echo ""
echo "=== dashboard (locale=${QA_LOCALE:-?}) ==="
npm run report:dashboard || true

exit $EXIT_CODE
