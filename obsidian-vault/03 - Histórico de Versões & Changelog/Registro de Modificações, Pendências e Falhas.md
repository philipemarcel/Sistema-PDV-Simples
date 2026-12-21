---
title: "Registro de Modificações, Pendências e Falhas"
aliases:
  - Registro Contínuo
  - Pendências e Falhas
  - Log de Modificações
tags:
  - changelog
  - pendencias
  - falhas
  - governanca
versao: "1.6.1"
atualizado_em: "2026-12-21"
---

# Registro de Modificações, Pendências e Falhas

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[02 - Guia de Contexto Rápido para IA]] • [[Linha do Tempo de Versões]] • [[99 - Status Automático do Repositório]] • [[Plano de Correção do PDV]]

> [!important] Regra Estrita de Manutenção Contínua
> Esta nota deve ser consultada antes e atualizada **obrigatoriamente a cada modificação** no repositório, conforme definido em `AGENTS.md` e `.agents/rules/obsidian-context.md`. Toda alteração deve registrar explicitamente **Modificações**, **Pendências** e **Falhas/Erros** (inclusive para declarar quando não houver pendências ou falhas abertas).

---

## 1. Pendências Ativas

| ID | Data | Módulo | Descrição | Prioridade | Status |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `PEND-001` | `2026-12-07` | `Obsidian / Git` | `obsidian-vault/.obsidian/appearance.json` e `obsidian-vault/.obsidian/workspace.json` possuem alterações locais não commitadas (preferências locais do editor Obsidian — avaliar se devem entrar no `.gitignore` ou permanecer fora de commits funcionais). | Baixa | `ABERTA` |
| `PEND-002` | `2026-12-07` | `Obsidian Canvas` | `obsidian-vault/05 - Mapa Visual (Canvas)/Arquitetura_Sistema_PDV.canvas` ainda reflete a visão da v1.2.5 e pode ser atualizado futuramente para incluir `UpdateService`, frontend modularizado (`public/js/*`) e as novas tabelas de crediário (`crediario_pagamentos`, `crediario_pagamento_alocacoes`). | Baixa | `ABERTA` |
| `PEND-003` | `2026-12-08` | PDV e crediário | Expor entrada mais crediário no pagamento misto e conferir a composição em comprovante, relatório e estorno. C07 do [[Plano de Correção do PDV]]. | Alta | `ABERTA` |
| `PEND-004` | `2026-12-08` | Operação do balcão | Implementar controle por turno, devolução parcial, troca, segunda via e retomada de venda. E01 a E04. | Alta | `ABERTA` |
| `PEND-005` | `2026-12-08` | Gestão da loja | Implementar limite de crédito e correção de baixa, inventário, compras, catálogo e reposição. E05 a E07. | Média | `ABERTA` |
| `PEND-006` | `2026-12-08` | Manutenção e recuperação | Homologar Electron em uma série suportada e ensaiar a restauração de uma cópia externa em outro computador. M01 e M02. | Alta | `ABERTA` |
| `PEND-007` | `2026-12-08` | Integrações | Confirmar necessidade de NFC-e, PIX integrado, TEF e múltiplos terminais conforme UF, equipamentos e operação da loja. | Condicional | `ABERTA` |
| `PEND-008` | `2026-12-08` | Crediário | Proteger o recebimento avulso contra reenvio após perda de resposta. C08, funcionalidade atual. | Alta | `ABERTA` |
| `PEND-009` | `2026-12-08` | Financeiro | Implementar relatório por data de recebimento e restituição, com lançamento por meio e vínculo ao fechamento de turno. E08, nova implementação. | Alta | `ABERTA` |

---

## 2. Falhas e Erros Ativos

