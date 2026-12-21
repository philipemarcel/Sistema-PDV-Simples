---
title: "02 - Guia de Contexto Rápido para IA"
aliases:
  - Guia IA
  - Anti-Compactação
  - Mapa de Código
tags:
  - moc
  - ia-context
  - arquitetura
versao: "1.6.1"
atualizado_em: "2026-12-21"
---

# 02 - Guia de Contexto Rápido para IA (Anti-Compactação)

> [!important] Instrução Obrigatória para Agentes de IA (Antigravity)
> **Leia esta nota e `[[Registro de Modificações, Pendências e Falhas]]` antes de explorar ou editar o código-fonte.**
> Desde a `v1.4.0`, o frontend foi modularizado: `public/index.html` (~6.187 linhas) contém apenas a marcação HTML de abas e modais, enquanto estilos ficam em `public/css/` e a lógica fica em **19 módulos** em `public/js/`. Use o mapa cirúrgico abaixo para ir direto ao arquivo exato sem leituras desnecessárias.

---

## 1. Mapa Cirúrgico de Arquivos do Projeto

### Camada de Entrada & Configuração
| Arquivo | Responsabilidade | Notas Relacionadas |
| :--- | :--- | :--- |
| `main.js` | Processo principal do Electron, janela *frameless*, protocolo `media://`, **94 handlers `ipcMain.handle`** com wrapper de diagnóstico, `BackupScheduler` e `UpdateService`. | [[Arquitetura Electron & IPC]] |
| `preload.cjs` | Ponte segura `contextBridge.exposeInMainWorld('api', ...)` expondo os **94 métodos IPC** e listeners de eventos para o renderer. | [[Arquitetura Electron & IPC]] |
| `src/config/database.js` | Singleton SQLite (`better-sqlite3`), `WAL`, `foreign_keys = ON`, registro de `NORM_TEXT`, `applyMigrations()`, `applyBusinessMigrations()` e `openDatabaseFile()`. | [[Esquema SQLite & Migrações]] |
| `src/config/version.js` | Lê dinamicamente a versão oficial declarada em `package.json` (`getAppVersion()`). | [[Linha do Tempo de Versões]] |
| `src/config/env.js` | Resolução de diretórios e variáveis de ambiente (incluindo suporte a `PDV_TEST_ROOT`). | [[ADR-003 - Isolamento Obrigatório de Testes no Runtime Electron]] |
| `src/config/bundledUpdateAuth.js` | Configuração/ofuscação de token somente leitura embutido para atualizações online em repositório privado, rejeitando `ghp_`. | [[Sistema de Atualizações & Patches]] |
| `src/db/schema.sql` | Definição declarativa das 19 tabelas (incluindo `devolucao_restituicoes` e `patch_historico` via `patchService.js`) e índices do SQLite. | [[Esquema SQLite & Migrações]] |
| `src/db/seed.js` | Cria usuários iniciais (`admin` / `caixa1`) **somente se** `SELECT COUNT(*) FROM usuarios === 0`. | [[Segurança, Sessões & Permissões]] |

