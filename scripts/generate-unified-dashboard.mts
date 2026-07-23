import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Severity, DefectCategory } from '../src/core/types.js';
import { SITES } from '../src/config/sites.js';

// Importa o tipo Defect sem o DefectCollector (singleton por locale)
type Defect = Awaited<ReturnType<import('../src/core/defect-collector.js').DefectCollector['readAll']>>[number];

const ALL_LOCALES = ['br', 'us', 'es'];
// Alvos = locales do tribemd + sites independentes (cada um isolado em seu dir).
const ALL_TARGETS = [...ALL_LOCALES, ...SITES.map((s) => s.key)];

const SEV_ORDER: Record<Severity, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const SEV_COLOR: Record<Severity, string> = {
  Critical: '#C81E1E', High: '#D9600A', Medium: '#B07A10', Low: '#2E9E44',
};
const SEV_BG: Record<Severity, string> = {
  Critical: '#FCEBEB', High: '#FDF1E7', Medium: '#FBF5E6', Low: '#EBF7EF',
};
const SEV_PT: Record<Severity, string> = {
  Critical: 'Crítico', High: 'Alto', Medium: 'Médio', Low: 'Baixo',
};
const LOCALE_LABEL: Record<string, string> = {
  br: 'BR', us: 'US', es: 'ES',
  ...Object.fromEntries(SITES.map((s) => [s.key, s.name])),
};

const WHAT_TESTED: Record<DefectCategory, string> = {
  'broken-link': 'Cada link da página é requisitado via HTTP para confirmar que responde com sucesso (2xx) em vez de um código de erro.',
  'wrong-redirect': 'O link é seguido e verifica-se que o destino final é o esperado, sem redirecionamentos incorretos.',
  'page-unavailable': 'A URL é acessada e verifica-se que a página responde e carrega para o usuário.',
  'http-error': 'O crawler acessa a URL diretamente e registra o status HTTP retornado pelo servidor.',
  'image-not-loading': 'As imagens da página são inspecionadas no DOM para detectar as que carregaram com falha (naturalWidth = 0).',
  'dead-button': 'Cada elemento clicável do header/rodapé é clicado e observa-se se algo acontece (navegação, modal, aba nova ou mudança de DOM).',
  'broken-menu': 'O menu principal é inspecionado para confirmar que contém links de navegação funcionais.',
  'form-failure': 'O formulário é preenchido e submetido; verifica-se se a resposta é válida.',
  'navigation-error': 'A jornada de navegação é executada passo a passo e cada transição de página é verificada.',
  'truncated-text': 'Elementos de texto são medidos para detectar overflow ou corte por elipse não intencional.',
  'invisible-component': 'Blocos de conteúdo são verificados para garantir que estão visíveis e não ocultos por CSS.',
  'overlapping-elements': 'Elementos interativos são comparados por posição para detectar sobreposição que impediria cliques.',
  'blank-page': 'A página é carregada e verifica-se se conteúdo visível está presente (listagem de itens, título, etc.).',
  'infinite-loader': 'A página é carregada e aguarda-se até o limite; verifica-se se spinners/skeletons ainda estão visíveis.',
  'slow-page': 'O tempo até a página estabilizar (sem mais mudanças de DOM) é medido e comparado ao limite aceitável.',
  'translation-failure': 'O idioma do conteúdo é detectado e comparado ao locale esperado da página.',
  'locale-inconsistency': 'As seções de menu dos três locales (BR/US/ES) são comparadas para detectar ausências ou divergências.',
  'responsive-failure': 'A página é renderizada no viewport configurado e mede-se o overflow horizontal do documento.',
  'visual-regression': 'Um screenshot da página é comparado pixel a pixel com a baseline aprovada anteriormente.',
  'leaked-template': 'O HTML renderizado é inspecionado em busca de padrões de template ({{variavel}}, <%=%>, etc.) visíveis ao usuário.',
  'network-error': 'Todas as requisições de rede da página são monitoradas; falhas de carregamento de recursos (script, imagem, css, xhr) são registradas.',
  'api-error': 'As chamadas xhr/fetch disparadas pela página são monitoradas; status de erro (4xx/5xx) ou tempo de resposta acima do limite são registrados.',
};

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

