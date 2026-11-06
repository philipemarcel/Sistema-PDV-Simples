---
title: "ADR-001 - Aritmética Monetária em Centavos Inteiros"
aliases:
  - ADR-001
  - Centavos Inteiros
tags:
  - adr
  - financeiro
  - arquitetura
status: "Aceito"
data: "2026-10-13"
---

# ADR-001: Aritmética Monetária em Centavos Inteiros

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[PDV, Vendas & Pagamentos]] • [[Relatórios Financeiros & Conciliação]]

## Contexto
Operações de ponto flutuante IEEE 754 em JavaScript produzem imprecisões clássicas (como `1.10 * 3 = 3.3000000000000003` ou `10 / 3 = 3.33` somando `9.99`), causando rejeição indevida de pagamentos exatos em dinheiro, perda de centavos em parcelamentos de crediário e divergência entre o cabeçalho dos relatórios e a soma das tabelas de itens/categorias.

## Decisão
Centralizar toda a aritmética monetária em centavos inteiros (`src/utils/money.js` e `src/services/reportCalculations.js`):
1. Converter valores de entrada para centavos inteiros via `Math.round(Number(val) * 100)`.
2. Distribuir restos de divisão (`totalCents % parcelas` ou rateio proporcional de `acrescimo_loja`) de forma determinística unidade a unidade (1 centavo por parcela/item), garantindo que a soma das partes seja **sempre 100% idêntica** ao total em centavos.
3. Converter de volta para `REAL` (`cents / 100`) exclusivamente na fronteira de persistência/exibição.

## Consequências
- **Positivas**: Zero perda de centavos em carnês, conciliação exata em relatórios e eliminação de falsos erros de pagamento insuficiente.
- **Cuidados**: Qualquer novo cálculo financeiro deve obrigatoriamente usar os helpers de `src/utils/money.js`.
