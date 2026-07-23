# TribeMD QA Platform

Plataforma de QA automatizado com Playwright + TypeScript para:

- **tribemd.com** — locales **BR**, **US**, **ES** (área logada via Keycloak)
- **Sites independentes** — proporhealth.com.br, bcri.org.br (públicos, sem login)

> Filosofia: a automação age como um QA sênior criterioso. Ela **ignora** ruído técnico (warnings de console sem impacto, code smells). Ela **reporta** defeitos com impacto real ao usuário: links quebrados, botões/menus mortos, imagens que não carregam, páginas indisponíveis, loaders infinitos e quebras responsivas.

## O que ela faz

Cada categoria roda isolada via `npm run qa:<categoria>` e também em conjunto via `npm run qa:br/us/es`.

| Categoria | O que verifica | Onde |
|---|---|---|
| `smoke` | Home + 1ª página âncora carregam e não estão em branco (gate rápido) | `tests/smoke/smoke.spec.ts` |
| `links` | Crawl do site inteiro + validação de TODO link (interno/externo); header/rodapé exaustivos (clica cada controle) | `tests/links/navigation.spec.ts`, `tests/links/clickables.spec.ts`, `src/services/crawler.ts` |
| `images` | Imagens quebradas (`naturalWidth = 0`) nas páginas âncora | `tests/images/images.spec.ts` |
| `network` | Requisições de rede que falham (script, imagem, css, xhr) | `tests/network/network.spec.ts` |
| `api` | Chamadas xhr/fetch disparadas pela página: status de erro e tempo de resposta | `tests/api/api.spec.ts` |
| `content` | Jornada do usuário (listagem → artigo → título visível), menu da home presente | `tests/content/content.spec.ts` |
| `performance` | Loader infinito e páginas muito lentas (> 8s) | `tests/performance/performance.spec.ts` |
| `responsive` | Overflow horizontal e sobreposição de elementos por viewport | `tests/responsive/responsive.spec.ts` |
| `visual` | Snapshot da home comparado à baseline, por viewport | `tests/visual/visual.spec.ts` |
| `forms`, `accessibility`, `seo`, `lighthouse` | Planejadas — ainda não implementadas (ver Roadmap) | — |
| — | Rotas autenticadas pós-login | `tests/authenticated/protected-routes.spec.ts` |
| — | Auditoria de sites independentes (sem login) | `tests/sites/sites.spec.ts`, `src/config/sites.ts` |
| — | Evidência automática por defeito (screenshot, vídeo, DOM, logs) | `src/core/evidence-collector.ts` |
| — | Dashboard executivo (por locale/site + unificado) | `scripts/generate-dashboard.mts`, `scripts/generate-unified-dashboard.mts` |

## Requisitos

- Node.js >= 20
- (para relatório Allure) Java JRE

## Instalação

```bash
npm install
npm run install:browsers      # baixa o Chromium do Playwright
```

