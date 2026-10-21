# Edição de pedidos do crediário — proposta para revisão

Este documento registra a proposta original. A funcionalidade foi integrada após a aprovação do modal; consulte `IMPLEMENTACAO_CREDIARIO.md` na raiz para o estado atual.

## O que existe hoje

- O histórico do cliente abre os detalhes da venda, sem opção de editar itens ou pagamentos.
- SaleService cria e estorna vendas, mas não tem operação de alteração de pedido.
- O serviço aceita pagamentos mistos com CREDITO_LOJA. O formulário de múltiplos pagamentos oferece dinheiro, débito, PIX e crédito, sem uma linha de crediário.
- A baixa de uma parcela registra status, data e operador. Não registra qual foi o meio de recebimento; essa informação não pode ser inventada ao migrar compras antigas.

## Fluxo apresentado

Histórico do cliente → Editar pedido → Itens → Pagamentos → Revisão.

O operador pode adicionar/remover produtos, mudar quantidades e redistribuir o saldo entre dinheiro, PIX, débito, crédito e crediário. O novo total acompanha os itens e os acréscimos. A revisão apresenta a diferença de estoque, total e saldo a prazo.

Dois modelos de interação: Editor completo, com edição direta das linhas; Pagamento guiado, com uma parte adicionada por vez e edição sob demanda.

## Regras propostas

- Preservar preços e custos históricos dos itens existentes. Buscar preços atuais somente para itens novos.
- Aplicar apenas a diferença de quantidade ao estoque. Não estornar e recriar a venda como estratégia de edição.
- Manter recebimentos e parcelas quitadas. Redistribuir somente a parte ainda aberta.
- Exigir que recebido anteriormente + recebimentos à vista novos + saldo a prazo seja igual ao novo total, em centavos.
- Solicitar confirmação explícita dos novos recebimentos à vista. Limpar essa confirmação quando o rascunho mudar.
- Não permitir reduzir o total abaixo do que já foi recebido por esse fluxo; devolução de valores precisa de uma operação própria.
- Parcelar sem perder centavos e ajustar vencimentos ao último dia do mês quando necessário.
- Manter separadas a taxa de cartão e a receita de acréscimo da loja.
- Registrar motivo, operador, data, conteúdo anterior e conteúdo novo da alteração.

## Integração necessária após a revisão

Uma operação autenticada de edição deve validar tudo novamente no serviço e atualizar itens, estoque, condições de pagamento, parcelas abertas e auditoria em uma única transação SQLite. Ela precisa detectar alterações concorrentes na venda e novas baixas de parcelas ocorridas depois da abertura do editor.

As parcelas substituídas devem permanecer consultáveis como histórico, com vínculo à alteração que as substituiu. Recebimentos quitados precisam ficar distinguíveis das novas condições de pagamento, sem duplicar valores recebidos ou gerar novas parcelas para valores já quitados.

Verificação da implementação: aumento/redução de quantidades, estoque insuficiente com rollback, alteração de métodos, quitação total do saldo, preservação de parcelas pagas, parcelamento com centavos, limite pelo valor recebido, concorrência, permissões e consistência dos relatórios.

## Referências de interação

- [Square: pagamentos divididos](https://squareup.com/help/us/en/article/5097-process-split-tender-payments-with-square): adicionar cada parte e acompanhar o saldo até completar a distribuição.
- [Shopify POS: múltiplos e parciais](https://help.shopify.com/en/manual/sell-in-person/shopify-pos/payment-management/multiple-partial-payments): separar parcelas de pagamento e o saldo ainda devido. As restrições específicas da Shopify não são regras deste projeto.
- [NN/g: mensagens de erro](https://www.nngroup.com/articles/error-message-guidelines/): mensagens próximas dos campos, com informação concreta para corrigir o problema.