| ID | Data | Módulo | Sintoma / Erro | Causa | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| `FALHA-001` | `2026-12-08` | PDV e crediário | O registro do estorno integral não informa quanto da dívida foi cancelado, quanto precisa voltar ao cliente e quanto foi efetivamente restituído. | `refundSale` cancelava as parcelas e gravava apenas o total comercial em `devolucoes` sem separação financeira nem confirmação de restituição. Resolvido na `v1.6.1` (C04 do [[Plano de Correção do PDV]]). | `RESOLVIDA` |
| `FALHA-002` | `2026-12-08` | Checkout | O primeiro cadastro encontrado pode ser vinculado à venda sem seleção do operador. | A confirmação usa `matchedClients[0]` quando há texto no campo e nenhum cadastro selecionado. C01. | `ABERTA` |
| `FALHA-003` | `2026-12-08` | Estoque e PDV | Produto vencido pode ser vendido. | A validade gera aviso visual e não é validada no serviço de venda. C02. | `ABERTA` |
| `FALHA-004` | `2026-12-08` | Dashboard | O radar ignora SKUs críticos fora da primeira página. | O filtro usa uma consulta limitada a 100 produtos. C03. | `ABERTA` |
| `FALHA-005` | `2026-12-08` | Relatórios | O CSV apresenta o total transacionado como valor pago pelo cliente. | O relatório usa a data e o total da venda, inclusive para valores financiados. A correção está em C05. O relatório por data de recebimento e restituição está planejado em E08. | `ABERTA` |
| `FALHA-006` | `2026-12-08` | Extrato de estoque | Alterar o custo no catálogo altera o valor de movimentações de períodos anteriores. | A consulta usa o custo atual em `produtos.preco_custo`. C06. | `ABERTA` |

### Falhas / Inconsistências Resolvidas na Auditoria de 07/12/2026
- **Regra sem carregamento incondicional (`RESOLVIDA`)**: `.agents/rules/obsidian-context.md` não possuía `trigger: always_on` nem havia `AGENTS.md` na raiz do repositório, permitindo alterações de código sem atualização sistemática do cofre e sem registro formal de pendências/falhas.
- **Defasagem de documentação para `v1.6.0` (`RESOLVIDA`)**: Notas centrais (`00 - Home`, `01 - Escopo`, `02 - Guia de Contexto Rápido para IA`, `Arquitetura Electron & IPC`, `Esquema SQLite & Migrações`, `Sistema de Atualizações & Patches`, `Gerenciador`, `PDV`, `Relatórios`, `Personalização`, `Linha do Tempo`) listavam dados antigos (ex.: `public/index.html` com >20.500 linhas pré-modularização, contagem de 84 IPCs e 16 tabelas, link quebrado `[[Gerenciador do Sistema, Backups & Patches]]` e ausência de entradas `1.5.1`–`1.5.15`).

---

## 3. Histórico de Modificações (Mais Recente Primeiro)

### `2026-12-21` — Refinamento de UX da Tela de Clientes, Crediário, Lembretes, Estorno e Restituição (`v1.6.1`)

- **Modificações**:
  - **Eliminação de overflow horizontal nas 4 tabelas de Clientes & Crediário (`public/js/utils.js`, `public/css/app.css`, `public/index.html`, `public/js/clients.js`)**:
    - Desativado o `min-width: containerW + 90px` artificial em `public/js/utils.js` para tabelas `.crediario-table`, ocultando `.table-top-scrollbar` quando a tabela já cabe no contêiner.
    - Criada classe `.modern-table.crediario-table` com espaçamento compacto e `.crediario-actions-row` em linha única, garantindo 0px de corte horizontal em `1366×820` na Lista de Clientes, Histórico do Cliente (6 colunas enxutas), Crediário & Parcelas (incluindo sub-tabela agrupada) e Lembretes de Vencimento (6 colunas consolidando Vencimento & Prazo).
  - **Filtros rápidos, ordenação e clareza na tela de Clientes & Crediário (`public/index.html`, `public/js/clients.js`, `public/js/reports.js`)**:
    - Adicionados filtros de 1 clique (`Todos`, `Em aberto`, `A restituir` dinâmico e `Em dia`) com contadores e seletor de ordenação (`Mais recentes`, `Maior saldo`, `Nome A–Z`).
    - CPF em linha única (`nowrap`), clique direto no nome do cliente ou badge de saldo abrindo a ficha/parcelas, telefone mascarado no cabeçalho do modal do cliente com badges `Saldo Devedor` e `A restituir`, aba renomeada para `Crediário & Parcelas` com contador de pendências, tradução de `CREDITO_LOJA` → `Crediário` / `CONCLUIDA` → `CONCLUÍDA` e remoção de botões `Fechar` duplicados nos rodapés dos modais de Cliente e Lembretes.
  - **Estrutura fixa de cabeçalho e rodapé em `#sudoRefundModal` e `#confirmRestituicaoModal` (`public/index.html`, `public/css/app.css`, `public/js/reports.js`)**:
    - Reestruturados os modais de Estorno e Restituição com cabeçalho fixo (`×`), corpo rolável e rodapé sempre ancorado, eliminando o corte dos botões de confirmação e a duplicidade de "Valor Comercial", além de campo monetário com prefixo `R$` e botão `Valor total` (`fillFullRestituicaoValor`).
  - **Cobertura de Testes**:
    - Ampliado `tests/support/crediario-ui-smoke.mjs` verificando rótulo amigável (`Crediário (2x)`), ausência de overflow horizontal em `#subTabHistorico` e filtro rápido `A restituir`.
  - Arquivos modificados: `public/css/app.css`, `public/index.html`, `public/js/clients.js`, `public/js/reports.js`, `public/js/utils.js`, `tests/support/crediario-ui-smoke.mjs`, `obsidian-vault/02 - Módulos & Serviços/Clientes, Crediário & Edição de Pedidos.md`, `obsidian-vault/03 - Histórico de Versões & Changelog/Registro de Modificações, Pendências e Falhas.md`.
