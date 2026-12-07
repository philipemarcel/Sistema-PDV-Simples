---
title: "Clientes, Crediário & Edição de Pedidos"
aliases:
  - Crediário
  - Clientes
  - Edição de Pedidos
tags:
  - modulo
  - crediario
  - clientes
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# Clientes, Crediário & Edição de Pedidos

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[PDV, Vendas & Pagamentos]] • [[ADR-004 - Preservação de Custos e Descontos Históricos em Vendas]]

---

## 1. Gestão de Clientes e Carnês (`ClientService`)

Arquivo principal: `src/services/clientService.js`.

- **Validação Compartilhada de CPF**: Tanto o cadastro quanto a edição validam o formato e unicidade do CPF.
- **Paginação e Indicadores Globais**: A listagem de clientes suporta navegação além de 50 registros, enquanto os KPIs de **Total de Clientes**, **Clientes Inadimplentes** e **Saldo Devedor Total** são calculados em consulta agregada sobre todo o banco (ignorando vendas estornadas e parcelas canceladas).
- **Baixa de Parcelas, Agrupamento por Vencimento e Lembretes WhatsApp**:
  - **Agrupamento por Vencimento (`groupParcelasByDueDate` / `getUpcomingDueParcelas`)**: Parcelas distintas do mesmo cliente com a mesma `data_vencimento` são consolidadas em uma única entrada tanto na aba **Parcelas em Aberto** do cliente quanto na central de **Lembretes de Cobrança**, com botão expansível **Ver parcelas (N)** exibindo cada parcela individual (Venda, fração, valor original, abatido, saldo restante e baixa individual).
  - **Baixa Individual e em Lote**: Suporta baixa individual (`payParcela`) ou baixa atômica de todas as parcelas agrupadas do mesmo vencimento (`payParcelasBatch`).
  - **Recebimento de Valor Avulso (`receiveAvulsoPayment`)**: Permite receber qualquer valor parcial ou superior à parcela atual, gravando o abatimento em `parcelas_credito.valor_pago` e registrando rastreabilidade em `crediario_pagamentos` e `crediario_pagamento_alocacoes`. Valores maiores quitam a parcela atual e descontam automaticamente o excedente nas parcelas seguintes em ordem cronológica (com prévia em tempo real no modal `#receberAvulsoModal`).
  - Central de **Lembretes de Cobrança** identifica vencimentos nos próximos 7 dias ou em atraso e gera link direto para WhatsApp com mensagem consolidada.

---

## 2. Modal de Edição de Pedidos do Crediário (`CreditOrderService`)

Arquivo principal: `src/services/creditOrderService.js` e modal `#creditEditOrderModal` em `public/index.html`.

### Arquitetura Visual do Modal (Refinamento v1.1.1):
- **Dimensões Fixas e Estáveis**: O modal possui tamanho fixo (`width: min(920px, 95vw); height: min(680px, 90vh)`) em todas as três abas (**1. Itens**, **2. Pagamentos**, **3. Revisão**), evitando saltos visuais ao trocar de etapa.
- **Zero Botões Redundantes**: A navegação ocorre limpa pelo cabeçalho de etapas e pelo rodapé único contextual.

### Regras Transacionais de Negócio (`updateCreditOrder`):
1. **Preservação de Preços, Custos e Descontos Históricos**:
   - Itens que já pertenciam ao pedido mantêm seu `preco_unitario` e `preco_custo_unitario` originais da época da venda.
   - O desconto do item é recalculado proporcionalmente à nova quantidade usando a razão inteira `desconto_base_centavos / quantidade_base_desconto`.
   - Itens novos adicionados ao pedido usam o preço e custo atuais do catálogo.
2. **Ajuste Diferencial de Estoque**:
   - O estoque é movimentado apenas pela **diferença** (`nova_quantidade - quantidade_anterior`). Se um item for removido ou reduzido, apenas a diferença retorna ao estoque; um estorno futuro da venda não duplica a devolução.
3. **Preservação de Recebimentos e Parcelas Quitadas**:
   - Pagamentos à vista já realizados e parcelas com `status = 'PAGA'` são **imutáveis e preservados**.
   - Não é permitido reduzir o total do pedido para um valor inferior ao que já foi recebido.
   - Apenas o **saldo em aberto** é reescalonado: as parcelas pendentes antigas são marcadas como `CANCELADA` (com `substituida_edicao_id`) e substituídas pelas novas parcelas com distribuição exata de centavos.
4. **Controle de Concorrência Otimista e Idempotência**:
   - Verifica `versao_anterior` e recusa rascunhos caso o pedido tenha sofrido nova baixa ou alteração concorrente enquanto o modal estava aberto.
   - Registra auditoria completa antes/depois (`antes_json` e `depois_json`) na tabela `venda_edicoes`.
