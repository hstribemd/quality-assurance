import type { Page, Locator, Browser } from '@playwright/test';
import { EvidenceCollector } from '../core/evidence-collector.js';
import { severityFor } from '../helpers/severity.js';
import type { DefectCategory, Defect, Severity } from '../core/types.js';
import { PageLogs } from '../helpers/page-logs.js';

export interface ReportArgs {
  category: DefectCategory;
  title: string;
  /** contexto manual; se omitido, é gerado automaticamente a partir dos demais campos */
  context?: string;
  userImpact: string;
  /** o que a automação recebeu/observou */
  returned: string;
  steps: string[];
  url: string;
  sourceUrl?: string;
  locale?: string;
  browser: string;
  viewport: string;
  locator?: Locator;
  severity?: Severity;
  httpStatus?: number;
  meta?: Record<string, unknown>;
  /**
   * Gravar vídeo de reprodução isolado (abre novo contexto, navega source → error, fecha).
   * Padrão: false — ativar explicitamente nos specs onde há interação do usuário
   * (clickables, user-journey). O crawler NÃO grava vídeo — só screenshot + contexto.
   */
  captureVideo?: boolean;
}

/** gera contexto legível automaticamente quando o spec não fornece um explícito */
function autoContext(args: ReportArgs): string {
  const loc = args.locale?.toUpperCase() ?? 'BR';
  const readable = (u: string) => {
    try {
      return decodeURIComponent(new URL(u).pathname);
    } catch {
      return u;
    }
  };

  switch (args.category) {
    case 'http-error':
      return (
        `A página "${readable(args.url)}" (${loc}) não abre: retorna HTTP ${args.httpStatus ?? 'erro de servidor'}. ` +
        (args.sourceUrl ? `Chega-se nela a partir de ${args.sourceUrl}.` : '')
      );

    case 'broken-link': {
      const linkText = (args.meta as Record<string, unknown> | undefined)?.linkText as string | undefined;
      const external = (args.meta as Record<string, unknown> | undefined)?.external as boolean | undefined;
      return (
        `Na página "${readable(args.sourceUrl ?? args.url)}" (${loc}), o link ` +
        `${linkText ? `"${linkText}" ` : ''}${external ? 'externo ' : ''}` +
        `leva para "${readable(args.url)}", que retorna HTTP ${args.httpStatus ?? 'erro'}. ` +
        'Quem clica cai numa página de erro.'
      );
    }

    case 'dead-button':
      return (
        `O botão "${(args.meta as Record<string, unknown> | undefined)?.label ?? 'sem rótulo'}" (${loc}) ` +
        'não faz nada ao ser clicado: a URL não muda, nada abre e a tela não reage. Está na interface, mas não funciona.'
      );

    case 'image-not-loading':
      return (
        `Uma imagem não carrega na página "${readable(args.url)}" (${loc}) — aparece o ícone de imagem quebrada. ` +
        `Recurso: ${(args.meta as Record<string, unknown> | undefined)?.src ?? '—'}.`
      );

    case 'infinite-loader':
      return (
        `A página "${readable(args.url)}" (${loc}) fica travada carregando: o spinner/skeleton nunca some ` +
        'e o conteúdo não aparece.'
      );

    case 'slow-page':
      return (
        `A página "${readable(args.url)}" (${loc}) demora demais para ficar utilizável. ${args.returned}.`
      );

    case 'navigation-error':
      return (
        `Ao tentar abrir "${readable(args.url)}" (${loc}), a navegação falha: ${args.returned}. ` +
        (args.sourceUrl ? `Origem: ${args.sourceUrl}.` : '')
      );

    case 'responsive-failure':
      return (
        `O layout da página "${readable(args.url)}" quebra no viewport "${args.viewport}". ${args.returned}`
      );

    case 'visual-regression':
      return (
        `A página "${readable(args.url)}" (${loc}) mudou visualmente em relação à baseline aprovada ` +
        `no viewport "${args.viewport}" — layout, cores ou posicionamento diferentes. Precisa de conferência manual.`
      );

    default:
      return (
        `Problema em "${readable(args.url)}" (${loc}). ${args.returned}`
      );
  }
}

export class DefectReporter {
  readonly registered: Defect[] = [];

  constructor(
    private page: Page | undefined,
    private logs?: PageLogs,
    private browserInstance?: Browser,
  ) {}

  async report(args: ReportArgs): Promise<Defect> {
    const severity = args.severity ?? severityFor(args.category, { httpStatus: args.httpStatus });
    const context = args.context ?? autoContext(args);
    const defect = await EvidenceCollector.capture(
      this.page,
      {
        title: args.title,
        category: args.category,
        severity,
        context,
        userImpact: args.userImpact,
        returned: args.returned,
        steps: args.steps,
        url: args.url,
        sourceUrl: args.sourceUrl,
        locale: args.locale,
        browser: args.browser,
        viewport: args.viewport,
        locator: args.locator,
        meta: args.meta,
      },
      this.logs?.all() ?? [],
      args.captureVideo ? this.browserInstance : undefined,
    );
    this.registered.push(defect);
    return defect;
  }
}