### Camada de Serviços (`src/services/`) e Utilitários (`src/utils/`)
| Serviço / Utilitário | Responsabilidade Principal | Nota Técnica Detalhada |
| :--- | :--- | :--- |
| `src/services/authService.js` | Login com `bcrypt`, emissão/verificação de JWT e validação de operadores ativos. | [[Segurança, Sessões & Permissões]] |
| `src/services/sessionService.js` | Controle de sessão vigente em memória no processo principal, validando token + status ativo + cargo atual no banco a cada chamada IPC. | [[Segurança, Sessões & Permissões]] |
| `src/services/productService.js` | CRUD de produtos, parcelamento a prazo opcional, validade (`computeProductValidityInfo`), alertas de 3 meses (`getExpirationAlertsSummary`), busca via `NORM_TEXT`, métricas de custo e `getStockOverview`. | [[Estoque, Produtos & Validades]] |
| `src/services/categoryService.js` | CRUD de categorias com cache isolado por instância de conexão SQLite. | [[Estoque, Produtos & Validades]] |
| `src/services/imageService.js` | Upload e conversão de imagens para `WebP` otimizado via `sharp`. | [[Estoque, Produtos & Validades]] |
| `src/services/saleService.js` | Checkout transacional de vendas, agregação por SKU, validação de pagamentos mistos, exigência de cliente (`exigir_cliente_parcelado`), parcelas de crediário (inclusive `1x`), idempotência (`venda_requisicoes`), `previewRefund`, `refundSale` (dívida cancelada vs a restituir) e `confirmRefundRestitution`. | [[PDV, Vendas & Pagamentos]] |
| `src/services/clientService.js` | CRUD de clientes, validação de CPF, busca sem acentos, agrupamento de parcelas por vencimento (`groupParcelasByDueDate`), baixa em lote (`payParcelasBatch`), recebimento avulso em cascata (`receiveAvulsoPayment`) e lembretes WhatsApp. | [[Clientes, Crediário & Edição de Pedidos]] |
| `src/services/creditOrderService.js` | Edição transacional de pedidos do crediário (`updateCreditOrder`), preservando custos/preços/descontos históricos, parcelas pagas/abatimentos parciais (`valor_pago`) e ajustando diferenças de estoque. | [[Clientes, Crediário & Edição de Pedidos]] |
| `src/services/reportService.js` | Relatórios de vendas, conciliação financeira, detalhamento de pagamentos, fluxo de estoque, janelas inclusivas de período, busca sem acentos e exportação CSV integral. | [[Relatórios Financeiros & Conciliação]] |
| `src/services/reportCalculations.js` | Rateio determinístico de acréscimos da loja e taxas de cartão em centavos entre itens, categorias e meios de pagamento. | [[Relatórios Financeiros & Conciliação]] |
| `src/services/promotionService.js` | Regras de promoção por produto ou múltiplos IDs de categoria (`PORCENTAGEM` / `VALOR_FIXO`) com vigência em fuso local. | [[Promoções & Descontos]] |
| `src/services/customizationService.js` | Motor de temas harmônicos, calibração WCAG 2.1 AA, extração de cores de logo, sincronização de ícone (`favicon_default.ico`), `materializeEffectiveSettings` e proteção contra sobrescrita. | [[Personalização Visual & Design System]] |
| `src/services/systemManagerService.js` | Autenticação mestre (`gerenciador`), licença, configuração de rotinas de backup, diagnósticos e consulta paginada de logs forenses. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/diagnosticLogger.js` | Gravador forense resiliente com sanitização profunda de segredos (incluindo tokens GitHub), deduplicação em janela de 10s e fallback em `diagnostico.jsonl` com rotação de 1 MB. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/backupService.js` | Geração e restauração segura de arquivos `.pdvbackup` com validação em banco temporário e rollback automático em caso de falha. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/backupScheduler.js` | Agendador em background para backups por intervalo (horas), horário fixo diário e no fechamento do app. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/patchService.js` | Criação, inspeção SHA-256 e aplicação transacional de pacotes `.phypatch` com snapshot WAL prévio e preservação de imagens/fontes existentes. | [[Sistema de Atualizações & Patches]] |
| `src/services/updateService.js` | Atualizações online via GitHub Releases (`releases/latest`), comparação SemVer, download com stream/progresso, suporte a repo privado e aplicação via `PatchService`. | [[Sistema de Atualizações & Patches]] |
| `src/utils/money.js` | Funções `toCents`, `fromCents`, `splitInstallmentsCents`, `allocateProportionalCents` para aritmética monetária exata. | [[ADR-001 - Aritmética Monetária em Centavos Inteiros]] |
| `src/utils/search.js` | `normalizeSearchText` e registro idempotente da função SQLite `NORM_TEXT` (`ensureSqliteNormText`). | [[PDV, Vendas & Pagamentos]] |
| `src/utils/media.js`, `archive.js`, `diagnosticContext.js` | Contenção segura de caminhos `media://`, empacotamento ZIP e contexto assíncrono de diagnóstico. | [[Segurança, Sessões & Permissões]] |

---

## 2. Mapa do Frontend Modularizado (`public/`)

O frontend mantém o padrão **SPA** no Electron (`public/index.html` ~6.187 linhas) conectado aos arquivos abaixo:

