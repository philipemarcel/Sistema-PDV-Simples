---
title: "Promoções & Descontos"
aliases:
  - Promoções
  - Descontos
tags:
  - modulo
  - promocoes
  - pdv
versao: "1.5.16"
atualizado_em: "2026-12-01"
---

# Promoções & Descontos

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[PDV, Vendas & Pagamentos]] • [[ADR-004 - Preservação de Custos e Descontos Históricos em Vendas]]

---

## 1. Motor de Promoções (`PromotionService`)

Arquivo principal: `src/services/promotionService.js` (e adaptador frontend `public/js/api.js`, `public/js/promotions.js`, `public/js/reports.js`, `public/js/pos.js`, `public/js/products.js`).

- **Alvos de Promoção (`tipo_alvo`)**:
  - `PRODUTO`: Vinculada a um ou mais SKUs/códigos de barras separados por vírgula (`alvo_id`).
  - `CATEGORIA`: Aplicada automaticamente a todos os produtos ativos pertencentes à(s) categoria(s) informada(s) em `alvo_id` (suporta ID único ou lista separada por vírgulas com normalização de espaços).
- **Modalidades de Desconto (`tipo_desconto`)**:
  - `PORCENTAGEM`: Desconto percentual validado no intervalo $(0, 100]$, arredondado em centavos com paridade entre frontend (`calculateItemPromoDiscount`) e backend (`calculateBestDiscount`).
  - `VALOR_FIXO`: Abatimento monetário fixo em reais (`R$`) por unidade (limitado ao preço de venda).
- **Vigência Local & Validação de Datas**:
  - Tanto `PromotionService.getActivePromotions()` quanto `parsePromotionDate()` no frontend interpretam datas no fuso local (incluindo datas sem hora `YYYY-MM-DD`, onde `data_fim` vale até `23:59:59.999` local) e rejeitam intervalos invertidos (`data_inicio > data_fim`).
- **Edição Segura via IPC (`PUT /api/promocoes/:id`)**:
  - O adaptador `public/js/api.js` roteia `PUT /api/promocoes/:id` para `window.api.updatePromocao({ ...body, id })` (`promocoes:update` em `main.js`).
  - Erros de validação ao editar uma promoção são rejeitados de forma atômica, preservando 100% da promoção original no banco de dados.
- **Sincronização e Exibição em Tempo Real**:
  - `fetchActivePromotions()` é acionado na inicialização, após criar/editar/excluir promoções e ao abrir as abas **Frente de Caixa** e **Estoque**, re-renderizando automaticamente o catálogo do PDV, o carrinho e a tabela de produtos com os preços promocionais vigentes.

---

## 2. Preservação de Descontos em Centavos (`desconto_base_centavos`)

- Todo desconto aplicado em um item de venda é limitado ao valor bruto da própria linha (nunca abatendo outros itens nem gerando subtotal negativo).
- Na tabela `itens_venda`, são gravados `desconto_base_centavos` e `quantidade_base_desconto`.
- Caso o pedido seja editado posteriormente no [[Clientes, Crediário & Edição de Pedidos|Modal de Edição do Crediário]] (ex.: alterando a quantidade de `3 → 1 → 3`), o sistema calcula o desconto proporcional pela razão inteira e arredonda uma única vez, impedindo acúmulo de erros de arredondamento.
