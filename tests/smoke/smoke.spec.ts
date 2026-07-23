import { test } from '../../src/fixtures/qa-fixtures.js';
import { KNOWN_PAGES, BASE_URL, LOCALES } from '../../src/config/locales.js';
import { targetLocales } from '../../src/helpers/target-locales.js';

/**
 * Gate rápido antes do resto da suíte: home + 1ª página âncora carregam e
 * não estão em branco. Não substitui as suítes específicas — só evita
 * gastar tempo com o resto quando o básico já está quebrado.
 */
for (const code of targetLocales()) {
  const locale = LOCALES[code];
  const paths = [...new Set([`${locale.basePath}/`, ...KNOWN_PAGES[code].slice(0, 1)])];

  test.describe(`Smoke — locale ${code.toUpperCase()}`, () => {
    for (const path of paths) {
      const fullUrl = `${BASE_URL}${path}`;

      test(`${path} carrega e não está em branco`, async ({ page, reporter, viewportName }) => {
        const resp = await page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

        const status = resp?.status();
        if (status && status >= 400) {
          await reporter.report({
            category: 'http-error',
            title: `Página indisponível: HTTP ${status} (${path})`,
            userImpact: 'O usuário não consegue acessar a página.',
            returned: `HTTP ${status} ao acessar ${fullUrl}`,
            captureVideo: true,
            steps: [`Acessar ${fullUrl}`],
            url: fullUrl,
            locale: code,
            browser: 'chromium',
            viewport: viewportName,
            httpStatus: status,
          });
          return;
        }

        const bodyText = await page.locator('body').innerText().catch(() => '');
        if (bodyText.trim().length < 20) {
          await reporter.report({
            category: 'blank-page',
            title: `Página em branco: ${path}`,
            userImpact: 'O usuário abre a página e não encontra nenhum conteúdo.',
            returned: 'Corpo da página praticamente vazio (menos de 20 caracteres de texto visível)',
            captureVideo: true,
            steps: [`Acessar ${fullUrl}`, 'Observar a página em branco'],
            url: fullUrl,
            locale: code,
            browser: 'chromium',
            viewport: viewportName,
          });
        }

        test.info().annotations.push({ type: 'page-analyzed', description: fullUrl });
      });
    }
  });
}
