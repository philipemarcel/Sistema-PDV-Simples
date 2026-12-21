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
versao: "1.6.1"
atualizado_em: "2026-12-21"
---

# PDV, Vendas & Pagamentos

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[ADR-001 - Aritmética Monetária em Centavos Inteiros]] • [[Relatórios Financeiros & Conciliação]]

---

## 1. Fluxo Transacional de Checkout (`SaleService.createSale`)

Arquivo principal: `src/services/saleService.js`, `src/utils/money.js`, `src/utils/search.js` (e módulos frontend `public/js/pos.js`, `public/js/checkout.js`).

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
6. **Pagamentos Mistos (`MULTIPLO`), Exigência de Cliente e Crediário**:
   - A soma dos pagamentos em `venda_pagamentos` deve coincidir exatamente com `total_liquido` em centavos.
   - Em pagamentos mistos, pagamentos à vista (`DINHEIRO`, `PIX`) mantêm `parcelas = 1` e `a_prazo = 0`, sem herdar parcelamento de cartão.
   - Qualquer pagamento `CREDITO_LOJA` (inclusive em **1x / 30 dias**) exige `cliente_id` válido e gera parcelas na tabela `parcelas_credito` distribuindo centavos residuais na primeira/última parcela sem perder centavos.
   - O canal `pdv:processar-venda` passa `exigir_cliente_parcelado = true` ao serviço. No checkout do PDV, vendas parceladas ou a prazo abrangidas pela regra exigem cliente vinculado.
7. **Busca sem Acentos e Sincronização de Promoções (v1.5.14 – v1.5.16)**:
   - A busca do PDV utiliza `NORM_TEXT` (`src/utils/search.js`) para corresponder termos com ou sem acentuação/caixa e ordenação dos mais recentes primeiro.
   - Ao abrir a aba Frente de Caixa (`public/js/navigation.js` / `public/js/pos.js`), `fetchActivePromotions()` é sincronizado automaticamente exibindo badges e preços promocionais vigentes no catálogo.

---

## 2. Estorno de Vendas e Restituição Financeira (`SaleService.previewRefund`, `refundSale` e `confirmRefundRestitution` — `v1.6.1`)

- Exige autenticação administrativa (`ADMIN`) com confirmação de senha (Sudo Mode) no processo principal, tanto para estornar quanto para confirmar a restituição financeira.
- Suporta `idempotency_key` no estorno (`devolucoes.idempotency_key`) e na restituição (`devolucao_restituicoes.idempotency_key`), impedindo duplicação por reenvio ou duplo clique e rejeitando segundo estorno sobre venda já `ESTORNADA`.
- **Decomposição Financeira Exata em Centavos (`C04` concluído)**:
  - `valor_estornado` (comercial) = `valor_divida_cancelada` (saldo aberto em parcelas `PENDENTE`/`ATRASADA`) + `valor_a_restituir` (valores efetivamente recebidos à vista/cartão e em baixas do crediário).
  - Em recebimentos avulsos compartilhados entre vendas, atribui apenas a fração alocada à venda estornada via `crediario_pagamento_alocacoes`; em pedidos editados no `CreditOrderService`, evita dupla contagem de abatimentos parciais.
  - Cancela apenas parcelas em aberto (`PENDENTE`/`ATRASADA`), preservando o status `PAGA` das parcelas já quitadas para rastreabilidade histórica.
  - Quando `valor_a_restituir = 0` (ex.: venda no crediário sem nenhuma parcela paga), marca `status_restituicao = 'NAO_APLICAVEL'` (sem saída de caixa).
  - Quando `valor_a_restituir > 0`, permite deixar a restituição como `PENDENTE` ou confirmá-la no ato (`CONCLUIDA`/`PARCIAL`), com confirmação posterior integral ou parcial em `devolucao_restituicoes` (`DINHEIRO`, `PIX`, `CARTAO_ESTORNO`, `TRANSFERENCIA`).
  - Registros legados de `devolucoes` preservam `valor_estornado` com `status_restituicao = 'DESCONHECIDA'` e `valor_restituido = 0`.
- Restaura o estoque de cada item gerando registro `ESTORNO` em `movimentacoes_estoque` e sincroniza todas as telas (`syncAllViewsAfterRefund`) entre **Crediário do Cliente**, **Histórico de Vendas (Relatórios)**, **Comprovante da Venda**, **Estoque** e **Dashboard**.

## 3. Pendências e novas funcionalidades

As pendências atuais são confirmação do cliente (C01) e validade no checkout (C02); a separação entre dívida e restituição (C04) foi concluída na `v1.6.1`. Entre as novas funcionalidades estão entrada mais crediário (C07), controle de turno, troca e devolução parcial, comprovantes e retomada de venda (E01 a E04). [[Plano de Correção do PDV]]
