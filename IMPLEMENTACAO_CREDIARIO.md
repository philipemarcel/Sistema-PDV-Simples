# Edição de pedidos e ajustes de interface

Implementado em 13/10/2026.

## Acesso e funcionamento

Administradores podem abrir **Clientes e crediário → Histórico de compras → Editar pedido**. O modal tem as etapas Itens, Pagamentos e Revisão. A etapa de pagamento usa o resumo, os cartões de métodos e os campos com rótulos da finalização de venda. Oferece dinheiro, PIX, débito, crédito, crediário e pagamentos mistos. Contratos repetidos do mesmo método continuam separados.

Itens existentes mantêm seus preços e custos históricos; descontos existentes são proporcionais à quantidade. Itens novos usam o preço atual. O estoque é ajustado pela diferença de quantidade. Recebimentos anteriores e parcelas quitadas são preservados; parcelas abertas substituídas ficam canceladas e vinculadas à edição que as substituiu.

A soma do recebido anteriormente, dos novos recebimentos à vista e do saldo a prazo precisa corresponder ao novo total em centavos. Valores à vista novos exigem confirmação explícita. Reduções abaixo do recebido são recusadas. Parcelas distribuem centavos sem perda e ajustam vencimentos ao fim do mês.

O serviço valida permissões, estoque, pagamentos e concorrência novamente no backend. A atualização é transacional, possui proteção contra reenvio da mesma edição e registra motivo, operador, data e conteúdo anterior/novo. As migrações são aplicadas ao abrir a versão atualizada. Pedidos antigos com detalhamento inconsistente são recusados para evitar reconstruir recebimentos sem evidência.

## Interface

- Tema claro, tokens atuais de cor, tipografia e cantos; personalização da cor mantida.
- Confirmações e avisos do aplicativo usam modais com foco, navegação por teclado, Escape e restauração de foco. A decisão após falha do backup de fechamento também usa modal; cancelar mantém o aplicativo aberto.
- Emojis da interface executada foram substituídos por SVGs ou removidos dos textos de notificações e opções nativas de seleção. Cópias antigas `.backup` não são executadas e não foram alteradas.
- Cabeçalho **Unidades**, quantidades numéricas em uma linha e apenas um SVG de exclamação nos indicadores de estoque baixo. Os cartões de categorias têm números centralizados sem sufixo quebrado.
- Campo de busca de cliente no checkout ocupa a largura do contêiner. A tabela da visão de estoque mantém sua altura dentro da área rolável do modal.

## Validação

`npm test`: **74 testes aprovados, zero falhas**. Log: `audit_tmp/credit-implementation-tests.log`.

A cobertura adicional verifica estoque incremental e devolução, preços/custos históricos, parcelas pagas, concorrência após baixa, rollback, permissões, reenvio, centavos, vencimentos, migração, relatórios, edição real pela interface/IPC, pagamento misto, confirmação de recebimento, descarte por modal e falha do backup de fechamento.

Inspeção visual executada no Electron com banco, uploads e perfil temporários. Capturas em `audit_tmp/credit-feature-visual/` verificam os pagamentos, a cor personalizada, o campo de cliente e os indicadores de unidades. Nenhum pedido real foi usado nos testes.
