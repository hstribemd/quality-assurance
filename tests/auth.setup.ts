import { test as setup, expect, type Page } from '@playwright/test';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { BASE_URL, LOCALES, type LocaleCode } from '../src/config/locales.js';
import { authConfig, authConfigured, authStatePath } from '../src/config/auth.js';

/**
 * Login project: faz o login REAL como o usuario faria — abre o site publico,
 * clica em "Entrar", e o site redireciona para o Keycloak (auth.tribemd.com).
 * Preenche e-mail + senha, volta para o site ja autenticado e salva a sessao
 * (storageState) para a suite publica reusar e crawlar o site LOGADO.
 *
 * Robustez incorporada do projeto qa-test:
 *  - dispensa o banner de cookies (que bloqueia o clique em "Entrar" no BR);
 *  - usa waitFor({state:'visible'}) em vez de isVisible (que e instantaneo e
 *    perde a corrida com a hidratacao do SPA);
 *  - fallback que monta a URL do Keycloak direto se o redirect nao acontecer;
 *  - trata a tela de consentimento (grant access) do Keycloak;
 *  - detecta sucesso pelo HOSTNAME (a URL de callback contem "iss=...authHost"
 *    como query param, o que faria um includes() dar falso-positivo);
 *  - cache de sessao: pula o login se o storageState estiver fresco (< 8h);
 *  - salva screenshot de evidencia quando o login falha.
 *
 * Sem credenciais (AUTH_USER/PASS ou QA_EMAIL/PASSWORD), o setup e pulado e a
 * suite roda anonima.
 */

const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8h

/** Sessao salva ainda e valida? (existe, tem cookies e e recente) */
async function sessionIsFresh(statePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(statePath);
    if (Date.now() - stat.mtimeMs > SESSION_MAX_AGE_MS) return false;
    const state = JSON.parse(await fs.readFile(statePath, 'utf-8'));
    return Array.isArray(state.cookies) && state.cookies.length > 0;
  } catch {
    return false;
  }
}

async function dismissCookieBanner(page: Page, selector: string) {
  const accept = page.locator(selector).first();
  if (await accept.waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false)) {
    await accept.click().catch(() => undefined);
    await page.waitForTimeout(500);
  }
}

setup('login keycloak no site publico', async ({ page }) => {
  setup.skip(!authConfigured(), 'AUTH_USER/AUTH_PASS (ou QA_EMAIL/QA_PASSWORD) nao configurados — site sera testado anonimo.');

  const cfg = authConfig();
  const code = ((process.env.QA_LOCALE ?? 'br').toLowerCase().trim()) as LocaleCode;
  const locale = LOCALES[code] ?? LOCALES.br;
  const homeUrl = `${BASE_URL}${locale.basePath}/`;
  const statePath = authStatePath();

  // 0) cache — se a sessao deste locale ainda esta fresca, nao reloga.
  if (await sessionIsFresh(statePath)) {
    setup.skip(true, `Sessao ${code} ainda fresca (< 8h) — reaproveitando ${statePath}.`);
    return;
  }

  // 1) abre o site publico no locale e dispensa o banner de cookies
  await page.goto(homeUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await dismissCookieBanner(page, cfg.cookieAccept);

  // 2) clica em "Entrar" — ESPERA o botao renderizar (SPA hidrata depois do load)
  const trigger = page.locator(cfg.loginTrigger).first();
  const triggerReady = await trigger.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false);
  if (triggerReady) {
    await trigger.click({ force: true }).catch(() => undefined);
  }

  // 3) aguarda chegar no Keycloak OU o formulario aparecer; senao, fallback direto
  const reached = await Promise.race([
    page.waitForURL((url) => url.host === cfg.authHost, { timeout: 15_000 }).then(() => true),
    page.locator(cfg.selectors.user).first().waitFor({ state: 'visible', timeout: 15_000 }).then(() => true),
  ]).catch(() => false);

  if (!reached) {
    const directUrl =
      `https://${cfg.authHost}/realms/TribeMD/protocol/openid-connect/auth` +
      `?client_id=${encodeURIComponent(cfg.clientId)}` +
      `&redirect_uri=${encodeURIComponent(homeUrl)}` +
      `&response_type=code&scope=openid&ui_locales=${encodeURIComponent(locale.expectedLang)}`;
    await page.goto(directUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => undefined);
  }

  // 4) preenche e submete o formulario (e-mail + senha)
  await page.locator(cfg.selectors.user).first().waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator(cfg.selectors.user).first().fill(cfg.user);
  await page.locator(cfg.selectors.pass).first().fill(cfg.pass);
  await page.locator(cfg.selectors.submit).first().click();

  // 5) apos submeter, o Keycloak pode: (a) voltar pro site, (b) pedir consentimento,
  //    (c) reexibir o form com erro de credenciais.
  const appHost = new URL(BASE_URL).host;
  const outcome = await Promise.race([
    page.waitForURL((url) => url.host === appHost, { timeout: 30_000 }).then(() => 'app' as const),
    page.locator(cfg.consentAccept).first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'consent' as const),
    page.locator(cfg.errorSelector).first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error' as const),
  ]).catch(() => 'timeout' as const);

  if (outcome === 'consent') {
    await page.locator(cfg.consentAccept).first().click().catch(() => undefined);
    await page.waitForURL((url) => url.host === appHost, { timeout: 30_000 });
  }

  // 6) confirma sucesso pelo HOSTNAME (nao por includes — o callback tem
  //    "iss=...authHost" como query param e daria falso-positivo).
  const onApp = (() => { try { return new URL(page.url()).host === appHost; } catch { return false; } })();
  if (!onApp) {
    const shotDir = path.resolve('evidencias', '_auth');
    await fs.mkdir(shotDir, { recursive: true });
    const shot = path.join(shotDir, `${code}-login-failure.png`);
    await page.screenshot({ path: shot, fullPage: true }).catch(() => undefined);
    const errText = await page.locator(cfg.errorSelector).first().textContent({ timeout: 2_000 }).catch(() => null);
    throw new Error(`Login nao concluido (${outcome}). ${errText?.trim() || `Preso em ${page.url()}`}. Evidencia: ${shot}`);
  }

  // aguarda a pagina estabilizar (sai do skeleton/loading)
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);

  // confirmacao extra: botao "Entrar" sumiu (independe de data-testid)
  const loginButtonGone = (await page.locator('text=/^entrar$/i').count()) === 0;
  if (!loginButtonGone) {
    await expect(
      page.locator(cfg.loggedInSelector),
      'nao encontrei o elemento de usuario logado — ajuste AUTH_LOGGEDIN_SELECTOR',
    ).toBeVisible({ timeout: 10_000 });
  }

  // 7) salva a sessao
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  await page.context().storageState({ path: statePath });
});
