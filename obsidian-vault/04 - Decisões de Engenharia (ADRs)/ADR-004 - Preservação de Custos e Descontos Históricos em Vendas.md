---
title: "ADR-004 - Preservação de Custos e Descontos Históricos em Vendas"
aliases:
  - ADR-004
  - Custos Históricos
tags:
  - adr
  - banco-de-dados
  - financeiro
status: "Aceito"
data: "2026-10-20"
---

# ADR-004: Preservação de Custos e Descontos Históricos em Vendas

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Esquema SQLite & Migrações]] • [[Clientes, Crediário & Edição de Pedidos]]

## Contexto
Se o relatório de vendas calculasse o CMV consultando `produtos.preco_custo` atual, qualquer reajuste de custo de um fornecedor reescreveria retroativamente o lucro de vendas passadas. Da mesma forma, editar repetidamente a quantidade de um item com desconto no crediário acumulava desvios de arredondamento.

## Decisão
1. Gravamos `preco_custo_unitario` e `custo_historico_estimado` diretamente em `itens_venda` no instante da venda. Para vendas legadas anteriores à coluna, a migração congela uma única vez o custo conhecido marcando `custo_historico_estimado = 1`.
2. Gravamos `desconto_base_centavos` e `quantidade_base_desconto` em `itens_venda`. Quando a quantidade de um item existente é alterada na edição de pedido do crediário, o desconto é derivado da razão inteira original e arredondado uma única vez.

## Consequências
- **Positivas**: Imutabilidade contábil do lucro histórico e estabilidade matemática ao editar pedidos do crediário quantas vezes for necessário.
