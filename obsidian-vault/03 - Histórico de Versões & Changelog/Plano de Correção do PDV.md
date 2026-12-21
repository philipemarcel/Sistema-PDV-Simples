---
title: "Plano de Correção do PDV"
aliases:
  - Plano de Correção
  - Plano de Evolução do PDV
tags:
  - pdv
  - auditoria
  - pendencias
versao: "1.6.1"
atualizado_em: "2026-12-21"
status: "Em andamento"
---

# Plano de Correção do PDV

[[00 - Home & Mapa do Projeto|Índice Mestre]] · [[Registro de Modificações, Pendências e Falhas|Registro de pendências]] · [[01 - Escopo & Visão do Produto|Escopo atual]]

O plano considera uma loja física de pequeno porte, com crediário próprio e operação local em Windows. A primeira prioridade é corrigir o que já afeta vendas, estoque e registros financeiros. O caixa por turno vem depois da separação entre vendas, recebimentos e restituições. A manutenção segue em paralelo, com a atualização do Electron em uma entrega própria.

| Frente | Itens | Sequência |
| --- | --- | --- |
| **1. Pendências das funcionalidades atuais** | C01 a C06 e C08. | Começar pela confirmação de cliente e pelo radar. A política de validade libera C02. Priorizar em paralelo a definição de estornos e da proteção contra reenvios. |
| **2. Novas implementações e integrações** | C07, E01 a E08 e integrações condicionais. | E08 usa os registros de C04 e C08. O fechamento de caixa (E01) depende dessa visão financeira. A troca parcial (E02) usa os critérios de restituição definidos em C04. |
| **3. Manutenção** | M01 a M03, migração, testes e liberação. | Ensaiar a recuperação antes de liberar mudanças de esquema. Homologar o runtime em paralelo e atualizar a documentação a cada entrega. |

Na auditoria de 08/12/2026, 136 testes passaram no Electron isolado. O teste de governança ficou fora daquela rodada porque grava a nota automática. Na publicação do plano, a suíte completa passou com 137 testes. Os cenários de estorno, venda de vencido, valor transacionado, custo histórico e limite de catálogo foram verificados com dados fictícios. A seleção automática de cliente e a composição do pagamento misto foram revisadas no código.

## 1. Pendências das funcionalidades atuais

### C01 — Confirmação do cliente da venda

Em `public/js/checkout.js`, a confirmação pode escolher `matchedClients[0]` quando existe texto no campo, mas o operador ainda não selecionou um cadastro. O risco independe da obrigatoriedade de cliente. Uma venda à vista também pode ser vinculada indevidamente. `pdv:processar-venda`, em `main.js`, já exige cliente para as modalidades parceladas ou a prazo cobertas pela regra vigente do checkout.

1. Manter busca e seleção como estados distintos. Gravar `cliente_id` somente após seleção explícita por clique ou teclado sobre o resultado identificado. Limpar a seleção quando o operador substituir ou apagar o texto.
2. Mostrar nome e um identificador parcial, como fim do telefone ou CPF mascarado. Se os dados forem insuficientes para escolher com segurança, oferecer acesso ao cadastro conforme a permissão vigente.
3. Em venda que exige cliente, interromper a finalização e focar no campo até a seleção. Em venda que aceita consumidor sem cadastro, deixar explícita a opção de concluir sem cliente. O processo principal continua validando existência e status ativo do cadastro selecionado.

**Aceite.** Dois clientes com o mesmo nome geram resultados distintos. Em uma compra no crediário, confirmar uma busca parcial sem seleção deixa o banco intacto. Selecionar o segundo cliente cria a venda e as parcelas em seu cadastro. Alterar a pesquisa após selecionar invalida a seleção. A venda anônima à vista continua disponível. Cobrir `tests/today_modifications_ui.test.js`, `tests/application.test.js` e a regra IPC de cliente ativo.

### C02 — Regra de validade no checkout

O PDV já anuncia produto vencido. `SaleService.createSale` valida disponibilidade sem consultar a validade atual do SKU. O bloqueio precisa refletir o cadastro no instante da venda, inclusive quando o item entrou no carrinho antes da mudança de data ou da edição do produto. [[Estoque, Produtos & Validades]]

