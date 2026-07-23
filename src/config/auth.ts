/**
 * Configuracao da autenticacao via Keycloak (fluxo OIDC do TribeMD).
 *
 * Fluxo real: clicar em "Entrar" no site publico (tribemd.com/<locale>)
 * redireciona para auth.tribemd.com (realm TribeMD), e apos o login o Keycloak
 * devolve para o proprio site publico ja autenticado. Ou seja, o site logado e
 * deslogado e o MESMO; muda so a sessao. Por isso a automacao loga e depois
 * navega/crawla o proprio site publico com a sessao injetada.
 *
 * Tudo vem de variaveis de ambiente — nenhuma credencial fica no codigo.
 * Preencha um .env (NAO versionado) ou use secrets no CI:
 *
 *   AUTH_USER / QA_EMAIL      e-mail da conta de TESTE dedicada
 *   AUTH_PASS / QA_PASSWORD   senha da conta de teste
 *
 * (Os aliases QA_EMAIL/QA_PASSWORD existem para compatibilidade com o projeto
 *  qa-test, cujo login robusto foi incorporado aqui.)
 *
 * O ponto de entrada do login e o proprio site (botao "Entrar"); deixamos o site
 * disparar o redirect, como o usuario. Se o redirect nao acontecer, ha um
 * fallback que monta a URL do Keycloak diretamente.
 */
export interface AuthConfig {
  user: string;
  pass: string;
  /** seletor do botao/link "Entrar" no site publico que dispara o login */
  loginTrigger: string;
  /** seletores do formulario no auth.tribemd.com (Keycloak) */
  selectors: { user: string; pass: string; submit: string };
  /** host do Keycloak — usado para detectar "estou na tela de login" */
  authHost: string;
  /** seletor de elemento que so existe QUANDO logado (confirma sucesso) */
  loggedInSelector: string;
  /** botao de aceitar cookies (bloqueia o clique em "Entrar" no BR) */
  cookieAccept: string;
  /** botao da tela de consentimento do Keycloak (grant access) */
  consentAccept: string;
  /** seletores de mensagem de erro de credenciais no Keycloak */
  errorSelector: string;
  /** client_id do Keycloak — usado apenas no fallback de URL direta */
  clientId: string;
}

export function authConfig(): AuthConfig {
  return {
    user: process.env.AUTH_USER || process.env.QA_EMAIL || '',
    pass: process.env.AUTH_PASS || process.env.QA_PASSWORD || '',
    loginTrigger:
      process.env.AUTH_LOGIN_TRIGGER ??
      'button:has-text("Entrar"), button:has-text("Login"), button:has-text("Ingresar"), a[href*="auth.tribemd.com"], a:has-text("Entrar"), a:has-text("Login"), a:has-text("Ingresar")',
    selectors: {
      // Keycloak por padrao usa #username mesmo quando o label e "E-mail".
      user: process.env.AUTH_USER_SELECTOR || '#username, input[name="username"]',
      pass: process.env.AUTH_PASS_SELECTOR || '#password, input[name="password"]',
      // #kc-login e o id canonico do botao de submit do Keycloak — independe do
      // idioma (o tema mostra "Fazer login"/"Iniciar sesión"/"Sign in"). Usamos
      // seletores CSS puros porque o OR por virgula com :has-text nao e confiavel.
      submit: process.env.AUTH_SUBMIT_SELECTOR || '#kc-login, button[type="submit"], input[type="submit"]',
    },
    authHost: process.env.AUTH_HOST || 'auth.tribemd.com',
    loggedInSelector: process.env.AUTH_LOGGEDIN_SELECTOR || '[data-testid="user-menu"]',
    cookieAccept:
      process.env.AUTH_COOKIE_ACCEPT ??
      'button:has-text("Aceitar"), button:has-text("Accept"), button:has-text("Aceptar"), button[id*="accept"], button[class*="accept"]',
    consentAccept:
      process.env.AUTH_CONSENT_ACCEPT ??
      '#kc-login, [name="accept"], button:has-text("Yes"), button:has-text("Sim"), button:has-text("Sí")',
    errorSelector: process.env.AUTH_ERROR_SELECTOR || '#input-error, .alert-error, .kc-feedback-text, [class*="error"]',
    clientId: process.env.AUTH_CLIENT_ID || 'test-frontend',
  };
}

/** true somente quando ha credenciais minimas para tentar o login. */
export function authConfigured(): boolean {
  const c = authConfig();
  return Boolean(c.user && c.pass);
}

/** caminho do storageState (sessao salva) para o locale corrente. */
export function authStatePath(): string {
  const loc = (process.env.QA_LOCALE || 'default').toLowerCase().trim();
  return `.auth/state-${loc}.json`;
}
