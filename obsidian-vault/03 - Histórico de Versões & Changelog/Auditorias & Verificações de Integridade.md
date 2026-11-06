---
title: "Auditorias & Verificações de Integridade"
aliases:
  - Auditorias
  - Testes de Regressão
  - Verificações de Integridade
tags:
  - auditoria
  - testes
  - qualidade
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# Auditorias & Verificações de Integridade

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Linha do Tempo de Versões]] • [[ADR-003 - Isolamento Obrigatório de Testes no Runtime Electron]]

---

## 1. Visão Geral do Ciclo de Auditorias Técnicas

Ao longo da evolução entre as versões `1.1.0` e `1.2.4`, o sistema passou por **5 auditorias técnicas formais** documentadas na raiz do projeto, acompanhadas de suítes automatizadas de regressão em `tests/`:

```mermaid
flowchart TD
    A1["1. Análise Inicial do Projeto (13/10/2026)\nANALISE_PROJETO.md (30 achados P1/P2/P3)"]
    C1["Correção em 6 Etapas + Crediário\nIMPLEMENTACAO_MELHORIAS.md & IMPLEMENTACAO_CREDIARIO.md (74 testes)"]
    A2["2. Verificação de Integridade + Validade 3M (20/10/2026)\nVERIFICACAO_INTEGRIDADE & CORRECOES_INTEGRIDADE (82 testes)"]
    A3["3. Auditoria de Cálculos de Relatórios (20/10/2026)\nAUDITORIA_CALCULOS_RELATORIOS & CORRECOES v1.2.1 (96 testes)"]
    A4["4. Auditoria de Utilidade e Segurança de Logs (20/10/2026)\nAUDITORIA_LOGS & CORRECOES_LOGS v1.2.3 (107 testes)"]
    A5["5. Verificação de Personalização em Patches (20/10/2026)\nVERIFICACAO_PERSONALIZACAO_PATCH v1.2.4 (108 testes)"]

    A1 --> C1 --> A2 --> A3 --> A4 --> A5
```

---

## 2. Resumo dos Documentos de Auditoria na Raiz

| Documento na Raiz | Versão Alvo | Principais Problemas Resolvidos | Suíte de Teste Correspondente |
| :--- | :---: | :--- | :--- |
| `ANALISE_PROJETO.md` + `IMPLEMENTACAO_MELHORIAS.md` | `1.1.0` | Contrato IPC de estorno, agregação de SKU repetido, crediário 1x, idempotência de venda, validação prévia de `.pdvbackup` com rollback, snapshot WAL pré-patch, rotação segura de backups e cálculos em centavos. | `tests/sales.test.js`, `tests/financial_regressions.test.js`, `tests/recovery_regressions.test.js`, `tests/security_reporting_regressions.test.js` |
| `IMPLEMENTACAO_CREDIARIO.md` | `1.1.0` / `1.1.1` | Edição transacional de pedidos do crediário preservando parcelas pagas, preços/custos históricos e devolução diferencial de estoque. | `tests/credit_orders.test.js` |
| `VERIFICACAO_INTEGRIDADE_2026-10-20.md` + `CORRECOES_INTEGRIDADE_2026-10-20.md` | `1.2.0` | Escape HTML/atributos universal contra XSS, restrição administrativa no relatório de movimentações de estoque, validação de inteiros de estoque, preservação de `desconto_base_centavos` e exigência de cartão quando há `acrescimo_cartao`. | `tests/integrity_regressions.test.js`, `tests/inventory.test.js` |
| `AUDITORIA_CALCULOS_RELATORIOS_2026-10-20.md` + `CORRECOES_RELATORIOS_E_PATCH_2026-10-20.md` | `1.2.1` | Conciliação exata de `acrescimo_loja` rateado entre itens e categorias, detalhamento real de vendas mistas em `venda_pagamentos`, exportação CSV integral via serviço, paginação de 50 vendas no modal bruto, média ponderada de preço unitário e script `preserve_customization.cjs`. | `tests/report_calculations.test.js`, `tests/reports_ui.test.js`, `tests/customization_preservation.test.js` |
| `AUDITORIA_LOGS_2026-10-20.md` + `CORRECOES_LOGS_2026-10-20.md` | `1.2.3` | Gravação de logs da sessão `MASTER` com `usuario_id = NULL`, cobertura dos 84 canais IPC, sanitização de chaves de senha/token e PII, serialização tolerante a ciclos/`BigInt`, deduplicação em janela de 10s e arquivo alternativo `diagnostico.jsonl`. | `tests/diagnostics.test.js`, `tests/diagnostics_ui.test.js` |
| `VERIFICACAO_PERSONALIZACAO_PATCH_2026-10-20.md` | `1.2.4` | Proteção `onlyifdoesntexist` para imagens e fontes existentes em `public\` nos instaladores de patch `.exe` e `.phypatch`, comprovada em 4 cenários de instalação isolada com verificação `SHA-256`. | `tests/customization_preservation.test.js`, `tests/patchService.test.js` |
