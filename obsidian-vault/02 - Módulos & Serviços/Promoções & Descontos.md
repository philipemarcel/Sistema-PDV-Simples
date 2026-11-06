---
title: "Promoções & Descontos"
aliases:
  - Promoções
  - Descontos
tags:
  - modulo
  - promocoes
  - pdv
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# Promoções & Descontos

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[PDV, Vendas & Pagamentos]] • [[ADR-004 - Preservação de Custos e Descontos Históricos em Vendas]]

---

## 1. Motor de Promoções (`PromotionService`)

Arquivo principal: `src/services/promotionService.js`.

- **Alvos de Promoção (`tipo_alvo`)**:
  - `PRODUTO`: Vinculada ao SKU/código de barras específico de um produto (`alvo_id`).
  - `CATEGORIA`: Aplicada automaticamente a todos os produtos ativos pertencentes à categoria (`alvo_id`).
- **Modalidades de Desconto (`tipo_desconto`)**:
  - `PORCENTAGEM`: Desconto percentual validado no intervalo $(0, 100]$.
  - `VALOR_FIXO`: Abatimento monetário fixo em reais (`R$`) por unidade.
- **Edição Segura Sem Perda de Registro**:
  - Erros de validação ao editar uma promoção (como informar percentual $> 100\%$ ou intervalo de datas invertido) são rejeitados de forma atômica, preservando 100% da promoção original no banco de dados (o antigo fallback destrutivo `delete + create` na interface foi eliminado).

---

## 2. Preservação de Descontos em Centavos (`desconto_base_centavos`)

- Todo desconto aplicado em um item de venda é limitado ao valor bruto da própria linha (nunca abatendo outros itens nem gerando subtotal negativo).
- Na tabela `itens_venda`, são gravados `desconto_base_centavos` e `quantidade_base_desconto`.
- Caso o pedido seja editado posteriormente no [[Clientes, Crediário & Edição de Pedidos|Modal de Edição do Crediário]] (ex.: alterando a quantidade de `3 → 1 → 3`), o sistema calcula o desconto proporcional pela razão inteira e arredonda uma única vez, impedindo acúmulo de erros de arredondamento.
