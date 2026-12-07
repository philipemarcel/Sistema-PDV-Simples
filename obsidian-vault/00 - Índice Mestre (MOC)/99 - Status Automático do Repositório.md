---
title: "99 - Status Automático do Repositório"
aliases:
  - Status do Repositório
  - Telemetria do Projeto
tags:
  - moc
  - status
  - telemetria
versao: "1.6.0"
atualizado_em: "2026-12-07"
gerado_por: "scripts/sync_obsidian_vault.js"
---

# 99 - Status Automático do Repositório

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[02 - Guia de Contexto Rápido para IA]] • [[Linha do Tempo de Versões]]

> [!success] Sincronização Automática Ativa (`npm run obsidian:sync`)
> Esta nota é gerada e atualizada automaticamente por `scripts/sync_obsidian_vault.js` a partir da inspeção direta do código-fonte, esquema SQLite e suíte de testes.

---

## 1. Indicadores Estruturais da Versão `v1.6.0`

| Métrica do Projeto | Valor Atual | Fonte Verificada |
| :--- | :---: | :--- |
| **Versão Oficial do Sistema** | `v1.6.0` | `package.json` / `installer.iss` / `patch_installer.iss` |
| **Serviços de Domínio (`src/services/`)** | **18** | `src/services/*.js` |
| **Tabelas SQLite Mapeadas** | **18** | `src/db/schema.sql` + `patchService.js` |
| **Canais IPC Expostos no Preload** | **92** | `preload.cjs` |
| **Arquivos de Teste (`tests/*.test.js`)** | **28** | `tests/` |
| **Notas & Mapas no Cofre Obsidian** | **25** | `obsidian-vault/` |

---

## 2. Serviços de Backend Ativos (18)

- `src/services/authService.js`
- `src/services/backupScheduler.js`
- `src/services/backupService.js`
- `src/services/categoryService.js`
- `src/services/clientService.js`
- `src/services/creditOrderService.js`
- `src/services/customizationService.js`
- `src/services/diagnosticLogger.js`
- `src/services/imageService.js`
- `src/services/patchService.js`
- `src/services/productService.js`
- `src/services/promotionService.js`
- `src/services/reportCalculations.js`
- `src/services/reportService.js`
- `src/services/saleService.js`
- `src/services/sessionService.js`
- `src/services/systemManagerService.js`
- `src/services/updateService.js`

---

## 3. Tabelas SQLite Ativas (18)

- `usuarios`
- `categorias`
- `produtos`
- `movimentacoes_estoque`
- `vendas`
- `itens_venda`
- `devolucoes`
- `promocoes`
- `clientes`
- `venda_pagamentos`
- `parcelas_credito`
- `crediario_pagamentos`
- `crediario_pagamento_alocacoes`
- `auditoria_logs`
- `configuracoes`
- `venda_requisicoes`
- `venda_edicoes`
- `patch_historico`

---

## 4. Suítes de Teste Automatizadas (28)

- `tests/application.test.js`
- `tests/auth.test.js`
- `tests/backup.test.js`
- `tests/crediario_agrupamento_avulso.test.js`
- `tests/crediario_ui.test.js`
- `tests/credit_orders.test.js`
- `tests/customization.test.js`
- `tests/customization_preservation.test.js`
- `tests/diagnostics.test.js`
- `tests/diagnostics_ui.test.js`
- `tests/financial_regressions.test.js`
- `tests/integrity_regressions.test.js`
- `tests/inventory.test.js`
- `tests/migration_regressions.test.js`
- `tests/obsidian_vault.test.js`
- `tests/patchService.test.js`
- `tests/recovery_regressions.test.js`
- `tests/report_calculations.test.js`
- `tests/reports_promotions.test.js`
- `tests/reports_ui.test.js`
- `tests/sales.test.js`
- `tests/security_reporting_regressions.test.js`
- `tests/stockMovementsReport.test.js`
- `tests/stockOverview.test.js`
- `tests/systemManager.test.js`
- `tests/today_modifications_backend.test.js`
- `tests/today_modifications_ui.test.js`
- `tests/updateService.test.js`