1. Confirmar com a loja quais categorias exigem bloqueio e como tratar itens sem validade cadastrada. Para as categorias de bloqueio obrigatório, registrar a remoção do saldo por vencimento no fluxo de estoque.
2. Reusar o cálculo de validade do módulo de produtos e consultar a data junto com os demais dados do SKU no serviço de venda. Usar a data local da loja e preservar o significado atual de `VENCIDO`, que começa após a data impressa, salvo política expressa da loja que determine outro corte.
3. Retornar erro que identifique o SKU e a data. Mostrar o erro no checkout preservando o carrinho para que o operador retire ou substitua o item.

**Aceite.** Em uma categoria bloqueada, produto vencido é recusado mesmo com saldo disponível. O estoque, a venda e o financeiro permanecem intactos se qualquer item do carrinho falhar. Testar data de hoje, data de ontem, produto sem validade conforme a política, virada do dia local e alteração de validade com o carrinho aberto. Usar a cobertura de `tests/inventory.test.js` e `tests/sales.test.js` como base.

### C03 — Radar de estoque completo

`dashboard.js` calcula o alerta de estoque crítico a partir de uma página de até 100 produtos. A visão geral usa uma faixa diferente de estoque baixo. O plano preserva dois conceitos úteis, **crítico** e **baixo**, e torna seus limiares explícitos em cada tela. [[Estoque, Produtos & Validades]]

1. Calcular no backend as contagens para todos os SKUs ativos e reutilizar o serviço de visão geral onde o contrato permitir. Expor ao `CAIXA` apenas o resumo operacional, com a filtragem vigente de custos e margens.
2. Manter o limite inicial de crítico em até 2 unidades e o de estoque baixo em até 5 unidades positivas como ponto de partida. Identificar os esgotados à parte e rotular a contagem como SKUs. Fazer o clique do radar abrir um filtro coerente com a contagem exibida.

**Aceite.** O SKU crítico mais antigo de um catálogo de 101 itens aparece no total e na lista filtrada. Conferir os limites 0, 1, 2, 3, 5 e 6, além de produtos inativos e das respostas para `ADMIN` e `CAIXA`. Adicionar a regressão ao fluxo de `tests/stockOverview.test.js` e ao teste do dashboard no Electron.

### C04 — Estorno e restituição (`CONCLUÍDO na v1.6.1`)

> [!success] Implementado na `v1.6.1` (`21/12/2026`)
> Entregue com `SaleService.previewRefund`, `SaleService.refundSale` (com separação exata entre `valor_estornado`, `valor_divida_cancelada`, `valor_a_restituir`, `valor_restituido`, `status_restituicao` e `idempotency_key`), `SaleService.confirmRefundRestitution`, tabela `devolucao_restituicoes`, preservação do status `PAGA` em parcelas já quitadas, suporte a estorno direto no **Crediário do Cliente** sincronizado com o **Histórico de Vendas** e cobertura completa em `tests/crediario_estorno_restituicao.test.js` + `tests/support/crediario-ui-smoke.mjs`.

`refundSale` marcava a venda como estornada, marcava todas as parcelas vinculadas como canceladas, gravava o valor integral da venda em `devolucoes.valor_estornado` e devolvia os itens ao estoque. A alteração de status alcançava inclusive parcelas pagas. Os registros de recebimento continuavam no histórico, sem um registro correspondente de restituição efetivada. [[PDV, Vendas & Pagamentos]]

1. Registrar separadamente o **valor comercial estornado**, o **saldo de crediário cancelado**, o **valor a restituir** e o **valor restituído**. O último muda somente após confirmação do reembolso manual ou retorno confirmado de uma integração futura. Registrar valor, data, meio, motivo, responsável e referência quando disponível. O fluxo inicial pode exigir autorização `ADMIN` para estorno e restituição.
2. Apurar a dívida ainda aberta a partir das parcelas vigentes. Para o valor recebido no crediário, usar os eventos e suas alocações por parcela quando disponíveis. Um recebimento que pagou duas vendas entra no cálculo apenas pela parcela que pertence à venda estornada. A edição de pedido pode representar um abatimento antigo em outra parcela quitada. Contar o evento original uma vez e reconciliar sua origem antes de usar informações de parcelas legadas.
3. Para pagamentos à vista e cartão, guardar a composição por meio. Se a efetivação externa ainda estiver pendente, manter essa condição visível. No estorno integral inicial, preservar a devolução ao estoque já prevista nas regras vigentes. Na etapa E02, registrar a destinação de cada item devolvido.
4. Gravar a alteração comercial e de estoque em transação SQLite e proteger reenvios com identificação da operação. A confirmação de restituição precisa ter seu próprio registro e proteção contra duplicação. Para devoluções antigas, preservar o valor comercial e marcar a confirmação financeira como desconhecida quando faltarem evidências. A migração não converte o valor legado automaticamente em dinheiro devolvido.