Copie `.env.example` para `.env` e preencha as credenciais Keycloak (conta de **teste**, nunca pessoal). Veja a seção [Variáveis de ambiente](#variáveis-de-ambiente).

## Comandos

### tribemd.com (BR/US/ES) — recomendado

Um único comando audita todo o locale (crawl + links + saúde de conteúdo + jornada + visual/responsivo nos 4 viewports) e gera o dashboard:

```bash
npm run qa:br    # audita só o Brasil  → reports/br/dashboard.html
npm run qa:us    # audita só os EUA    → reports/us/dashboard.html
npm run qa:es    # audita só a Espanha → reports/es/dashboard.html
npm run qa:all   # os três + os sites independentes + dashboard unificado + publica no gh-pages
```

Abra o relatório: `open reports/br/dashboard.html`

### Sites independentes (sem login)

```bash
npm run qa:proporhealth   # → reports/proporhealth/dashboard.html
npm run qa:bcri           # → reports/bcri/dashboard.html
npm run qa:sites          # os dois + dashboard unificado
```

### Relatórios

```bash
npm run report:dashboard  # reports/<QA_LOCALE>/dashboard.html (roda sozinho a partir de resultados já existentes)
npm run report:unified    # reports/dashboard.html (agrega todos os locales/sites já rodados)
npm run clean             # apaga evidências, relatórios e resultados de teste
```

### Categoria avulsa

Todas as suítes públicas exigem `QA_LOCALE` (isolamento de saída por locale/site):

```bash
npm run qa:links       # crawl + header/rodapé
npm run qa:network     # requisições falhadas
npm run qa:api         # chamadas xhr/fetch
QA_LOCALE=br QA_AUTH=1 npx playwright test tests/links/navigation.spec.ts --project=desktop-chromium
QA_LOCALE=br QA_AUTH=1 npx playwright test tests/visual --project=tablet --project=mobile-iphone
```

Viewports disponíveis (`--project=`): `desktop-chromium`, `laptop`, `tablet`, `mobile-iphone`, `mobile-android`.
`responsive` e `visual` rodam nos 5; as demais categorias rodam só em `desktop-chromium` (comportamento não depende de viewport).

## Variáveis de ambiente

| Var | Default | Função |
|---|---|---|
| `BASE_URL` | `https://tribemd.com` | base dos testes de locale |
| `QA_LOCALE` | — (obrigatório) | locale/site alvo da execução: `br`, `us`, `es`, ou a `key` de um site independente |
| `QA_SITE` | — | seleciona o site independente quando `QA_LOCALE` roda `tests/sites` (ex.: `proporhealth`, `bcri`) |
| `QA_AUTH` | `0` | `1` liga o login Keycloak (crawla o site já autenticado) |
| `AUTH_USER` / `AUTH_PASS` | — | credenciais da conta de teste (ver `.env.example`) |
| `CRAWL_DEPTH` | `6` | profundidade do crawler |
| `CRAWL_MAX_PAGES` | `400` | teto de páginas por execução (`0` = sem teto, opt-in para varrer o site inteiro) |
| `CRAWL_SETTLE_MS` | `500` | tempo de settle por página no crawl |
| `SKIP_SNAPSHOTS` | `0` | `1` pula a comparação de snapshot visual (mantém o resto da suíte) |

Detalhes de seletores/cookies do Keycloak: veja os comentários em `.env.example`.

## Evidências

Cada defeito gera uma pasta autossuficiente em `evidencias/<locale>/`:

```
evidencias/<locale>/
  BUG-001/
    screenshot.png            # página inteira
    screenshot-highlight.png  # elemento destacado (quando aplicável)
    execution.mp4             # vídeo da execução
    page.html                 # DOM no momento da falha
    console.log               # logs de console/rede do produto
    defect.json               # registro estruturado (título, severidade, passos, impacto…)
```

## Severidade

| Nível | Critério |
|---|---|
| **Critical** | usuário bloqueado / página indisponível / erro fatal (5xx, branco, loader infinito) |
| **High** | funcionalidade principal quebrada (menu/link morto, 404, falha de tradução, template vazado) |
| **Medium** | funcionalidade parcialmente afetada (imagem, sobreposição, lentidão, divergência de locale, quebra responsiva) |
| **Low** | impacto visual pequeno (texto cortado, regressão visual leve) |

Defeito interno (link/página do próprio domínio) = **High**, reprova o build. Externo = **Low**, tolerado (anti-falso-positivo para WAF/timeout de terceiros).

## Compartilhar relatório

`dashboard.html` embute screenshots como data-URI (base64) → abre sozinho, sem internet. Vídeo e "HTML da página" são links relativos para `evidencias/` (só funcionam se a pasta for enviada junto).

- Rápido: mande só `reports/<locale>/dashboard.html` (screenshots aparecem; vídeos não).
- Completo: rode `npm run qa:all`, que publica automaticamente no GitHub Pages via `scripts/publish-gh-pages.sh`.

## Rodando manualmente

Não há automação agendada — toda execução é manual via `npm run qa:*`. Cada locale/site roda isolado: `reports/<key>/` e `evidencias/<key>/`, sem sobrescrever uns aos outros.

## Limitações conhecidas

- **Validação de links pode gerar falsos positivos** vindos de WAF/CDN que bloqueiam requisições fora do contexto do browser. Antes de tratar um link como definitivamente quebrado, confirme uma amostra manualmente (ex.: `curl -I <url>`).
- **Baseline visual** é criada automaticamente na primeira execução de `tests/visual/visual.spec.ts` (sem `SKIP_SNAPSHOTS=1`); execuções seguintes comparam contra ela.
- **`network`/`api` filtram ruído conhecido** (analytics, ads, `net::ERR_ABORTED`, handshake do Firestore) via `src/config/detection-rules.ts` — se o produto passar a integrar um serviço de terceiros novo e ele começar a aparecer como defeito, adicione o domínio/padrão lá em vez de silenciar caso a caso no spec.
- **`links` ignora o seletor de idioma** (label "Mudar para X"/"Switch to X"/"Cambiar a X") via `SKIP_LABEL` em `src/helpers/link-validation.ts` — é um atalho de navegação entre BR/US/ES, não faz sentido validar como link do próprio locale.

## Roadmap (Fase 2 — ainda não implementada)

- `tests/forms/` — descoberta de formulários, preenchimento e submissão com dados dummy.
- `tests/accessibility/` — `@axe-core/playwright`, rodando nas páginas descobertas no crawl.
- `tests/seo/` — meta tags básicas (title, description, canonical, viewport).
- `tests/lighthouse/` — `playwright-lighthouse`, thresholds de performance/SEO/best-practices.

As dependências (`@axe-core/playwright`, `lighthouse`, `playwright-lighthouse`) já estão instaladas; os scripts `qa:forms`/`qa:accessibility`/`qa:seo`/`qa:lighthouse` existem no `package.json` mas ainda não fazem parte da cadeia `qa:locale` até que as pastas correspondentes existam.
