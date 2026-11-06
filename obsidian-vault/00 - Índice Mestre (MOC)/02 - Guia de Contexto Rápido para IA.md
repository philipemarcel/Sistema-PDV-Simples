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
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# 02 - Guia de Contexto Rápido para IA (Anti-Compactação)

> [!important] Instrução para Agentes de IA (Antigravity)
> **Leia esta nota antes de explorar o código-fonte.**
> O arquivo `public/index.html` possui mais de **20.500 linhas** (HTML + CSS + JS inline). Ler esse arquivo inteiro consome a janela de contexto e provoca compactação prematura. Use o mapa cirúrgico abaixo para ir direto ao serviço em `src/services/` ou à faixa exata de linhas em `public/index.html`.

---

## 1. Mapa Cirúrgico de Arquivos do Projeto

### Camada de Entrada & Configuração
| Arquivo | Responsabilidade | Notas Relacionadas |
| :--- | :--- | :--- |
| `main.js` | Processo principal do Electron, janela *frameless*, protocolo `media://`, 84 handlers `ipcMain.handle` com wrapper de diagnóstico e ciclo de vida do `BackupScheduler`. | [[Arquitetura Electron & IPC]] |
| `preload.cjs` | Ponte segura `contextBridge.exposeInMainWorld('api', ...)` expondo os 84 métodos IPC para o renderer (`public/index.html`). | [[Arquitetura Electron & IPC]] |
| `src/config/database.js` | Singleton SQLite (`better-sqlite3`), `WAL`, `foreign_keys = ON`, `applyMigrations()`, `applyBusinessMigrations()` e `openDatabaseFile()` para validação de backups. | [[Esquema SQLite & Migrações]] |
| `src/config/version.js` | Lê dinamicamente a versão oficial declarada em `package.json` (`getAppVersion()`). | [[Linha do Tempo de Versões]] |
| `src/db/schema.sql` | Definição declarativa das tabelas e índices do SQLite. | [[Esquema SQLite & Migrações]] |
| `src/db/seed.js` | Cria usuários iniciais (`admin` / `caixa1`) **somente se** `SELECT COUNT(*) FROM usuarios === 0`. | [[Segurança, Sessões & Permissões]] |

