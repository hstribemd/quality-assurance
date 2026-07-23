import { test } from '../../src/fixtures/qa-fixtures.js';
import { KNOWN_PAGES, BASE_URL } from '../../src/config/locales.js';
import { targetLocales } from '../../src/helpers/target-locales.js';

/**
 * Requisições de rede que falham (asset, script, css, xhr, fetch — qualquer
 * recurso). `pageLogs.failedRequests` já filtra domínios de terceiros.
 * Chamadas xhr/fetch especificamente (com status e tempo de resposta) são
 * cobertas com mais detalhe em `tests/api`.
 */
for (const code of targetLocales()) {

  test.describe(`Rede — locale ${code.toUpperCase()}`, () => {
    for (const path of KNOWN_PAGES[code]) {
      const fullUrl = `${BASE_URL}${path}`;

      test(`sem requisições falhadas em ${path}`, async ({ page, pageLogs, reporter, viewportName }) => {
        await page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

        if (pageLogs.failedRequests.length) {
          await reporter.report({
            category: 'network-error',
            title: `Requisição de rede falhou em ${path}`,
            userImpact: 'Um recurso da página (script, imagem, chamada) não carregou — pode quebrar funcionalidade.',
            returned: pageLogs.failedRequests.join('\n'),
            steps: [`Acessar ${fullUrl}`, 'Observar a aba de rede do navegador'],
            url: fullUrl,
            locale: code,
            browser: 'chromium',
            viewport: viewportName,
            meta: { count: pageLogs.failedRequests.length },
          });
        }

        test.info().annotations.push({ type: 'page-analyzed', description: fullUrl });
      });
    }
  });
}
