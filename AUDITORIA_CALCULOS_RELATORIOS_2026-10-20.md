# Auditoria dos cálculos de relatórios e modais — 20/10/2026

> Registro da auditoria anterior à correção. As divergências foram tratadas na versão 1.2.1: [alterações, validação e patch](CORRECOES_RELATORIOS_E_PATCH_2026-10-20.md).

**Resultado: os totais principais fecharam nos cenários examinados, mas há divergências nos detalhamentos, médias, datas e exportação da interface.**

A verificação executou serviços e abriu os modais no Electron, usando somente banco, uploads e perfil temporários. Não alterou o código de produção nem os registros reais. Foram feitas 46 comparações: 31 coincidiram com o resultado esperado e 15 divergiram. As divergências incluem manifestações da mesma causa em mais de uma tela; não representam 15 falhas independentes.

A suíte existente também foi executada: **82 testes aprovados**, sem falhas, cancelamentos ou testes ignorados. Ela não cobria todos os casos de conciliação e de uso dos botões examinados nesta auditoria.

## O que fechou

No cenário principal foram registradas duas vendas, com estes resultados calculados separadamente:

| Indicador | Esperado | Resultado do sistema |
| --- | ---: | ---: |
| Bruto dos itens | R$ 30,00 | R$ 30,00 |
| Desconto | R$ 1,00 | R$ 1,00 |
| Acréscimo da loja | R$ 3,00 | R$ 3,00 |
| Taxa de cartão repassada | R$ 2,00 | R$ 2,00 |
| Total transacionado | R$ 34,00 | R$ 34,00 |
| Receita da loja: bruto − desconto + acréscimo da loja | R$ 32,00 | R$ 32,00 |
| CMV histórico | R$ 12,00 | R$ 12,00 |
| Lucro geral: receita da loja − CMV | R$ 20,00 | R$ 20,00 |
| Margem geral | 62,5% | 62,5% |
| Markup geral | 166,7% | 166,7% |
| Ticket médio líquido | R$ 16,00 | R$ 16,00 |

Esses valores foram conferidos também no resumo da tela e no cabeçalho do modal de custo e venda. O comprovante da venda mista apresentou corretamente seus valores de R$ 24,00 transacionados e R$ 22,00 de receita da loja.

Também passaram: preservação do CMV após alteração do custo cadastrado; custo médio ponderado; soma das parcelas com centavos; atualização do faturamento depois da edição de pedido; exclusão da venda estornada sem subtração duplicada; valor do estorno separado; paginação da lista principal; integridade SQLite e chaves estrangeiras.

O relatório soma o **faturamento contratado**, incluindo crediário ainda não recebido. A baixa de uma parcela não duplica esse faturamento. Portanto, esses indicadores não devem ser interpretados como saldo de dinheiro recebido em caixa.

## Divergências confirmadas

### 1. Alta — Receita e lucro dos produtos e categorias não conciliam com o cabeçalho