- **Pendências**:
  - `PEND-001` a `PEND-009` permanecem abertas (nenhuma nova pendência criada por este refinamento de UX).
- **Falhas / Erros**:
  - Corrigida falha visual em `public/js/utils.js` onde tabelas `.crediario-table` sofriam `min-width = containerW + 90px` forçado, cortando as colunas `Valor` e `Ações` em `1366×820` (`RESOLVIDA`).
  - `FALHA-002` a `FALHA-006` seguem abertas conforme planejado no [[Plano de Correção do PDV]].
- **Verificação**:
  - Inspeção visual Antes/Depois no Electron (`1366×820`), `npm run obsidian:sync` e `npm test` (145/145 aprovados).

### `2026-12-21` — Estorno no Crediário do Cliente, Separação Dívida vs Restituição (`C04` / `v1.6.1`) e Sincronização com Histórico de Vendas

- **Modificações**:
  - **Esquema SQLite e Migrações (`src/db/schema.sql`, `src/config/database.js`)**:
    - Adicionadas colunas financeiras em `devolucoes`: `valor_divida_cancelada`, `valor_a_restituir`, `valor_restituido`, `status_restituicao` (`NAO_APLICAVEL`, `PENDENTE`, `PARCIAL`, `CONCLUIDA`, `DESCONHECIDA`), `origem`, `composicao_json` e `idempotency_key` (com índice único parcial).
    - Criada a tabela `devolucao_restituicoes` (`devolucao_id`, `venda_id`, `cliente_id`, `usuario_admin_id`, `valor`, `forma_restituicao`, `referencia`, `observacao`, `idempotency_key`, `criado_em`) para registrar cada confirmação financeira de devolução ao cliente.
    - Migrações idempotentes preservam registros legados de `devolucoes` com `status_restituicao = 'DESCONHECIDA'` e `valor_restituido = 0` sem inventar saída de caixa. Corrigida também a condição regex da migração legada `ON DELETE SET NULL` de `devolucoes` para atuar apenas quando `usuarios(id)` ainda possui `ON DELETE RESTRICT`, preservando 100% dos campos financeiros em reinícios do banco.
  - **Lógica Financeira no Backend (`src/services/saleService.js`, `src/services/clientService.js`, `src/services/reportService.js`)**:
    - Implementado `SaleService.previewRefund(vendaId)` com decomposição exata em centavos (`valor_comercial = valor_divida_cancelada + valor_a_restituir`), rastreabilidade de pagamentos à vista/cartão e recebimentos do crediário por alocação (sem dupla contagem em recebimentos compartilhados entre vendas ou pedidos editados no `CreditOrderService`), além de sugestão de meio de restituição.
    - Evoluído `SaleService.refundSale` com suporte a `origem`, `idempotency_key`, confirmação imediata opcional de restituição e cancelamento apenas de parcelas em aberto (`PENDENTE`/`ATRASADA`), preservando o histórico de parcelas já `PAGA`.
    - Implementado `SaleService.confirmRefundRestitution` (integral ou parcial, idempotente e auditável) e enriquecidos `SaleService.getSaleById`, `ClientService.listClients`/`getClientById`/`getClientHistory`/`getClientCrediarioPagamentos` (`total_a_restituir`, `saldo_aberto`, `status_restituicao`, `venda_status`) e `ReportService.getSalesReport` (KPIs e linhas com `valor_divida_cancelada`, `valor_a_restituir`, `valor_restituido`, `status_restituicao`).
  - **IPC & Interface Sincronizada (`main.js`, `preload.cjs`, `public/js/api.js`, `public/index.html`, `public/css/app.css`, `public/js/reports.js`, `public/js/clients.js`)**:
    - Adicionados canais IPC `vendas:preparar-estorno` e `vendas:confirmar-restituicao` (ambos `ADMIN`, com Sudo Mode em estorno e restituição) e corrigido log de justificativa em `vendas:estornar`.
    - Adicionados botões **Estornar** e **Restituir** diretamente no **Crediário do Cliente** (Histórico de Compras do Cliente, Parcelas em Aberto — inclusive dentro de parcelas agrupadas expandidas — e Comprovante da Venda), indicador `Restituir R$ ...` na lista/cabeçalho do cliente e modal `#confirmRestituicaoModal`.
    - Elevado `z-index` de `#sudoRefundModal` (`1200`) acima do modal do cliente (`1050`) e do comprovante (`1100`), com exibição em tempo real dos 3 KPIs financeiros (`Total Comercial`, `Dívida Cancelada`, `A Restituir`) e escolha explícita entre deixar pendente ou confirmar restituição no ato.
    - Criada `syncAllViewsAfterRefund(vendaId)` para sincronizar simultaneamente **Crediário do Cliente** (histórico, parcelas, lembretes, cabeçalho e lista de clientes), **Histórico de Vendas (Relatórios)**, **Comprovante da Venda**, **Estoque** e **Dashboard**.
  - **Versionamento e Testes**:
    - Versão incrementada sincronizadamente para `1.6.1` em `package.json`, `package-lock.json`, `installer.iss` e `patch_installer.iss`.
    - Criada suíte `tests/crediario_estorno_restituicao.test.js` (8 testes cobrindo sem baixa, parcial em etapas, quitada com confirmação imediata, recebimento compartilhado, pedido editado + pagamento misto, idempotência/rollback, banco legado e persistência pós-reinício) e ampliado `tests/support/crediario-ui-smoke.mjs` para validar estorno no crediário, sincronização com Histórico de Vendas e confirmação de restituição via PIX no Electron.
  - Arquivos modificados: `src/db/schema.sql`, `src/config/database.js`, `src/services/saleService.js`, `src/services/clientService.js`, `src/services/reportService.js`, `main.js`, `preload.cjs`, `public/js/api.js`, `public/index.html`, `public/css/app.css`, `public/js/reports.js`, `public/js/clients.js`, `tests/crediario_estorno_restituicao.test.js`, `tests/support/crediario-ui-smoke.mjs`, `package.json`, `package-lock.json`, `installer.iss`, `patch_installer.iss` e notas do Cofre Obsidian.