function readableUrl(raw: string): string {
  try {
    const u = new URL(raw);
    ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','fbclid','gclid','ref','source'].forEach((p) => u.searchParams.delete(p));
    return decodeURIComponent(u.toString());
  } catch { return raw; }
}

function linkifyText(text: string): string {
  return text.split(/(https?:\/\/\S+)/g).map((part, i) =>
    i % 2 === 0
      ? esc(part)
      : `<a href="${esc(part)}" target="_blank" rel="noopener noreferrer" class="step-link">${esc(part)}</a>`
  ).join('');
}

async function imgDataUri(rel?: string): Promise<string | null> {
  if (!rel) return null;
  try { return `data:image/png;base64,${(await fs.readFile(rel)).toString('base64')}`; }
  catch { return null; }
}

async function readDefects(): Promise<Defect[]> {
  const all: Defect[] = [];
  for (const locale of ALL_TARGETS) {
    const dir = path.resolve('evidencias', locale);
    try {
      const entries = await fs.readdir(dir);
      for (const e of entries) {
        try {
          const raw = await fs.readFile(path.join(dir, e, 'defect.json'), 'utf-8');
          all.push(JSON.parse(raw) as Defect);
        } catch { /* pasta sem defect.json */ }
      }
    } catch { /* locale sem evidencias */ }
  }
  return all.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || a.id.localeCompare(b.id));
}

async function readTotalPages(): Promise<number> {
  let total = 0;
  for (const locale of ALL_TARGETS) {
    try {
      const meta = JSON.parse(await fs.readFile(path.resolve('reports', locale, 'run-meta.json'), 'utf-8'));
      total += meta.pages ?? 0;
    } catch { /* sem meta */ }
  }
  return total;
}

