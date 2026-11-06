---
title: "Relatórios Financeiros & Conciliação"
aliases:
  - Relatórios
  - Conciliação Financeira
  - Exportação CSV
tags:
  - modulo
  - relatorios
  - financeiro
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# Relatórios Financeiros & Conciliação

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[ADR-001 - Aritmética Monetária em Centavos Inteiros]] • [[Auditorias & Verificações de Integridade]]

---

## 1. Conciliação Matemática entre Cabeçalho, Tabelas e Gráficos (v1.2.1)

Arquivos principais: `src/services/reportService.js` e `src/services/reportCalculations.js`.

Para garantir que **nenhum centavo divirja** entre os KPIs do topo, os modais analíticos, o ranking de produtos/categorias e os meios de pagamento, o sistema adota duas bases financeiras explicitamente separadas:

| Indicador | Fórmula Exata | Onde é Utilizado |
| :--- | :--- | :--- |
| **Receita Líquida da Loja (`receita_loja`)** | $\text{Bruto dos Itens} - \text{Descontos} + \text{Acréscimo da Loja}$ | Faturamento Líquido no Dashboard/Relatórios, Lucro Bruto, Margem, Ranking de Produtos/Categorias e Gráfico de Faturamento. |
| **Total Transacionado (`total_transacionado`)** | $\text{Receita da Loja} + \text{Taxa de Cartão Repassada}$ | Comprovante da venda, conciliação de maquininha/caixa e coluna específica na exportação CSV. |
| **Lucro Bruto Real** | $\text{Receita da Loja} - \text{CMV Histórico Congelado}$ | Painel de Lucratividade e Modal de Custos vs Vendas. |

### Rateio Proporcional de Acréscimos da Loja em Centavos:
- Quando uma venda possui `acrescimo_loja > 0`, esse valor é distribuído entre os itens da venda proporcionalmente ao subtotal após descontos (ou proporcionalmente às quantidades, se os subtotais forem zero).
- O algoritmo em `reportCalculations.js` opera em centavos inteiros e distribui os restos de forma determinística, fazendo com que a soma da receita e do lucro por produto e por categoria **feche em 100%** com o cabeçalho geral do relatório.

---

## 2. Detalhamento Real de Meios de Pagamento e Vendas Mistas

- O relatório consolida os registros efetivos de `venda_pagamentos` (e não apenas o rótulo geral `MULTIPLO` de `vendas.forma_pagamento`).
- Em uma venda paga parte em Dinheiro e parte em Cartão de Crédito parcelado em 4x, cada meio recebe seu valor exato e o cartão entra corretamente no resumo de parcelamentos.
- A taxa de cartão repassada (`acrescimo_cartao`) é atribuída primeiro aos pagamentos em cartão; os demais componentes (bruto, desconto, acréscimo da loja) são rateados proporcionalmente em centavos.

---

## 3. Fuso Horário Local, Paginação Completa e Exportação CSV

- **Fuso Horário Local Consistente**: Timestamps UTC gravados pelo SQLite (`YYYY-MM-DD HH:MM:SS`) são convertidos de forma uniforme tanto nos filtros de período (`hoje`, `semanal`, `mensal`, `personalizado`) quanto na exibição em tabelas, comprovantes e gráficos.
- **Paginação Sem Truncamento**: O modal de detalhamento bruto carrega o período completo paginado em blocos de 50 registros, mantendo contadores globais exatos mesmo acima de 200 vendas.
- **Exportação CSV Integral (UTF-8 com BOM)**: Tanto o CSV de Vendas (`exportSalesReportCsv`) quanto o CSV de Movimentações de Estoque (`exportStockMovementsCsv`) exportam 100% dos registros do período filtrado (sem o limite antigo de 100 linhas), prontos para abertura direta no Microsoft Excel.