### Camada de Serviços (`src/services/` e `src/utils/`)
| Serviço / Utilitário | Responsabilidade Principal | Nota Técnica Detalhada |
| :--- | :--- | :--- |
| `src/services/authService.js` | Login com `bcrypt`, emissão/verificação de JWT e validação de operadores ativos. | [[Segurança, Sessões & Permissões]] |
| `src/services/sessionService.js` | Controle de sessão vigente em memória no processo principal, validando token + status ativo + cargo atual no banco a cada chamada IPC. | [[Segurança, Sessões & Permissões]] |
| `src/services/productService.js` | CRUD de produtos, enriquecimento de validade (`computeProductValidityInfo`), alertas de 3 meses (`getExpirationAlertsSummary`), filtro `validade`, métricas de custo (`getInventoryMetrics`) e Visão Geral (`getStockOverview`). | [[Estoque, Produtos & Validades]] |
| `src/services/categoryService.js` | CRUD de categorias com cache isolado por instância de conexão SQLite. | [[Estoque, Produtos & Validades]] |
| `src/services/imageService.js` | Upload e conversão de imagens para `WebP` otimizado via `sharp`. | [[Estoque, Produtos & Validades]] |
| `src/services/saleService.js` | Checkout transacional de vendas, agregação por SKU, validação de pagamentos mistos, geração de parcelas de crediário (inclusive `1x`), idempotência (`venda_requisicoes`) e estornos (`refundSale`). | [[PDV, Vendas & Pagamentos]] |
| `src/services/clientService.js` | CRUD de clientes, validação de CPF, cálculo global de saldo devedor, histórico de compras, baixa de parcelas e lembretes de vencimento para WhatsApp. | [[Clientes, Crediário & Edição de Pedidos]] |
| `src/services/creditOrderService.js` | Edição transacional de pedidos do crediário (`updateCreditOrder`), preservando custos/preços/descontos históricos, parcelas já pagas e ajustando diferenças de estoque. | [[Clientes, Crediário & Edição de Pedidos]] |
| `src/services/reportService.js` | Relatórios de vendas, conciliação financeira, detalhamento de pagamentos, fluxo de estoque e exportação CSV completa em lotes. | [[Relatórios Financeiros & Conciliação]] |
| `src/services/reportCalculations.js` | Rateio determinístico de acréscimos da loja e taxas de cartão em centavos entre itens, categorias e meios de pagamento. | [[Relatórios Financeiros & Conciliação]] |
| `src/services/promotionService.js` | Regras de promoção por produto ou categoria (`PORCENTAGEM` / `VALOR_FIXO`). | [[Promoções & Descontos]] |
| `src/services/customizationService.js` | Motor de temas harmônicos, calibração WCAG 2.1 AA, extração de cores de logo, materialização de tema (`materializeEffectiveSettings`) e proteção contra sobrescrita. | [[Personalização Visual & Design System]] |
| `src/services/systemManagerService.js` | Autenticação mestre (`gerenciador`), licença, configuração de rotinas de backup, diagnósticos e consulta paginada de logs forenses. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/diagnosticLogger.js` | Gravador forense resiliente com sanitização profunda de segredos, deduplicação em janela de 10s e fallback em arquivo `diagnostico.jsonl` com rotação de 1 MB. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/backupService.js` | Geração e restauração segura de arquivos `.pdvbackup` com validação em banco temporário e rollback automático em caso de falha. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/backupScheduler.js` | Agendador em background para backups por intervalo (horas), horário fixo diário e no fechamento do app. | [[Gerenciador do Sistema, Backups & Diagnóstico]] |
| `src/services/patchService.js` | Criação, inspeção SHA-256 e aplicação transacional de pacotes `.phypatch` com snapshot WAL prévio e preservação de imagens/fontes existentes. | [[Sistema de Atualizações & Patches]] |
| `src/utils/money.js` | Funções `toCents`, `fromCents`, `splitInstallmentsCents`, `allocateProportionalCents` para aritmética monetária exata. | [[ADR-001 - Aritmética Monetária em Centavos Inteiros]] |

---

## 2. Mapa de Coordenadas de `public/index.html`

Para editar a interface sem ler o arquivo inteiro, consulte as faixas de linhas abaixo:

| Seção em `public/index.html` | Faixa Aproximada de Linhas | Conteúdo |
| :--- | :--- | :--- |
| **Tokens CSS (`:root`) & Design System** | `L1` – `L1600` | Variáveis CSS, cores WCAG, `.dash-radar-grid`, tabelas `.modern-table`, modais e botões. |
| **Estilos de Modais Específicos & Crediário** | `L1600` – `L5600` | Estilos do Gerenciador do Sistema, Visão Geral de Estoque, Relatórios e Modal de Edição de Pedido (`#creditEditOrderModal`). |
| **Aba 1: Dashboard (`#tabDashboardSection`)** | `L5700` – `L5930` | Hero Card de faturamento, KPIs de hoje, `#dashRadarGrid` (Crediário, Estoque Crítico e Validade 3 Meses), Top Sellers e gráfico semanal. |
| **Aba 2: Frente de Caixa / PDV (`#tabPdvSection`)** | `L5930` – `L6050` | Busca de produtos no caixa, carrinho, descontos, seleção de cliente e checkout. |
| **Aba 3: Estoque (`#tabEstoqueSection`)** | `L6050` – `L6210` | KPIs de custo (Admin), `#stockValidityAlertBanner` (alerta 3 meses), filtros (`#filterCategorySelect`, `#filterStatusSelect`, `#filterValidadeSelect`) e `#productsTableBody`. |
| **Abas 4 a 8: Promoções, Relatórios, Clientes, Usuários, Personalização** | `L6210` – `L7650` | Seções principais das demais abas operacionais e administrativas. |
| **Painel do Gerenciador do Sistema (`#systemManagerModal`)** | `L7650` – `L8500` | Abas de Licença, Rotinas de Backup, Patches Incrementais e Logs Forenses. |
| **Modais de Produto (`#newProductModal` / `#editProductModal`)** | `L8660` – `L8870` | Formulários de criação e edição de produto, upload WebP e campo opcional `#newProdValidade` / `#editProdValidade` com botão `Limpar`. |
| **Modal de Visão Geral do Estoque (`#modalVisaoGeralEstoque`)** | `L9830` – `L10050` | Panorama de unidades por categoria, filtros de estoque/validade e tabela rápida. |
| **Modal de Edição de Pedido do Crediário (`#creditEditOrderModal`)** | `L10200` – `L10650` | Modal de dimensões fixas (`920px × 680px`) com 3 etapas: `Itens`, `Pagamentos` e `Revisão`. |
| **Adaptador IPC (`apiRequest` / `handleIpcRequest`)** | `L11200` – `L11900` | Roteamento de chamadas `/api/...` da interface para `window.api.*` do `preload.cjs`. |
| **Lógica JS: Dashboard & Radar** | `L12000` – `L12600` | `loadDashboardMetrics()`, `handleRadarEstoqueClick()`, `handleRadarValidadeClick()`. |
| **Lógica JS: PDV & Checkout** | `L12600` – `L13450` | `searchProductsForPos()`, carrinho, cálculo de pagamentos mistos, parcelas e finalização. |
| **Lógica JS: Visão Geral & Tabela de Estoque** | `L13450` – `L14100` | `formatProductValidityBadge()`, `renderizarTabelaProdutosVg()`, `loadProductsList()`, `renderProductsTable()`, `newProductForm`. |
| **Lógica JS: Relatórios & Exportação CSV** | `L14400` – `L16700` | Gráficos, modais analíticos de vendas/custos/meios de pagamento e extrato de movimentações de estoque. |
| **Lógica JS: Edição de Produto** | `L17000` – `L17130` | `openEditProductModal()` e submit de `editProductForm`. |
| **Lógica JS: Clientes, Crediário & Edição de Pedido** | `L17200` – `L19300` | Listagem paginada de clientes, carnês, lembretes WhatsApp e controlador do modal de edição de pedidos. |
| **Lógica JS: Personalização & Gerenciador do Sistema** | `L19300` – `L20590` | Editor de temas em tempo real, backups, patches e visualizador de logs forenses. |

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
  npm run patch:create -- 1.2.5 "Descrição da atualização"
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

1. **Zero Emojis na UI**: Use apenas ícones vetoriais SVG inline (`AppIcons` ou `<svg class="ui-icon">`).
2. **Alinhamento e Fonte Tabular**: Dados numéricos, preços, datas (`DD/MM/AAAA`), códigos e contadores devem usar a classe `.tabular-font` (`JetBrains Mono`).
3. **Proteção de Custos para `CAIXA`**: Qualquer novo endpoint/canal que retorne produtos ou relatórios deve filtrar `preco_custo`, `lucro` e `margem` quando `cargo !== 'ADMIN'`.
4. **Versionamento Sincronizado**: Ao concluir uma funcionalidade, incremente a versão em `package.json`, `package-lock.json`, `installer.iss` e `patch_installer.iss`, execute `npm run obsidian:sync` e atualize a [[Linha do Tempo de Versões]].