**Aceite.** Em uma venda a prazo de R$ 100 com R$ 30 recebidos, o estorno cancela R$ 70 de dívida e deixa R$ 30 a restituir. Antes do reembolso, a saída de caixa é R$ 0. Quando a restituição de R$ 30 é confirmada, registrar a saída na data e no meio informados. Cobrir venda sem baixa, totalmente quitada, múltiplos meios, recebimento compartilhado, pedido editado após abatimento parcial, estorno em data posterior, tentativa repetida, falha intermediária e banco legado. Conferir `devolucoes`, `parcelas_credito`, `crediario_pagamentos`, `crediario_pagamento_alocacoes` e `movimentacoes_estoque`. Reusar a cobertura de `tests/sales.test.js`, `tests/credit_orders.test.js` e `tests/crediario_agrupamento_avulso.test.js`.

### C05 — Rótulos e datas do relatório de vendas

O relatório existente soma o valor transacionado pela data da venda. O CSV usa `Total_Pago_Cliente` para esse valor mesmo em vendas a prazo. Renomear o cabeçalho para `Total_Transacionado_R$` e conferir os consumidores do CSV antes da mudança. Corrigir os rótulos equivalentes na interface. Apresentar o estorno comercial com sua própria data e definir como períodos já fechados exibirão ajustes posteriores. A visão por data de recebimento e restituição está em E08. [[Relatórios Financeiros & Conciliação]]

**Aceite.** Uma venda a prazo de R$ 100 aparece como total transacionado de R$ 100 na data da venda. Tela e CSV usam a mesma definição. Conferir as datas da venda e do estorno quando caem em meses distintos. Exercitar `tests/report_calculations.test.js` e `tests/reports_ui.test.js`.

### C06 — Custo histórico das movimentações de estoque

O CMV da venda já usa `itens_venda.preco_custo_unitario`. O extrato de movimentações consulta `produtos.preco_custo` e `produtos.preco_venda` atuais para valorar entradas e saídas. Alterar o catálogo faz o extrato recalcular o passado. [[Relatórios Financeiros & Conciliação]] · [[ADR-004 - Preservação de Custos e Descontos Históricos em Vendas]]

1. Para novas movimentações, gravar custo unitário e a origem do valor no evento. Para saída ou retorno decorrente de venda, usar o custo histórico correspondente e vincular diretamente o movimento à operação. Para ajuste manual novo, congelar o custo vigente ou o custo informado pelo fluxo da entrada, conforme o tipo. Se a coluna de valor de venda continuar no extrato, fixar também sua definição e origem histórica.
2. Aproveitar dados históricos quando a relação com o item for inequívoca. Tratar movimentos manuais antigos e vínculos ambíguos como custo desconhecido ou estimado com regra declarada. Edições de pedido e estornos precisam manter a origem mesmo quando os itens atuais diferirem dos itens da venda original.
3. Aplicar a mesma fonte no total, no detalhe e no CSV. Identificar a quantidade de registros com custo estimado ou indisponível quando o total for apresentado.

**Aceite.** Se uma saída ocorreu a R$ 30 de custo unitário, editar o cadastro para R$ 50 preserva os R$ 30 no extrato, no detalhe e no CMV. Cobrir ajuste manual, venda com várias unidades, edição de pedido, devolução, item legado sem vínculo confiável e filtragem de dados sensíveis. Exercitar `tests/stockMovementsReport.test.js`.

### C08 — Proteção contra reenvio de recebimento avulso

O modal de recebimento avulso bloqueia novas submissões enquanto aguarda a resposta. Estender essa proteção ao serviço para que um reenvio após perda de resposta reconheça a operação original. Persistir a identificação e o resultado na mesma transação que grava o recebimento e suas alocações. Usar uma identificação nova para cada recebimento efetivamente distinto. [[Clientes, Crediário & Edição de Pedidos]]

**Aceite.** Reenviar a primeira operação depois de simular perda de resposta recupera o mesmo recibo, sem nova baixa. Duas operações válidas de mesmo valor com identificações independentes são registradas separadamente. Conferir a soma aplicada às parcelas e o saldo remanescente.

## 2. Novas implementações e integrações

