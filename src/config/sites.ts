/**
 * Sites independentes (standalone) auditados pela plataforma.
 *
 * Diferente de tribemd.com — que tem UM domínio com prefixos de locale
 * (/br, /us, /es) e exige login — cada item aqui é um SITE PRÓPRIO:
 *   - domínio próprio (origin próprio)
 *   - SEM login (público, anônimo)
 *   - varredura do site INTEIRO (scopePrefix '/'), validando TODOS os links
 *
 * Isolamento de saída: cada site roda numa execução PRÓPRIA (uma por `key`),
 * gravando em reports/<key> e evidencias/<key> — exatamente como os locales,
 * via QA_LOCALE=<key>. A seleção do site na suíte é feita por QA_SITE=<key>.
 */

export interface SiteConfig {
  /** chave canônica — usada como diretório de saída e filtro no dashboard */
  key: string;
  /** nome amigável exibido no relatório */
  name: string;
  /** origin completo do site (sem barra final) */
  baseUrl: string;
}

export const SITES: SiteConfig[] = [
  { key: 'proporhealth', name: 'Propor Health', baseUrl: 'https://proporhealth.com.br' },
  { key: 'bcri', name: 'BCRI', baseUrl: 'https://bcri.org.br' },
];

export const ALL_SITE_KEYS: string[] = SITES.map((s) => s.key);

export function siteByKey(key: string): SiteConfig | undefined {
  return SITES.find((s) => s.key === key.toLowerCase().trim());
}

/**
 * Resolve qual site a suíte de sites deve rodar (um por execução, para manter
 * o isolamento de saída por diretório). Espelha o contrato de targetLocales().
 *
 *   QA_SITE=proporhealth -> roda só o Propor Health
 *   QA_SITE=bcri         -> roda só o BCRI
 *   (não definida)       -> ERRO com instrução clara
 */
export function targetSites(): SiteConfig[] {
  const env = (process.env.QA_SITE ?? '').toLowerCase().trim();

  if (!env) {
    throw new Error(
      'QA_SITE não definido. Rode um site por vez para manter o isolamento:\n' +
        `  QA_SITE=${ALL_SITE_KEYS[0]} npm run qa:site   (valores: ${ALL_SITE_KEYS.join(', ')})\n` +
        'Para rodar todos em sequência (cada um isolado): npm run qa:sites',
    );
  }

  const site = siteByKey(env);
  if (!site) {
    throw new Error(
      `QA_SITE inválido: "${env}". Valores aceitos: ${ALL_SITE_KEYS.join(', ')}.`,
    );
  }

  return [site];
}