- **Pendências**:
  - `PEND-001` a `PEND-009` permanecem abertas (C04 concluído; C01, C02, C03, C05, C06, C07, C08 e E01–E08 seguem no [[Plano de Correção do PDV]]).
- **Falhas / Erros**:
  - `FALHA-001` marcada como **`RESOLVIDA`** na `v1.6.1`.
  - Corrigidas também duas falhas pré-existentes de migração em `src/config/database.js` detectadas pelo teste de persistência pós-reinício (`RESOLVIDA`):
    1. A migração legada `ON DELETE SET NULL` de `devolucoes` disparava a cada abertura do banco porque `vendas(id)` possui `ON DELETE RESTRICT` (restringida via regex apenas para `usuarios(id) ON DELETE RESTRICT`, preservando todas as colunas financeiras).
    2. A migração `parcelas_credito` em `applyBusinessMigrations` disparava falsamente ao reabrir bancos com `valor_pago` (`CHECK`) e executava `DROP TABLE parcelas_credito` com `foreign_keys = ON`, falhando com `SQLITE_CONSTRAINT_TRIGGER` quando havia alocações em `crediario_pagamento_alocacoes` (corrigida com regex específica para `CHECK` de `status`, DDL completo na criação e `foreign_keys = OFF/ON` seguro na migração legada).
  - `FALHA-002` a `FALHA-006` seguem abertas conforme planejado no [[Plano de Correção do PDV]].
