import type { Request } from '@playwright/test';
import { test } from '../../src/fixtures/qa-fixtures.js';
import { KNOWN_PAGES, BASE_URL } from '../../src/config/locales.js';
import { targetLocales } from '../../src/helpers/target-locales.js';
import { DETECTION_RULES } from '../../src/config/detection-rules.js';

const SLOW_RESPONSE_MS = 5_000;

function isNoise(url: string): boolean {
  if (DETECTION_RULES.ignore.thirdPartyDomains.some((d) => url.includes(d))) return true;
  return DETECTION_RULES.ignore.noisyApiPatterns.some((p) => p.test(url));
}

/**
 * Monitora as chamadas xhr/fetch que a própria página dispara (não há
 * endpoints de API fixos e documentados neste produto) — valida status e
 * tempo de resposta. Reaproveita o padrão de request/response do Playwright
 * em vez de request() direto, pois o alvo é o que o navegador chama de fato.
 */
for (const code of targetLocales()) {

  test.describe(`API (xhr/fetch) — locale ${code.toUpperCase()}`, () => {
    for (const path of KNOWN_PAGES[code]) {
      const fullUrl = `${BASE_URL}${path}`;

      test(`chamadas xhr/fetch saudáveis em ${path}`, async ({ page, reporter, viewportName }) => {
        const startedAt = new Map<Request, number>();

        page.on('request', (req) => {
          if (req.resourceType() === 'xhr' || req.resourceType() === 'fetch') {
            startedAt.set(req, Date.now());
          }
        });

        page.on('response', async (res) => {
          const req = res.request();
          if (req.resourceType() !== 'xhr' && req.resourceType() !== 'fetch') return;
          if (isNoise(res.url())) return;

          const start = startedAt.get(req);
          const elapsed = start ? Date.now() - start : undefined;
          const status = res.status();

          if (status >= 400) {
            await reporter.report({
              category: 'api-error',
              title: `Chamada de API retornou ${status} em ${path}`,
              userImpact: 'Uma chamada de dados falhou; a página pode exibir informação incompleta ou quebrada.',
              returned: `HTTP ${status} em ${req.method()} ${res.url()}`,
              steps: [`Acessar ${fullUrl}`, `Observar a chamada ${res.url()} na aba de rede`],
              url: fullUrl,
              locale: code,
              browser: 'chromium',
              viewport: viewportName,
              httpStatus: status,
              meta: { apiUrl: res.url(), method: req.method() },
            });
          } else if (elapsed && elapsed > SLOW_RESPONSE_MS) {
            await reporter.report({
              category: 'api-error',
              title: `Chamada de API lenta em ${path} (${elapsed}ms)`,
              userImpact: 'Uma chamada de dados demora demais; a página pode ficar travada esperando.',
              returned: `${req.method()} ${res.url()} levou ${elapsed}ms (limite: ${SLOW_RESPONSE_MS}ms)`,
              steps: [`Acessar ${fullUrl}`, `Cronometrar a chamada ${res.url()}`],
              url: fullUrl,
              locale: code,
              browser: 'chromium',
              viewport: viewportName,
              meta: { apiUrl: res.url(), method: req.method(), elapsedMs: elapsed },
            });
          }
        });

        await page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

        test.info().annotations.push({ type: 'page-analyzed', description: fullUrl });
      });
    }
  });
}