### E08 — Relatório de entradas e saídas por data

1. Montar a visão por data de recebimento a partir das vendas à vista registradas, das baixas do crediário e das restituições confirmadas em C04. Separar dinheiro físico, PIX e cartão. Exibir cartão registrado e liquidação da adquirente como estados distintos quando houver dados externos. Mostrar o saldo devedor na data de corte e indicar as limitações de reconstrução do acervo legado.
2. Usar `crediario_pagamentos` como origem do valor de cada recebimento que tem registro. Usar suas alocações para atribuir o valor às vendas e contar uma única vez os valores representados em parcelas recriadas pela edição. Identificar legados sem meio, data ou vínculo confiável.
3. Manter os cálculos em centavos e a mesma definição e janela local no painel, detalhamento e CSV. Aplicar aos novos canais a filtragem vigente de custos, margens e agregados administrativos. Concluir a proteção contra reenvio de C08 antes de vincular recebimentos ao turno em E01. [Sebrae sobre fluxo de caixa](https://meuatendimento.sebrae.com.br/sites/PortalSebrae/artigos/fluxo-de-caixa-o-que-e-e-como-implantar%2Cb29e438af1c92410VgnVCM100000b272010aRCRD)

**Aceite.** Venda a prazo de R$ 100 no dia 1, com baixa de R$ 30 no dia 2 e restituição confirmada de R$ 30 no dia 3, gera R$ 100 de venda no dia 1, R$ 30 de entrada no dia 2 e R$ 30 de saída no dia 3. Incluir recebimento avulso alocado a duas vendas, baixa por cartão, período sem vendas com recebimentos, estorno atravessando virada do mês, limites de data local e paridade entre tela e CSV. Exercitar `tests/report_calculations.test.js`, `tests/reports_ui.test.js` e `tests/financial_regressions.test.js`.

### C07 — Entrada combinada com crediário

`SaleService.createSale` aceita `CREDITO_LOJA` no detalhamento de `MULTIPLO`. A interface de checkout oferece dinheiro, PIX, débito e crédito de cartão, sem campo para crediário da loja na mesma venda. [[PDV, Vendas & Pagamentos]]

1. Apresentar entrada e valor financiado no resumo do checkout. Exigir cliente explicitamente selecionado conforme C01 e calcular as parcelas apenas sobre a parte financiada. Exibir separadamente acréscimos de loja e de cartão e preservar a soma exata em centavos.
2. Distinguir o PIX registrado como recebido na venda da dívida cuja parcela poderá ser paga via PIX depois. Persistir a modalidade por pagamento, incluindo vendas com mais de um meio à vista. Replicar a composição em recibo, histórico, relatórios e estorno.

**Aceite.** Venda de R$ 150 com R$ 50 no PIX e R$ 100 no crediário em três parcelas gera entrada registrada de R$ 50 e parcelas que somam R$ 100. Conferir os resíduos de centavos, crediário em `1x`, pagamento misto atual, dupla confirmação, saldo incorreto e venda sem cliente.

### E01 — Caixa por turno

Começar com um terminal local e uma sessão aberta por terminal. Registrar abertura com fundo inicial, suprimentos, sangrias, vendas, recebimentos do crediário, reembolsos e fechamento. Gravar tipo, valor, meio, horário, usuário e motivo quando exigido. Vincular o turno no momento da operação e recuperar a sessão aberta ao reiniciar o aplicativo. Registros anteriores à ativação aparecem como histórico sem turno atribuído. [Fechamento no Bling](https://ajuda.bling.com.br/hc/pt-br/articles/360035626574-Fechar-o-caixa-de-vendas-feitas-no-Frente-de-Caixa) · [Operações de PDV no MarketUP](https://suporte.marketup.com/hc/pt-br/articles/202856029-RELAT%C3%93RIO-OPERA%C3%87%C3%95ES-PDV)

No fechamento, comparar o dinheiro contado com o saldo físico esperado, já líquido de troco. Mostrar PIX e cartão em linhas próprias para conferência. Gravar o valor declarado, a diferença e a justificativa. Depois de fechado, qualquer ajuste precisa de registro próprio, autorização e trilha auditável. Definir com a loja a abertura obrigatória, a responsabilidade na troca de operador e o limite de divergência que exige `ADMIN`.

**Aceite.** Fundo de R$ 100, venda de R$ 50 em dinheiro, baixa de R$ 30 em dinheiro, suprimento de R$ 20, sangria de R$ 40 e restituição de R$ 10 resultam em R$ 150 esperados. Contagem de R$ 148 indica diferença de −R$ 2. Uma venda adicional em PIX aparece no resumo sem alterar a gaveta. Testar reinício, fechamento repetido, tentativa simultânea de venda e fechamento e retomada de turno atravessando meia-noite.

### E02 — Devolução parcial e troca

Vincular a devolução à venda, ao item e à quantidade original. Controlar devoluções acumuladas e ratear descontos e acréscimos de forma determinística, inclusive quando a última unidade absorve centavos residuais. Registrar a destinação do item com opção de retorno ao estoque vendável ou baixa por avaria. Aplicar o contrato financeiro de C04 para cancelamento proporcional de dívida ou restituição. A troca deve referenciar a devolução e a nova venda. Vale-troca fica para um passo posterior, com saldo e histórico de uso. [Devoluções no Bling](https://ajuda.bling.com.br/hc/pt-br/articles/360038409633-Fazer-devolu%C3%A7%C3%A3o-de-vendas-pelo-Frente-de-Caixa) · [Trocas no Linx Microvix](https://share.linx.com.br/display/SHOPLINXMICRPUB/Trocar%2Be%2BVender)

**Aceite.** Trocar uma peça de uma venda com três itens preserva os demais. Repetir a devolução da mesma quantidade acima do saldo devolvível é recusado. Um item avariado não aumenta o saldo vendável. A sequência de devoluções totais de itens soma exatamente o limite financeiro da venda.

### E03 e E04 — Comprovantes e retomada de vendas

- **E03.** Recuperar comprovante de venda ou baixa pelo histórico, com data, número, itens quando aplicável, meios e valores. Começar com segunda via em tela e impressão ou PDF do Windows. Testar impressão térmica depois de identificar os equipamentos. Um erro na emissão da segunda via não altera a venda nem registra outro recebimento. O comprovante interno deve identificar-se como não fiscal.
- **E04.** Persistir rascunhos de carrinho com operador e horário. Ao retomar, confrontar preço, promoções e disponibilidade, apresentar divergências e pedir confirmação antes de finalizar. Atender leitor HID pelo código exato e adicionar atalhos de foco, quantidade e checkout. Testar reinício do aplicativo, dois rascunhos separados, SKU sem saldo e mudança de preço ou promoção enquanto a venda estava suspensa. [Atalhos e vendas em aberto no Bling](https://ajuda.bling.com.br/hc/pt-br/articles/360035625414-Fazer-vendas-no-Frente-de-Caixa)

### Gestão e integrações externas

| Entrega | Escopo e critério de aceite |
| --- | --- |
| **E05. Crédito e correção de baixa** | Definir limite por cliente, tratamento de atraso e aprovação de exceção. Exibir dívida atual e crédito disponível. Permitir correção de baixa por lançamento vinculado ao original. Testar baixa corrigida que recompõe o saldo da parcela na carteira e gera o ajuste correspondente no turno. [Limites no SysPDV](https://datacuper.tomticket.com/kb/syspdv-produtos/syspdv-configuracao-e-controle-de-limites-para-vendas-no-crediario-202501170926) |
| **E06. Inventário físico** | Abrir contagem, revisar diferenças e confirmar ajustes em lote. Definir como tratar vendas ocorridas durante a contagem. Registrar quem contou e quem confirmou. Uma confirmação repetida não reaplica o ajuste. [Inventário no MarketUP](https://suporte.marketup.com/hc/pt-br/articles/360032866791-ESTOQUE-Tudo-sobre-a-realiza%C3%A7%C3%A3o-de-Invent%C3%A1rio-de-estoque) |
| **E07. Compras, catálogo e reposição** | Dividir em entregas. Começar com fornecedores, compras e entrada conferida por chave de NF-e, com associação de SKU e proteção contra importação duplicada. Para vestuário, priorizar grade de cor e tamanho e etiquetas. Para cosméticos com diferentes validades no mesmo SKU, priorizar lote por entrada. Acrescentar estoque mínimo, giro e Curva ABC após a correção do radar. Contas a pagar entram quando compras e relatório por data tiverem integração definida. [XML de entrada no Bling](https://ajuda.bling.com.br/hc/pt-br/articles/21830391097367-Como-vincular-os-itens-da-Nota-Fiscal-de-Entrada-com-Pedidos-de-Compra-na-Importa%C3%A7%C3%A3o-do-XML) · [Variações no Bling](https://ajuda.bling.com.br/hc/pt-br/articles/360035987033-Cadastrar-produtos-com-varia%C3%A7%C3%A3o) |
| **Integrações condicionais** | NFC-e depende de UF, processo fiscal e homologação. PIX integrado e TEF dependem de provedor, equipamento e conciliação da liquidação. Começar o desenho com estados de pagamento claros, reenvio seguro e recuperação após indisponibilidade. Múltiplos terminais passam a exigir controle de concorrência e saldo compartilhado. [Portal da NF-e](https://www.nfe.fazenda.gov.br/pOrtaL/listaConteudo.aspx?AspxAutoDetectCookieSupport=1&tipoConteudo=ndIjl+iEFdE%3D) · [Pix Cobrança no Banco Central](https://www.bcb.gov.br/estabilidadefinanceira/pix-cobranca) |
| **Evolução comercial** | Promoções por quantidade e combos podem avançar depois do C07, com regras de acumulação e revisão de desconto manual. Fidelidade e integrações com e-commerce entram quando houver demanda da loja e histórico de cliente e troca consistente. |

### Decisões para as próximas entregas

| Decisão | Impacto |
| --- | --- |
| Papéis que aprovam estornos, descontos, correções e diferenças de caixa | Define C04, E01, E02 e E05. A referência inicial é a confirmação por `ADMIN` nas operações sensíveis. |
| Processo de restituição por meio, política de crédito e momento de registrar a operação manual | Define a confirmação de reembolso em C04, a visão por data em E08 e o tratamento de atrasos em E05. |
| Abrir caixa antes da primeira operação, troca de operador e configuração dos terminais | Define o fluxo inicial de E01 e a necessidade de sincronização futura. |
| Segmento prioritário, equipamentos, UF fiscal e provedor de pagamento | Orienta a ordem de grade, lotes, impressão e integrações. |

## 3. Manutenção

### Runtime, recuperação e cofre

- **M01. Electron.** Avaliar uma série em suporte no momento da implementação e a compatibilidade com os Windows em uso. A série 34 encerrou suporte em 23/06/2025. Homologar `better-sqlite3`, `sharp`, instalador completo, ponte IPC, leitura de bancos existentes e preservação de personalização. Fazer a troca do runtime em uma entrega própria para rastrear regressões de empacotamento. [Calendário oficial do Electron](https://releases.electronjs.org/schedule)
- **M02. Restauração.** Validar uma cópia `.pdvbackup` guardada fora do computador principal em outra instalação Windows. Medir o tempo de recuperação e conferir banco, imagens, usuários, configuração e tema. Registrar a data e o resultado do ensaio. [[Gerenciador do Sistema, Backups & Diagnóstico]]
- **M03. Cofre Obsidian.** Decidir o tratamento das preferências locais do editor (`PEND-001`) e atualizar o Canvas com a arquitetura da versão 1.6.0 (`PEND-002`). [[Registro de Modificações, Pendências e Falhas]]

### Migração e liberação

- **Mudanças de esquema.** Preferir migrações aditivas e idempotentes, com cópia prévia do banco e dados vinculados. Validar em banco novo, cópia de v1.6.0 e banco legado com parcelas ou movimentos incompletos. Executar `PRAGMA integrity_check` e `PRAGMA foreign_key_check` e conferir totais de vendas, recebimentos, saldo, estoque e hashes das imagens em uma cópia isolada. [[Esquema SQLite & Migrações]] · [[ADR-002 - Separação Física Código vs Dados e Preservação de Tema nos Patches]]
- **Critérios para liberação.** Executar `npm test` no Electron isolado, acrescentar as regressões que cobrem cada achado e percorrer os fluxos afetados com `ADMIN` e `CAIXA`. Verificar reenvios, falhas parciais e estados legados. Validar instalador ou patch conforme o tipo de mudança. Sincronizar as quatro declarações de versão quando houver nova funcionalidade ou correção estrutural e atualizar o cofre no mesmo lote. [[Sistema de Atualizações & Patches]]
- **Falha após a atualização.** Interromper o piloto diante de divergência de dinheiro, saldo devedor ou estoque. Preservar uma cópia do banco pós-atualização e identificar as operações lançadas desde a cópia prévia. A reversão do aplicativo e a restauração do banco exigem verificar a compatibilidade e reconciliar essas operações para preservar vendas e pagamentos posteriores.
