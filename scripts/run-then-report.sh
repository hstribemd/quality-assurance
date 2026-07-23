#!/usr/bin/env bash
# Roda uma suite do Playwright e SEMPRE gera o dashboard depois — mesmo se a
# suite falhar (defeito real = build vermelho proposital), o dashboard tem que
# refletir o que foi achado, não deixar de ser gerado por causa disso.
set -uo pipefail

EXIT_CODE=0
npx playwright test "$@" || EXIT_CODE=$?
npm run report:dashboard || true

exit $EXIT_CODE
