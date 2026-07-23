import { test, expect } from '../../src/fixtures/qa-fixtures.js';
import { LOCALES, BASE_URL } from '../../src/config/locales.js';
import { targetLocales } from '../../src/helpers/target-locales.js';

/**
 * Regressão visual: snapshot da home por viewport (detecta alterações
 * inesperadas/desalinhamento). maxDiffPixelRatio tolera antialiasing.
 * Sem baseline, o Playwright cria os snapshots no lugar de comparar
 * (primeira execução). Pulado quando SKIP_SNAPSHOTS=1.
 */
for (const code of targetLocales()) {
  const locale = LOCALES[code];

  test.describe(`Visual — ${code.toUpperCase()}`, () => {
    test(`home bate com a baseline visual [${code}]`, async ({ page, viewportName }) => {
      test.skip(process.env.SKIP_SNAPSHOTS === '1', 'SKIP_SNAPSHOTS=1');
      void viewportName;

      await page.goto(`${BASE_URL}${locale.basePath}/`, { waitUntil: 'networkidle' }).catch(() => undefined);

      await expect(page).toHaveScreenshot(`home-${code}.png`, {
        fullPage: true,
        maxDiffPixelRatio: 0.02,
        animations: 'disabled',
      });
    });
  });
}