async function main(): Promise<void> {
  const defects = await readDefects();
  const totalPages = await readTotalPages();
  const counts: Record<Severity, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const localeCounts: Record<string, number> = Object.fromEntries(ALL_TARGETS.map((t) => [t, 0]));
  defects.forEach((d) => {
    counts[d.severity]++;
    if (d.locale) localeCounts[d.locale.toLowerCase()] = (localeCounts[d.locale.toLowerCase()] ?? 0) + 1;
  });

  // Status banner
  let bannerCls: string;
  let bannerMsg: string;
  if (counts.Critical > 0) {
    bannerCls = 'status-critical';
    bannerMsg = `${counts.Critical} erro${counts.Critical > 1 ? 's' : ''} crítico${counts.Critical > 1 ? 's' : ''} encontrado${counts.Critical > 1 ? 's' : ''} — correção imediata necessária`;
  } else if (counts.High > 0) {
    bannerCls = 'status-high';
    bannerMsg = `${counts.High} erro${counts.High > 1 ? 's' : ''} de severidade alta encontrado${counts.High > 1 ? 's' : ''}`;
  } else if (counts.Medium > 0) {
    bannerCls = 'status-medium';
    bannerMsg = `${counts.Medium} alerta${counts.Medium > 1 ? 's' : ''} de média severidade`;
  } else if (defects.length > 0) {
    bannerCls = 'status-low';
    bannerMsg = `${counts.Low} item${counts.Low > 1 ? 'ns' : ''} de baixa severidade`;
  } else {
    bannerCls = 'status-ok';
    bannerMsg = 'Tudo certo — nenhum defeito encontrado nesta execução';
  }

  const sevPills = (['Critical', 'High', 'Medium', 'Low'] as Severity[])
    .filter((s) => counts[s] > 0)
    .map((s) => `<span class="sp" style="background:${SEV_COLOR[s]}">${SEV_PT[s]}: ${counts[s]}</span>`)
    .join('');

  const summaryLines = [
    `QA TribeMD — BR · US · ES — ${new Date().toLocaleDateString('pt-BR')}`,
    totalPages > 0
      ? `${totalPages} páginas verificadas · ${defects.length} defeito(s) encontrado(s)`
      : `${defects.length} defeito(s) encontrado(s)`,
    `Crítico: ${counts.Critical} | Alto: ${counts.High} | Médio: ${counts.Medium} | Baixo: ${counts.Low}`,
  ];
  const summaryText = summaryLines.join('\n');
  const reportFilename = `tribemd-qa-${new Date().toISOString().slice(0, 10)}.html`;

  // Cards
  const cards: string[] = [];
  for (const d of defects) {
    const img = await imgDataUri(d.evidence.screenshot);
    const highlight = await imgDataUri(d.evidence.screenshotHighlight);
    const shownImg = highlight ?? img;
    const meta_ = d.meta as Record<string, unknown> | undefined;
    const linkText = meta_?.linkText as string | undefined;

    const urlCell = (label: string, url: string) =>
      `<tr><td class="dk">${label}</td><td class="dv url-cell"><a class="url-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(readableUrl(url))}</a><button class="copy-btn" data-url="${esc(url)}" onclick="copyUrl(this)" title="Copiar URL">⧉</button></td></tr>`;

    const detailRows = [
      urlCell('URL com erro', d.url),
      d.sourceUrl && d.sourceUrl !== d.url ? urlCell('Página anterior', d.sourceUrl) : '',
      linkText ? `<tr><td class="dk">Texto do link</td><td class="dv">"${esc(linkText)}"</td></tr>` : '',
      meta_?.selector ? `<tr><td class="dk">Elemento</td><td class="dv"><code>${esc(String(meta_.selector))}</code></td></tr>` : '',
      `<tr><td class="dk">Ambiente</td><td class="dv">${(d.locale ?? '—').toUpperCase()} &nbsp;•&nbsp; ${esc(d.viewport)}</td></tr>`,
      `<tr><td class="dk">Detectado</td><td class="dv">${new Date(d.timestamp).toLocaleString('pt-BR')}</td></tr>`,
    ].filter(Boolean).join('');

    const dLocale = (d.locale ?? '').toLowerCase();

    cards.push(`
<article class="card" data-sev="${d.severity}" data-locale="${dLocale}" style="border-left:4px solid ${SEV_COLOR[d.severity]}">
  <div class="card-head" onclick="this.parentElement.classList.toggle('open')">
    <div class="head-left">
      <span class="sev-badge" style="background:${SEV_COLOR[d.severity]}">${SEV_PT[d.severity]}</span>
      <span class="bug-id">${d.id}</span>
    </div>
    <div class="head-title">
      <span class="htitle">${esc(d.title)}</span>
    </div>
    <div class="head-right">
      <span class="loc-badge">${(d.locale ?? '—').toUpperCase()}</span>
      <span class="chev">▸</span>
    </div>
  </div>

  <div class="card-body" style="background:${SEV_BG[d.severity]}">
    <div class="jira-section context-box">
      <div class="slabel">Contexto</div>
      <p class="context-p">${esc(d.context)}</p>
    </div>
    <div class="two-col-top">
      <div class="jira-section">
        <div class="slabel">Detalhes do bug</div>
        <table class="dtable">${detailRows}</table>
      </div>
      <div class="right-cols">
        <div class="jira-section">
          <div class="slabel">O que foi testado</div>
          <p>${esc(WHAT_TESTED[d.category] ?? d.category)}</p>
        </div>
        <div class="jira-section">
          <div class="slabel">O que retornou</div>
          <p class="returned-p">${esc(d.returned)}</p>
        </div>
        <div class="jira-section">
          <div class="slabel">Impacto para o usuário</div>
          <p>${esc(d.userImpact)}</p>
        </div>
      </div>
    </div>
    <div class="jira-section">
      <div class="slabel">Passos para reproduzir</div>
      <ol class="steps-ol">${d.steps.map((s) => `<li>${linkifyText(s)}</li>`).join('')}</ol>
    </div>
    <div class="jira-section">
      <div class="slabel">Evidências</div>
      <div class="ev-grid">
        ${shownImg ? `
        <div class="ev-block">
          <div class="ev-label">Screenshot${highlight ? ' (elemento destacado)' : ''}</div>
          <img class="ev-img" src="${shownImg}" loading="lazy" onclick="window.open(this.src)" title="Clique para abrir em tamanho real">
          <div class="ev-hint">Clique para ampliar</div>
        </div>` : ''}
        ${!shownImg ? `<div class="no-ev">Sem evidência de mídia registrada</div>` : ''}
      </div>
    </div>
  </div>
</article>`);
  }

  // Locale filter buttons — sempre visível no dashboard unificado (BR/US/ES)
  const localeFilterRow = `<div class="tb-sep"></div>
       <button class="tb-btn on" data-l="all" onclick="filtLocale(this,'all')">Todos (${defects.length})</button>
       ${ALL_TARGETS.map(l =>
         `<button class="tb-btn" data-l="${l}" onclick="filtLocale(this,'${l}')">${LOCALE_LABEL[l] ?? l.toUpperCase()} (${localeCounts[l] ?? 0})</button>`
       ).join('')}`;

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>QA Report — TribeMD BR · US · ES</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{
  --purple:#5213B9;--purple-2:#7C3AED;--purple-ink:#3A0B84;
  --tint:#F4EFFC;--tint-2:#FBF9FE;--line:#E9E1F8;--line-2:#F0EBF9;
  --ink:#1B1626;--ink-soft:#3A3448;--muted:#6E6880;
}
html{scroll-behavior:smooth}
body{font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#fff;color:var(--ink);font-size:14px;line-height:1.55;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.topbar{position:sticky;top:0;z-index:20;background:linear-gradient(115deg,#5213B9 0%,#7C3AED 100%);color:#fff;padding:17px 32px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;box-shadow:0 6px 26px rgba(82,19,185,.20)}
.brand{display:flex;align-items:center;gap:12px;flex:1;min-width:0}
.logo-mark{width:36px;height:36px;border-radius:10px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.28);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:17px;color:#fff;flex-shrink:0}
.brand h1{font-size:17px;font-weight:700;color:#fff;white-space:nowrap;letter-spacing:-.2px}
.brand h1 b{font-weight:800}
.locale-tags{display:flex;gap:5px}
.locale-tag{background:#fff;color:var(--purple);font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;letter-spacing:.5px}
.report-meta{color:rgba(255,255,255,.82);font-size:12px;white-space:nowrap}
.action-btns{display:flex;gap:8px;flex-wrap:wrap;flex-shrink:0}
.action-btn{background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.30);border-radius:9px;padding:8px 15px;cursor:pointer;font-size:12px;font-weight:600;white-space:nowrap;line-height:1.4;transition:.15s}
.action-btn:hover{background:rgba(255,255,255,.26)}
.action-btn.primary{background:#fff;color:var(--purple);border-color:#fff}
.action-btn.primary:hover{background:#F1EAFE}
.status-banner{padding:12px 32px;font-size:13px;font-weight:700;display:flex;align-items:center;gap:10px}
.status-banner::before{content:'';display:inline-block;width:9px;height:9px;border-radius:50%;background:currentColor;flex-shrink:0}
.status-critical{background:#FCEBEB;color:#C11919;border-bottom:1px solid #F4C9C9}
.status-high{background:#FDF1E7;color:#C85B08;border-bottom:1px solid #F3D6B9}
.status-medium{background:#FBF5E6;color:#8F6510;border-bottom:1px solid #EBDBAB}
.status-low{background:#EBF7EF;color:#238539;border-bottom:1px solid #C0E6C9}
.status-ok{background:#EBF7EF;color:#238539;border-bottom:1px solid #C0E6C9}
.stats-bar{padding:22px 32px;background:#fff;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.stat-block{text-align:left;min-width:60px}
.stat-n{font-size:30px;font-weight:800;color:var(--purple);line-height:1;letter-spacing:-1px}
.stat-l{font-size:10.5px;color:var(--muted);margin-top:6px;text-transform:uppercase;letter-spacing:.6px;font-weight:700}
.vd{width:1px;height:42px;background:var(--line);flex-shrink:0}
.sev-row{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.sp{padding:5px 14px;border-radius:999px;font-size:12px;font-weight:700;color:#fff}
.toolbar{padding:12px 32px;background:var(--tint-2);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.search-input{background:#fff;color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:7px 13px;font-size:12px;width:240px;outline:none;transition:.15s}
.search-input:focus{border-color:var(--purple);box-shadow:0 0 0 3px rgba(82,19,185,.14)}
.search-input::placeholder{color:#A9A2B8}
.tb-sep{width:1px;height:20px;background:var(--line);flex-shrink:0;margin:0 3px}
.tb-btn{background:#fff;color:var(--ink-soft);border:1px solid var(--line);border-radius:9px;padding:6px 13px;cursor:pointer;font-size:12px;font-weight:600;transition:.12s}
.tb-btn:hover{border-color:var(--purple);color:var(--purple)}
.tb-btn.on{background:var(--purple);border-color:var(--purple);color:#fff}
main{padding:24px 32px 72px}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;margin-bottom:12px;overflow:hidden;transition:box-shadow .18s,border-color .18s;box-shadow:0 1px 2px rgba(27,22,38,.04)}
.card:hover{box-shadow:0 10px 30px rgba(82,19,185,.10);border-color:#D9CCF5}
.card-head{display:flex;align-items:center;gap:12px;padding:15px 18px;cursor:pointer;user-select:none}
.card-head:hover{background:var(--tint)}
.head-left{display:flex;align-items:center;gap:9px;flex-shrink:0}
.sev-badge{padding:3px 10px;border-radius:6px;color:#fff;font-size:10px;font-weight:800;letter-spacing:.5px;text-transform:uppercase}
.bug-id{font-family:ui-monospace,monospace;font-size:12px;color:var(--muted);white-space:nowrap}
.head-title{flex:1;min-width:0}
.htitle{font-size:13.5px;font-weight:600;color:var(--ink)}
.head-right{display:flex;align-items:center;gap:9px;flex-shrink:0}
.loc-badge{font-size:11px;color:var(--purple);background:var(--tint);border:1px solid var(--line);border-radius:6px;padding:3px 9px;font-weight:700}
.chev{color:#B7ADC9;font-size:13px;transition:transform .18s}
.card.open .chev{transform:rotate(90deg)}
.card-body{display:none;padding:2px 18px 22px;border-top:1px solid var(--line-2)}
.card.open .card-body{display:block}
.jira-section{margin-top:18px}
.slabel{font-size:10.5px;font-weight:800;letter-spacing:.9px;text-transform:uppercase;color:var(--purple);margin-bottom:8px}
.jira-section p{font-size:13px;color:var(--ink-soft);line-height:1.65}
.context-box{background:var(--tint);border-left:3px solid var(--purple);border-radius:0 10px 10px 0;padding:14px 16px;margin-top:18px}
.context-p{font-size:13.5px;color:var(--ink);line-height:1.7}
.two-col-top{display:grid;grid-template-columns:minmax(300px,auto) 1fr;gap:18px;margin-top:16px}
@media(max-width:900px){.two-col-top{grid-template-columns:1fr}}
.right-cols{display:flex;flex-direction:column;gap:0}
.dtable{border-collapse:collapse;width:100%;font-size:13px}
.dtable tr{border-bottom:1px solid var(--line-2)}
.dtable tr:last-child{border-bottom:none}
.dk{color:var(--muted);padding:7px 12px 7px 0;white-space:nowrap;vertical-align:top;font-weight:600;width:130px}
.dv{color:var(--ink);padding:7px 0;word-break:break-word}
.url-cell{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px}
.url-cell .url-link{font-family:ui-monospace,monospace;font-size:11px;color:var(--purple);word-break:break-all;text-decoration:none;min-width:0;flex:1}
.url-cell .url-link:hover{text-decoration:underline;color:var(--purple-ink)}
.copy-btn{background:none;border:1px solid var(--line);border-radius:5px;color:var(--muted);cursor:pointer;font-size:12px;line-height:1;padding:2px 6px;flex-shrink:0}
.copy-btn:hover{background:var(--tint);color:var(--purple);border-color:var(--purple)}
.copy-btn.ok{color:#238539;border-color:#238539}
code{background:var(--tint);border:1px solid var(--line);border-radius:5px;padding:1px 6px;font-size:11px;font-family:ui-monospace,monospace;color:var(--purple-ink)}
.returned-p{font-weight:700;color:#C85B08}
.steps-ol{padding-left:18px;font-size:13px;color:var(--ink-soft)}
.steps-ol li{margin-bottom:5px;line-height:1.55}
.step-link{color:var(--purple);text-decoration:none;word-break:break-all}
.step-link:hover{text-decoration:underline}
.ev-grid{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start;margin-top:4px}
.ev-block{flex:1;min-width:260px;max-width:600px}
.ev-label{font-size:11px;color:var(--muted);margin-bottom:6px;font-weight:600}
.ev-img{width:100%;border:1px solid var(--line);border-radius:10px;cursor:zoom-in;display:block;background:#fff}
.ev-hint{font-size:11px;color:var(--muted);margin-top:6px}
.no-ev{color:var(--muted);font-size:13px;font-style:italic}
a{color:var(--purple)}
.empty{color:var(--muted);text-align:center;padding:56px 0;font-size:14px}
@media print{
  .action-btns,.toolbar{display:none!important}
  body{background:#fff;color:#111}
  .topbar{background:#5213B9!important;border:none;padding:14px 18px;box-shadow:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .report-meta{color:rgba(255,255,255,.85)}
  .status-banner{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .stats-bar{background:#fff;border-bottom:1px solid #ddd}
  .stat-n{color:#5213B9}
  .vd{background:#ddd}
  .sp,.sev-badge,.locale-tag,.logo-mark{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .card{background:#fff;border:1px solid #ddd;break-inside:avoid;margin-bottom:8px;box-shadow:none!important}
  .card-head{background:#faf8fe!important}
  .htitle,.context-p{color:#000}
  .card-body{display:block!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .context-box{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .dv,.jira-section p,.steps-ol{color:#111}
  .copy-btn{display:none}
  .ev-img{max-height:280px;width:auto;border:1px solid #ccc}
}
</style>
</head>
<body>

<div class="topbar">
  <div class="brand">
    <div class="logo-mark">T</div>
    <h1>QA Report <b>TribeMD</b></h1>
    <div class="locale-tags">
      ${ALL_TARGETS.map(l => `<span class="locale-tag">${LOCALE_LABEL[l] ?? l.toUpperCase()}</span>`).join('')}
    </div>
  </div>
  <div class="report-meta">Gerado em ${new Date().toLocaleString('pt-BR')}</div>
  <div class="action-btns">
    <button class="action-btn" onclick="copySummary(this)">Copiar resumo</button>
    <button class="action-btn" onclick="window.print()">Imprimir / PDF</button>
    <button class="action-btn primary" onclick="downloadReport()">Baixar relatório</button>
  </div>
</div>

<div class="status-banner ${bannerCls}">${bannerMsg}</div>

<div class="stats-bar">
  ${totalPages > 0 ? `<div class="stat-block"><div class="stat-n">${totalPages}</div><div class="stat-l">Páginas verificadas</div></div><div class="vd"></div>` : ''}
  <div class="stat-block"><div class="stat-n">${defects.length}</div><div class="stat-l">Defeitos encontrados</div></div>
  ${sevPills ? `<div class="vd"></div><div class="sev-row">${sevPills}</div>` : ''}
</div>

<div class="toolbar">
  <input class="search-input" type="search" placeholder="Buscar por URL, título, erro…" oninput="applyFilters()" aria-label="Buscar defeitos">
  <div class="tb-sep"></div>
  <button class="tb-btn on" data-f="all" onclick="filtSev(this,'all')">Todos (${defects.length})</button>
  ${counts.Critical > 0 ? `<button class="tb-btn" data-f="Critical" onclick="filtSev(this,'Critical')">Crítico (${counts.Critical})</button>` : ''}
  ${counts.High > 0 ? `<button class="tb-btn" data-f="High" onclick="filtSev(this,'High')">Alto (${counts.High})</button>` : ''}
  ${counts.Medium > 0 ? `<button class="tb-btn" data-f="Medium" onclick="filtSev(this,'Medium')">Médio (${counts.Medium})</button>` : ''}
  ${counts.Low > 0 ? `<button class="tb-btn" data-f="Low" onclick="filtSev(this,'Low')">Baixo (${counts.Low})</button>` : ''}
  ${localeFilterRow}
  <div class="tb-sep"></div>
  <button class="tb-btn" onclick="document.querySelectorAll('.card').forEach(c=>c.classList.add('open'))">Expandir tudo</button>
  <button class="tb-btn" onclick="document.querySelectorAll('.card').forEach(c=>c.classList.remove('open'))">Recolher tudo</button>
</div>

<main>
  ${cards.join('\n') || '<p class="empty">Nenhum defeito registrado nesta execução.</p>'}
</main>

<script>
const SUMMARY_TEXT = ${JSON.stringify(summaryText)};
const REPORT_FILENAME = ${JSON.stringify(reportFilename)};

function applyFilters() {
  const sev = document.querySelector('[data-f].on')?.dataset.f || 'all';
  const loc = document.querySelector('[data-l].on')?.dataset.l || 'all';
  const term = (document.querySelector('.search-input').value || '').toLowerCase();
  document.querySelectorAll('.card').forEach(c => {
    const ok = (sev === 'all' || c.dataset.sev === sev)
            && (loc === 'all' || c.dataset.locale === loc)
            && (!term || c.textContent.toLowerCase().includes(term));
    c.style.display = ok ? '' : 'none';
  });
}
function filtSev(btn, sev) {
  document.querySelectorAll('[data-f]').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  applyFilters();
}
function filtLocale(btn, loc) {
  document.querySelectorAll('[data-l]').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  applyFilters();
}
function copyUrl(btn) {
  const url = btn.dataset.url;
  const done = () => { btn.classList.add('ok'); btn.textContent = '✓'; setTimeout(() => { btn.textContent = '⧉'; btn.classList.remove('ok'); }, 1500); };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done);
  else { fallbackCopy(url); done(); }
}
function copySummary(btn) {
  const done = () => { const p = btn.textContent; btn.textContent = 'Copiado!'; setTimeout(() => btn.textContent = p, 2000); };
  if (navigator.clipboard) navigator.clipboard.writeText(SUMMARY_TEXT).then(done);
  else { fallbackCopy(SUMMARY_TEXT); done(); }
}
function fallbackCopy(text) {
  const ta = Object.assign(document.createElement('textarea'), {value: text, style: 'position:fixed;opacity:0'});
  document.body.appendChild(ta); ta.focus(); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
}
function downloadReport() {
  const html = '<!doctype html>' + document.documentElement.outerHTML;
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([html], {type:'text/html;charset=utf-8'})),
    download: REPORT_FILENAME
  });
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 3000);
}
</script>
</body>
</html>`;

  await fs.mkdir('reports', { recursive: true });
  const out = path.resolve('reports', 'index.html');
  await fs.writeFile(out, html, 'utf-8');
  console.log(`Dashboard unificado gerado em ${out} (${defects.length} defeito(s) — BR/US/ES)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