- **Verificação**:
  - `npm run obsidian:sync` (v1.6.1 alinhada) e `npm test` (145/145 testes aprovados no Electron isolado).

### `2026-12-08` — Plano de correção organizado em três frentes

- **Modificações**
  - Organizado o plano em pendências das funcionalidades atuais, novas implementações e integrações, e manutenção. A correção do relatório atual ficou em C05, a proteção contra reenvio em C08 e o novo relatório de entradas e saídas em E08. As pendências do cofre e do Canvas foram incluídas em M03.
  - Arquivos modificados no cofre. [[Plano de Correção do PDV]], [[Registro de Modificações, Pendências e Falhas]], [[00 - Home & Mapa do Projeto]], [[99 - Status Automático do Repositório]], [[PDV, Vendas & Pagamentos]], [[Clientes, Crediário & Edição de Pedidos]] e [[Relatórios Financeiros & Conciliação]].
- **Pendências**
  - `PEND-001` a `PEND-007` seguem abertas. Registrados separadamente o reenvio de recebimento avulso (`PEND-008`) e o novo relatório por data do evento (`PEND-009)).
- **Falhas / Erros**
  - `FALHA-001` a `FALHA-006` seguem abertas. A revisão documental detalha a referência da `FALHA-005` e seu vínculo com o novo relatório.

### `2026-12-08` — Plano de correção após auditoria do PDV

- **Modificações**
  - Criado o [[Plano de Correção do PDV]] com evidências, dependências, critérios de aceite, decisões de produto e requisitos de migração e liberação. Registradas as pendências e falhas identificadas na auditoria. Corrigida a descrição da exigência de cliente no checkout para refletir a regra do IPC vigente.
  - Arquivos modificados no cofre. [[Plano de Correção do PDV]], [[Registro de Modificações, Pendências e Falhas]], [[00 - Home & Mapa do Projeto]], [[01 - Escopo & Visão do Produto]], [[99 - Status Automático do Repositório]], [[Esquema SQLite & Migrações]], [[PDV, Vendas & Pagamentos]], [[Clientes, Crediário & Edição de Pedidos]], [[Estoque, Produtos & Validades]], [[Relatórios Financeiros & Conciliação]], [[Gerenciador do Sistema, Backups & Diagnóstico]] e [[Sistema de Atualizações & Patches]].
- **Pendências**
  - Correções imediatas e financeiras C01 a C07, evolução E01 a E07 e manutenção M01 e M02 aguardam implementação. `PEND-001` e `PEND-002` permanecem abertas. Os itens `PEND-003` a `PEND-007` registram as novas frentes e suas dependências.
- **Falhas / Erros**
  - Abertas `FALHA-001` a `FALHA-006`. As correções correspondentes constam no plano. **RESOLVIDA na documentação** a divergência que descrevia a exigência de cliente como configurável no fluxo vigente do PDV.
- **Verificação**
  - `npm run obsidian:sync` concluído para a versão 1.6.0 e `npm test` com 137 de 137 testes aprovados. Links internos do plano conferidos.

### `2026-12-07` — Refinamento de UX do Modal "Receber Valor Avulso" (`#receberAvulsoModal`)
- **Modificações**:
  - Reestruturado o modal `#receberAvulsoModal` em `public/index.html` e `public/css/app.css` com cabeçalho e rodapé fixos, corpo rolável, controles em 100% de largura alinhados ao Design System (substituindo inputs/selects nativos sem estilização e eliminando o truncamento no campo de observação).
  - Aplicadas regras de UX em `public/js/clients.js`:
    - Formatação monetária `pt-BR` com separador de milhar (`Intl.NumberFormat`), KPIs de resumo e barra de progresso percentual do abatimento (`#avulsoProgressBar`).
    - Campo principal monetário com prefixo `R$`, remoção de *spinners* nativos, botão de limpeza rápida (`×`) e atalhos horizontais com estado ativo (*Próximo vencimento* e *Quitar tudo*).
    - Seleção de forma de pagamento em 1 clique por *pills* com ícones SVG (`Dinheiro`, `PIX`, `Débito`, `Crédito`) sincronizada com `#avulsoFormaPagamento`.
    - Divulgação progressiva da **Ordem de abatimento** via `<details id="avulsoOrdemContainer">` (recolhida por padrão e aberta automaticamente apenas quando um vencimento futuro é pré-selecionado).
    - Recuperação de erro em 1 clique (`Ajustar para R$ ...`) no alerta quando o valor excede o saldo devedor, prévia contextual do próximo vencimento no estado vazio e CTA dinâmico (`Confirmar R$ ...` / `Quitar R$ ...`) com estado `:disabled` visualmente claro.
  - Ampliado o teste E2E em `tests/support/crediario-ui-smoke.mjs` para validar seleção por *pill* de pagamento, botão de ajuste em excesso, progresso percentual, CTA dinâmico e largura total do campo de observação.
  - Arquivos modificados: `public/index.html`, `public/css/app.css`, `public/js/clients.js`, `tests/support/crediario-ui-smoke.mjs`, `obsidian-vault/02 - Módulos & Serviços/Clientes, Crediário & Edição de Pedidos.md`, `obsidian-vault/03 - Histórico de Versões & Changelog/Registro de Modificações, Pendências e Falhas.md`.
- **Pendências**:
  - `PEND-001` e `PEND-002` permanecem abertas (sem novas pendências introduzidas por esta alteração; se o usuário desejar distribuir este ajuste de UX aos clientes, gerar nova release patch).
- **Falhas / Erros**:
  - Nenhuma falha aberta (137/137 testes automatizados aprovados e inspeção visual no Electron confirmada).
- **Verificação**:
  - `npm test` (137/137 aprovados), captura visual no Electron (`avulso-empty.png`) e `npm run obsidian:sync`.

### `2026-12-07` — Auditoria Completa do Cofre Obsidian, Registro Contínuo e Regra Estrita (`v1.6.0`)
- **Modificações**:
  - Criada esta nota (`obsidian-vault/03 - Histórico de Versões & Changelog/Registro de Modificações, Pendências e Falhas.md`) e adicionada aos favoritos do Obsidian (`obsidian-vault/.obsidian/bookmarks.json`).
  - Criado `AGENTS.md` na raiz e atualizado `.agents/rules/obsidian-context.md` (`trigger: always_on`) impondo consulta prévia e atualização obrigatória do cofre a cada modificação com relato explícito de modificações, pendências e falhas/erros.
  - Atualizadas todas as notas defasadas do cofre (`00 - Home & Mapa do Projeto.md`, `01 - Escopo & Visão do Produto.md`, `02 - Guia de Contexto Rápido para IA.md`, `Arquitetura Electron & IPC.md`, `Esquema SQLite & Migrações.md`, `Clientes, Crediário & Edição de Pedidos.md`, `Sistema de Atualizações & Patches.md`, `Gerenciador do Sistema, Backups & Diagnóstico.md`, `PDV, Vendas & Pagamentos.md`, `Relatórios Financeiros & Conciliação.md`, `Personalização Visual & Design System.md` e `Linha do Tempo de Versões.md`) para refletirem a arquitetura `v1.6.0` (18 serviços, 18 tabelas SQLite, 92 canais IPC, frontend modularizado em `public/css/` e 19 módulos em `public/js/`).
  - Aprimorados `scripts/sync_obsidian_vault.js` (validação de sincronia de versão entre `package.json`, `installer.iss` e `patch_installer.iss` e status das regras/registro) e `tests/obsidian_vault.test.js` (asserções de governança e métricas da `v1.6.0`).
- **Pendências**:
  - `PEND-001`: decidir se `obsidian-vault/.obsidian/appearance.json` e `workspace.json` entram no `.gitignore`.
  - `PEND-002`: atualizar `Arquitetura_Sistema_PDV.canvas` para refletir módulos pós-v1.2.5.
- **Falhas / Erros**:
  - Nenhuma falha ativa encontrada após a auditoria; inconsistências documentais e ausência de regra estrita `always_on` resolvidas.
- **Verificação**:
  - `npm run obsidian:sync` e `npm test` executados ao final da entrega.
