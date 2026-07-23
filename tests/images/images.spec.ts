import { test } from '../../src/fixtures/qa-fixtures.js';
import { KNOWN_PAGES, BASE_URL } from '../../src/config/locales.js';
import { targetLocales } from '../../src/helpers/target-locales.js';
import { DomInspector } from '../../src/helpers/dom-inspector.js';

for (const code of targetLocales()) {

  test.describe(`Imagens — locale ${code.toUpperCase()}`, () => {
    for (const path of KNOWN_PAGES[code]) {
      const fullUrl = `${BASE_URL}${path}`;

      test(`imagens carregam corretamente em ${path}`, async ({ page, reporter, viewportName }) => {
        await page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

        const brokenImgs = await DomInspector.findBrokenImages(page);
        for (const img of brokenImgs) {
          await reporter.report({
            category: 'image-not-loading',
            title: `Imagem não carrega em ${path}`,
            userImpact: 'O usuário vê um espaço quebrado onde deveria haver uma imagem.',
            returned: `Imagem não carregou: ${img.src}`,
            steps: [`Acessar ${fullUrl}`, `Observar a imagem quebrada (${img.src})`],
            url: fullUrl,
            locale: code,
            browser: 'chromium',
            viewport: viewportName,
            meta: { src: img.src },
          });
        }

        test.info().annotations.push({ type: 'page-analyzed', description: fullUrl });
      });
    }
  });
}
