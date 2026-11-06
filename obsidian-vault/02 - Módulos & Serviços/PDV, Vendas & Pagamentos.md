---
title: "PDV, Vendas & Pagamentos"
aliases:
  - PDV
  - Vendas
  - Checkout
tags:
  - modulo
  - pdv
  - vendas
  - financeiro
versao: "1.3.1"
atualizado_em: "2026-11-05"
---

# PDV, Vendas & Pagamentos

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[ADR-001 - Aritmética Monetária em Centavos Inteiros]] • [[Relatórios Financeiros & Conciliação]]

---

## 1. Fluxo Transacional de Checkout (`SaleService.createSale`)

Arquivo principal: `src/services/saleService.js` e `src/utils/money.js`.

Toda venda é processada dentro de uma **transação única SQLite (`db.transaction`)**, garantindo atomicidade absoluta entre registro da venda, baixa de estoque, detalhamento de pagamentos e geração de parcelas.

### Regras Críticas do Checkout:
1. **Idempotência Anti-Duplo Clique (`venda_requisicoes`)**:
   - Cada tentativa de finalização envia uma chave de operação (`idempotency_key` / `client_request_id`).
   - Se a mesma requisição for reenviada, o serviço retorna a venda já gravada sem duplicar cobrança nem baixar estoque duas vezes.
2. **Agregação Cumulativa por SKU**:
   - Caso o carrinho contenha múltiplas linhas com o mesmo `produto_id` (SKU), o serviço soma as quantidades antes de validar contra `quantidade_estoque` e realiza a baixa sobre o saldo acumulado real.
3. **Congelamento de Custo e Base de Desconto**:
   - Cada item vendido grava seu `preco_custo_unitario` vigente no momento da venda (`custo_historico_estimado = 0`), além de `desconto_base_centavos` e `quantidade_base_desconto`.
4. **Aritmética Monetária em Centavos Inteiros**:
   - Todos os cálculos de subtotais, descontos por linha, descontos globais, acréscimos e soma de pagamentos são convertidos para centavos inteiros (`Math.round(val * 100)`), eliminando erros de ponto flutuante (ex.: `R$ 1,10 × 3 = R$ 3,30`).
5. **Separação e Classificação Automática entre Acréscimo de Cartão e Dinheiro/PIX/Loja (v1.3.0 & v1.3.1)**:
   - `acrescimo_loja`: Compõe a receita líquida da loja (`liquido_loja`) e é rateado proporcionalmente entre os itens nos relatórios.
   - `acrescimo_cartao`: Representa juros/taxa de maquininha repassada ao cliente; **exige obrigatoriamente** a presença de pagamento em `CARTAO_CREDITO` ou `CARTAO_DEBITO` (simples ou misto) e não infla a receita da loja.
   - **Fluxo do Operador com Quantidade de Parcelas e Valor da Parcela (v1.3.1)**:
     - Os campos que exigiam digitação manual de acréscimo foram substituídos por campos dinâmicos de **Quantidade de Parcelas** e **Valor de Cada Parcela (R$)**.
     - Ao selecionar qualquer método de pagamento a prazo (**Cartão de Crédito**, **PIX A Prazo**, **Crediário da Loja**), o sistema carrega automaticamente a quantidade de parcelas estabelecidas no produto (ex.: `4x`) e o valor de cada parcela (ex.: `R$ 60,00`), calculando em tempo real o acréscimo correspondente:
       $$\text{Acréscimo} = \max(0, (\text{parcelas} \times \text{valor\_parcela}) - \text{base\_liquido})$$
     - Se o operador alterar o valor da parcela ou a quantidade de parcelas no checkout, o acréscimo é recalculado automaticamente em tempo real sem cálculos manuais.
     - Botão direto de **Crediário** adicionado à grade principal de seleção de pagamento do checkout.
   - **Classificação Automática (`classifySurcharge` & `usar_preco_prazo`)**:
     - Pagamento em **Cartão (`CARTAO_CREDITO` / `CARTAO_DEBITO`)** → classifica automaticamente como `acrescimo_cartao`.
     - Pagamento em **Dinheiro / PIX / Crediário (`DINHEIRO`, `PIX`, `CREDITO_LOJA`)** → classifica automaticamente como `acrescimo_loja`.
     - Pagamento em **Múltiplos Meios (`MULTIPLO`)** → divide proporcionalmente o acréscimo em centavos entre `acrescimo_cartao` (fração paga em Cartão) e `acrescimo_loja` (fração paga em Dinheiro/PIX).
6. **Pagamentos Mistos (`MULTIPLO`) e Crediário**:
   - A soma dos pagamentos em `venda_pagamentos` deve coincidir exatamente com `total_liquido` em centavos.
   - Em pagamentos mistos, pagamentos à vista (`DINHEIRO`, `PIX`) mantêm `parcelas = 1` e `a_prazo = 0`, sem herdar parcelamento de cartão.
   - Qualquer pagamento `CREDITO_LOJA` (inclusive em **1x / 30 dias**) exige `cliente_id` válido e gera parcelas na tabela `parcelas_credito` distribuindo centavos residuais na primeira/última parcela sem perder centavos.

---

## 2. Estorno de Vendas (`SaleService.refundSale`)

- Exige autenticação administrativa (`ADMIN`) com confirmação de senha no processo principal.
- Impede segundo estorno sobre venda já `ESTORNADA`.
- Restaura o estoque de cada item gerando registro `ESTORNO` em `movimentacoes_estoque`.
- Cancela automaticamente todas as parcelas pendentes/atrasadas vinculadas à venda em `parcelas_credito` (`status = 'CANCELADA'`), zerando imediatamente a dívida aberta do cliente.
