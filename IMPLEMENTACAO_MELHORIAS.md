# Melhorias implementadas

Data: 13/10/2026. Referência: `ANALISE_PROJETO.md`.

As seis etapas de correção foram implementadas na ordem indicada. O banco, as imagens e os backups existentes da loja não foram usados como destino de testes. As modificações anteriores do usuário em versão, instalador e backups foram preservadas.

## Correções por etapa

| Etapa | Resultado | Itens da análise |
| --- | --- | --- |
| 1 — Operação | Contratos IPC de estorno e movimentação alinhados; senha administrativa conferida; itens agregados por SKU; estoque validado cumulativamente; crediário 1x exige cliente e gera parcela; confirmação bloqueada durante envio e identificador persistente impede vendas repetidas. | 1–4, 23 |
| 2 — Recuperação | Backup restaurado e migrado primeiro em área temporária; cópia completa anterior persistida; recuperação automática de banco e imagens em caso de erro. Snapshot pré-patch inclui WAL e arquivos anteriores; erro reverte arquivos e transação. Retenção exige nome reconhecido e manifesto do sistema. Erro de edição de promoção preserva o registro. | 5–9, 14 |
| 3 — Segurança | Token inválido/expirado é rejeitado; usuário ativo, cargo e credenciais são conferidos na sessão vigente. Botões com nomes/SKUs/caminhos usam dados serializados e eventos sem interpolar JavaScript. Mídia restrita às pastas autorizadas, tipos de imagem e caminhos sem travessia/links. Custos são filtrados nas respostas ao CAIXA. Segredos JWT conhecidos como padrão são substituídos por segredo aleatório em memória. | 10–13, 26 |
| 4 — Financeiro | Cálculos de vendas em centavos, parcelamento sem perder restos, soma dos pagamentos conferida e desconto limitado por item. Dinheiro em pagamento misto não herda parcelas do cartão. Cartão parcelado não cria dívida de crediário. Estorno cancela parcelas mantendo histórico de recebimentos; consultas desconsideram dívidas vinculadas a vendas estornadas antigas. Novas vendas armazenam custo próprio; migração preserva acréscimos separados. | 15–18, 21–22 |
| 5 — Relatórios e rotinas | CSV de vendas e movimentações exporta todo o resultado. Períodos usam data local; timestamps UTC são interpretados corretamente no CSV. Clientes têm navegação e indicadores globais. Métricas de estoque voltaram ao contrato. Agendamento considera intervalo, horário diário, fechamento e retenção configurados, com espera pelo backup em andamento antes de fechar. | 19–20, 24–25, 27 |
| 6 — Testes e manutenção | `npm test` usa o runtime compatível do Electron com banco e uploads temporários por processo. Testes HTTP antigos foram substituídos por serviços e teste real de interface/IPC. Build verifica falha do gerador. Versão de backup/diagnóstico centralizada; lockfile alinhado; instaladores e patches excluem cópias de HTML e imagens de referência; instaladores usam somente o preload efetivo. Wrappers repetidos, validação duplicada de promoções e acumuladores sem uso foram consolidados. CPF de edição segue a regra do cadastro. | 12, 28–30 |

## Validação

`npm test`: **63 testes aprovados, zero falhas, cancelamentos ou testes ignorados**.

A cobertura inclui estoque repetido e rollback, venda duplicada, crediário 1x, distribuição de centavos, dinheiro exato, pagamento misto, descontos e pagamentos inválidos, produto gratuito, estorno, sessão e permissões, mídia, mais de 100 registros nos dois CSVs, mais de 50 clientes, migração antiga, WAL, hash de patch, falha após escrita de código e recuperação após substituir banco/imagens. Também verifica intervalo, retenção, status e serialização de backups automáticos, cujos nomes distinguem execuções no mesmo segundo.

O teste do aplicativo abre o Electron com janela oculta, perfil temporário e dados isolados. Executa funções reais da tela e APIs do preload para venda, estorno, ajuste de estoque, rejeição de token inválido, proteção de custos e botões contendo aspas/HTML.

Log: `audit_tmp/implementation-all-tests.log`. A auditoria inicial continua registrada separadamente; seus números de linha representam o código anterior às correções.

## Limites e operação

- A instalação real e o compilador Inno Setup não foram executados. As definições e o controle de erro do build foram revisados.
- As migrações foram verificadas em bancos temporários e serão aplicadas ao abrir a versão alterada. Para vendas antigas sem custo registrado, o custo atual é congelado como **estimativa** e identificado no relatório; o custo original não pode ser reconstruído pelo código.
- Licenciamento comercial, troca obrigatória das credenciais iniciais e reativação da impressão térmica dependem da definição do produto e continuam fora desta rodada.
- A interface ainda concentra HTML, CSS e JavaScript no mesmo arquivo. A divisão integral em módulos e a revisão de todos os índices redundantes ficam para uma refatoração específica, apoiada pelos testes agora disponíveis.
- Falhas de patch são revertidas; a cópia persistida do código também permite recuperação manual. Recuperação automática após encerramento abrupto do processo durante uma atualização não foi implementada.

Para verificar novamente, execute `npm test` na raiz. O executor limpa somente a pasta temporária que ele criou.