**Locais:** [reportService.js:320](src/services/reportService.js#L320), [reportService.js:340](src/services/reportService.js#L340) e [index.html:15376](public/index.html#L15376).

O total geral inclui o acréscimo da loja. As tabelas por produto e categoria usam somente o subtotal dos itens, sem esse acréscimo e sem uma linha separada que explique a diferença.

**Reprodução:** no cenário acima, o modal mostra receita de **R$ 32,00** e lucro de **R$ 20,00** no cabeçalho. Sua tabela de produtos e sua tabela de categorias mostram **R$ 29,00** e **R$ 17,00**, respectivamente. A participação da única categoria é **90,6%**, sem explicação dos 9,4% restantes.

**Correção indicada:** escolher uma regra explícita para atribuir os acréscimos da loja aos itens, distribuindo centavos sem perdas, ou apresentar os acréscimos como componente separado que concilie as tabelas com o total. Usar a mesma base nas margens e participações.

### 2. Alta — O botão Exportar entrega somente 100 vendas

**Locais:** [index.html:17264](public/index.html#L17264) e [reportService.js:64](src/services/reportService.js#L64).

O botão da tela busca a lista com `limit=5000`, mas esse endpoint limita a resposta a 100 registros. A interface monta o CSV apenas com essa primeira resposta.

**Reprodução:** com **201 vendas** no período, a tela reconhece 201, mas o arquivo produzido pelo botão contém apenas **100 vendas**. O teste interceptou o Blob gerado pelo próprio botão, sem salvar arquivo ou acionar um download real.

O método `ReportService.exportSalesReportCsv` exporta corretamente as 201 vendas e já separa receita da loja de total transacionado. O botão da interface não usa esse caminho; mantém uma montagem própria do CSV.

**Correção indicada:** conectar o botão ao canal de exportação completa existente, preservando os filtros de período e evitando duas implementações de exportação.

### 3. Média — Modal de pagamentos omite o cartão das vendas mistas e mistura bases de percentual

**Locais:** [reportService.js:261](src/services/reportService.js#L261), [reportService.js:287](src/services/reportService.js#L287), [reportService.js:297](src/services/reportService.js#L297) e [index.html:15946](public/index.html#L15946).

O agrupamento usa a classificação da venda em `vendas.forma_pagamento`. Não consolida os meios efetivos de `venda_pagamentos`. Assim, o grupo “Múltiplos Pagamentos” fecha o valor total, mas não informa quanto dele foi dinheiro, cartão ou outro meio. A seção de parcelamento busca somente vendas classificadas integralmente como cartão de crédito.

**Reprodução:** uma venda com **R$ 4,00 em dinheiro e R$ 20,00 em cartão de crédito parcelado em 4x** aparece somente como “Múltiplos Pagamentos — R$ 24,00”. A seção de parcelamento fica oculta, embora o comprovante mostre corretamente o cartão em 4x.

Além disso, o valor exibido em cada grupo inclui a taxa de cartão, enquanto o percentual e o ticket usam receita sem essa taxa. Com outra venda PIX de R$ 10,00, o modal exibe **R$ 10,00 e 31,3% do total**. O total monetário mostrado pelos grupos é R$ 34,00; nessa base, a participação seria **29,4%**. Os 31,3% correspondem à outra base, de R$ 32,00.

**Correção indicada:** consolidar os meios efetivos, incluir cartões das vendas mistas no parcelamento e definir claramente se valores, tickets e percentuais representam valor transacionado ou receita da loja. Caso sejam mantidas duas bases, identificá-las explicitamente.

### 4. Média — Modal bruto e contadores consideram apenas as últimas 200 vendas

**Locais:** [reportService.js:438](src/services/reportService.js#L438), [index.html:14490](public/index.html#L14490) e [index.html:15851](public/index.html#L15851).

O serviço limita o detalhamento a 200 vendas antes de separar vendas com desconto, com acréscimo e a preço cheio. Os contadores da tela e do modal usam o tamanho desses arrays como se representassem o período completo.

**Reprodução:** com 201 vendas, todas com acréscimo e a primeira também com desconto, o sistema apresenta:

- Resumo principal: **201 vendas concluídas**.
- Contador de acréscimos e total do modal: **200 vendas**.
- Filtro de vendas com desconto: **0**, embora o resumo registre R$ 1,00 de desconto.

**Correção indicada:** calcular os contadores com agregações do período inteiro e paginar os detalhes. O limite da lista não deve determinar indicadores globais.

### 5. Média — Preço médio ignora a quantidade vendida

**Locais:** [reportService.js:318](src/services/reportService.js#L318), [reportService.js:479](src/services/reportService.js#L479) e [index.html:15377](public/index.html#L15377).

O preço médio usa `AVG(iv.preco_unitario)`, atribuindo o mesmo peso a uma linha com uma unidade e a outra com nove unidades.

**Reprodução:** uma unidade vendida por R$ 10,00 e nove por R$ 20,00 resultam em **10 unidades e R$ 190,00 de venda**. O preço médio por unidade é **R$ 19,00**; o modal exibe **R$ 15,00**. O custo total e o lucro desse cenário fecharam; a divergência está na média exibida.

**Correção indicada:** usar `SUM(quantidade * preco_unitario) / SUM(quantidade)` para preço médio unitário. No modal bruto, esclarecer se “Preço Tabela” é preço atual ou média histórica, pois a mesma média simples também é usada ali.

### 6. Média — Intervalos personalizados juntam dias diferentes no gráfico

**Local:** [reportService.js:180](src/services/reportService.js#L180).

O agrupamento começa por hora e só muda para dia quando o parâmetro de período é semanal ou mensal. Datas personalizadas podem continuar usando o agrupamento por hora.

**Reprodução:** vendas nos dias **01/10 e 02/10**, ambas às 12h locais, aparecem como **um único ponto “12:00”**, com as duas vendas somadas. O total de R$ 20,00 é preservado, mas a evolução entre os dias desaparece.

**Correção indicada:** escolher a granularidade pelo intervalo efetivo, agrupar por uma chave completa de data e ordenar por essa chave. Formatar o rótulo somente depois da agregação. Períodos longos também precisam preservar o ano.

### 7. Média — Horários exibidos divergem do horário usado no filtro

**Locais:** [index.html:14919](public/index.html#L14919), [index.html:15096](public/index.html#L15096), [index.html:15683](public/index.html#L15683) e [index.html:17285](public/index.html#L17285).

As datas SQLite sem indicação de fuso são interpretadas diretamente por `new Date(...)` em partes da interface. As consultas, por sua vez, convertem os registros de UTC para o horário local.

**Reprodução no fuso America/Sao_Paulo:** o registro `2026-10-10 15:00:00` corresponde a **12:00 locais**, como usado pelo gráfico. O comprovante mostra **15:00**. Perto da meia-noite, essa diferença também pode mudar o dia apresentado ao usuário.

**Correção indicada:** centralizar a conversão de datas SQLite em UTC antes da formatação local e reutilizá-la nas tabelas, modais e exportação da interface. A exportação do serviço já faz essa conversão.

## Observações dos modais de estoque

- A quantidade movimentada e o fluxo de estoque fecharam no cenário testado.
- O detalhe mostra o texto **`undefined`** no campo de tipo. A interface espera `origem_label` e `badge_class`, mas `getStockMovementDetails` não os devolve, embora a lista de movimentações os produza. Conferir [index.html:16423](public/index.html#L16423) e [reportService.js:807](src/services/reportService.js#L807).
- O campo “Impacto Financeiro Est.” usa os preços e custos **atuais** do cadastro. No teste, a mesma movimentação mudou de custo R$ 8,00/venda R$ 20,00 para custo R$ 16,00/venda R$ 60,00 após alterar o produto. Isso não alterou o CMV histórico do relatório de vendas. Como a interface identifica o campo como estimativa, esse comportamento foi registrado como limitação de interpretação, sem classificá-lo como erro aritmético. Convém explicitar “estimado aos preços atuais”.
- Os indicadores do modal de estoque são globais do período e, por implementação deliberada, não acompanham filtros de busca ou tipo. A tabela acompanha esses filtros. Essa diferença de escopo deve ficar clara na interface.

## Evidências e reprodução

- [Resultado completo das 46 comparações e capturas de texto dos modais](audit_tmp/auditoria-calculos-relatorios.json).
- [Log da auditoria](audit_tmp/auditoria-calculos-relatorios.log).
- [Script de auditoria](audit_tmp/auditoria-calculos-relatorios.mjs).
- [Executor isolado](audit_tmp/run-auditoria-calculos-relatorios.cjs), executável com `node audit_tmp/run-auditoria-calculos-relatorios.cjs`.
- [Log dos 82 testes existentes](audit_tmp/auditoria-calculos-suite.log).

Não houve erro JavaScript no console durante a auditoria. Os problemas acima são de conciliação, agrupamento, escopo ou apresentação dos dados; ausência de erro no console não garante que os números exibidos sejam consistentes.