| Arquivo | Responsabilidade Principal |
| :--- | :--- |
| `public/index.html` | Estrutura HTML das abas (`#tabDashboardSection`, `#tabPdvSection`, `#tabEstoqueSection`, etc.) e modais (`#newProductModal`, `#editProductModal`, `#modalVisaoGeralEstoque`, `#creditEditOrderModal`, `#receberAvulsoModal`, `#systemManagerModal`, `#modalAtualizacaoOnline`). |
| `public/css/theme.css` & `public/css/app.css` | Tokens CSS (`:root`), variáveis WCAG, tipografia tabular, `.dash-radar-grid`, tabelas, modais, cartões e responsividade. |
| `public/js/api.js` | Adaptador IPC (`apiRequest` / `handleIpcRequest`) mapeando endpoints `/api/...` (incluindo `PUT /api/promocoes/:id`) para `window.api.*`. |
| `public/js/utils.js` & `public/js/icons.js` | Formatadores de moeda/data, `escapeHtml`, `parsePromotionDate`, `calculateItemPromoDiscount`, atalhos `Esc`, e ícones SVG inline (`AppIcons`). |
| `public/js/auth.js`, `navigation.js`, `window-controls.js` | Login/sessão, controle de abas (com sync de promoções no PDV/Estoque) e botões *frameless* da janela. |
| `public/js/dashboard.js` | Hero Card, KPIs do dia, `#dashRadarGrid` (Crediário, Estoque Crítico e Validade 3 Meses), Top Sellers e gráfico semanal. |
| `public/js/pos.js` & `public/js/checkout.js` | Busca no PDV (com badges promocionais e validade), carrinho, cálculo por parcelas/valor de parcela, pagamentos mistos (`MULTIPLO`) e finalização. |
| `public/js/products.js`, `categories.js`, `stock-overview.js` | CRUD de produtos e categorias, validade opcional, badges de promoção na tabela de estoque e Modal de Visão Geral por Categoria. |
| `public/js/promotions.js` | CRUD de promoções, vigência local e re-renderização de promoções ativas. |
| `public/js/clients.js` | Listagem paginada de clientes, agrupamento de parcelas no mesmo vencimento, baixa individual/em lote, `#receberAvulsoModal` (simulação em cascata), histórico de recebimentos, WhatsApp e `#creditEditOrderModal`. |
| `public/js/reports.js` | Gráficos, conciliação contábil, modais analíticos, extrato de movimentações de estoque e exportação CSV. |
| `public/js/users.js` & `public/js/customizer.js` | Gestão de usuários (`ADMIN`/`CAIXA`) e editor de temas WCAG + sincronização de ícone. |
| `public/js/backups.js` & `public/js/manager.js` | Backups manuais/automáticos (seguro para sessão `CAIXA`), Gerenciador Mestre (`Ctrl + Shift + G`), patches `.phypatch`, atualização online e logs forenses. |

---

## 3. Comandos Essenciais de Verificação e Build

- **Executar suíte completa de testes isolados (no runtime do Electron)**:
  ```powershell
  npm test
  ```
- **Sincronizar telemetria do Cofre Obsidian com o estado atual do código**:
  ```powershell
  npm run obsidian:sync
  ```
- **Gerar pacote `.phypatch` incremental**:
  ```powershell
  npm run patch:create -- 1.6.0 "Descrição da atualização"
  ```
- **Compilar Instalador de Patch (`.exe`) via Inno Setup**:
  ```powershell
  npm run build:patch
  ```
- **Compilar Instalador Completo (`.exe`) via Inno Setup**:
  ```powershell
  npm run build:installer
  ```

---

## 4. Regras de Ouro ao Implementar Novas Funcionalidades

1. **Regra Estrita do Cofre Obsidian (`AGENTS.md` & `.agents/rules/obsidian-context.md`)**: Antes de alterar código, consulte este guia, a nota do módulo e `[[Registro de Modificações, Pendências e Falhas]]`. **A cada modificação**, atualize o cofre registrando obrigatoriamente **Modificações**, **Pendências** e **Falhas/Erros** e execute `npm run obsidian:sync`.
2. **Zero Emojis na UI**: Use apenas ícones vetoriais SVG inline (`AppIcons` ou `<svg class="ui-icon">`).
3. **Alinhamento e Fonte Tabular**: Dados numéricos, preços, datas (`DD/MM/AAAA`), códigos e contadores devem usar a classe `.tabular-font` (`JetBrains Mono`).
4. **Proteção de Custos para `CAIXA`**: Qualquer novo endpoint/canal que retorne produtos ou relatórios deve filtrar `preco_custo`, `lucro` e `margem` quando `cargo !== 'ADMIN'`.
5. **Versionamento Sincronizado**: Ao concluir uma funcionalidade ou correção estrutural, incremente a versão em `package.json`, `package-lock.json`, `installer.iss` e `patch_installer.iss`, atualize a [[Linha do Tempo de Versões]], o [[Registro de Modificações, Pendências e Falhas]] e execute `npm run obsidian:sync`.
