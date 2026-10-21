# Análise técnica do projeto PDV

Data: 13/10/2026. Projeto: `C:/Users/phil/Documents/Nova pasta`. Versão declarada: 1.1.0.

## Resultado

Foram identificados defeitos de integração, estoque, cobrança, relatórios, autorização, restauração e atualização. Os casos mais importantes incluem estorno indisponível, estoque incorreto com SKU repetido, crediário sem dívida registrada, perda de promoção durante edição e mecanismos de backup/patch que podem perder dados ou deixar a instalação incompleta.

O banco atual passou em `PRAGMA integrity_check` e não apresentou violações em `foreign_key_check`. Isso confirma a integridade estrutural verificada do SQLite; não garante que os valores de negócio estejam corretos.

Nenhum arquivo de produção foi corrigido, e os dados, uploads e backups da loja não foram usados como destino das reproduções. As alterações que já existiam em `package.json`, `installer.iss` e na pasta de backups foram preservadas. Os arquivos novos são este relatório e os materiais da auditoria em `audit_tmp`.

Prioridades usadas: **P1** = corrigir primeiro, pois afeta operação, acesso ou preservação de dados; **P2** = defeito funcional ou de consistência relevante; **P3** = melhoria de manutenção ou validação com impacto menor.

## Como foi verificado

- Leitura do processo principal, preload, interface, serviços, esquema/migrações, scripts de instalação e testes.
- Verificação de sintaxe de 30 arquivos JavaScript e do script embutido no HTML: nenhuma falha sintática encontrada.
- Reproduções dos serviços com SQLite em memória ou bancos temporários, usando o runtime do Electron para manter compatibilidade com o módulo nativo.
- Reproduções de handlers e adaptadores da interface em VM, com APIs simuladas. A interface completa não foi operada visualmente; os instaladores não foram executados.
- Consulta de integridade do banco existente usando conexão somente de leitura, sem executar migrações nele.

### Testes existentes

| Execução | Resultado | Interpretação |
| --- | --- | --- |
| `npm test`, em cópia isolada, Node 24.15.0 | 0 aprovados, 7 falhas, 17 cancelados | Quatro arquivos importam `src/app.js`, inexistente; o módulo SQLite instalado foi compilado para ABI 132, enquanto esse Node exige ABI 137. |
| Runtime Electron 34.5.8/Node 20.19.1, banco temporário vazio | 21 aprovados, 6 falhas, 12 cancelados | Além dos imports ausentes, testes pressupõem a existência do usuário de ID 1. |
| Mesmo runtime, banco independente por processo com usuários de teste | 35 aprovados, 4 falhas, nenhum cancelado | As quatro falhas restantes são os arquivos que importam `src/app.js`. Isso não cobre os fluxos IPC atualmente utilizados pelo aplicativo. |

As contagens são as informadas pelo test runner; arquivos que falham na importação são contabilizados como testes com falha. A execução com usuários de teste foi uma verificação suplementar da auditoria, não uma alteração da suíte do projeto.

Logs: [npm](<C:/Users/phil/Documents/Nova pasta/audit_tmp/npm-test.log>), [Electron](<C:/Users/phil/Documents/Nova pasta/audit_tmp/electron-test.log>), [Electron com preparação isolada](<C:/Users/phil/Documents/Nova pasta/audit_tmp/electron-seeded-test.log>).

## P1 — Prioridade imediata

### 1. Estorno não funciona pela integração atual

[main.js:741](<C:/Users/phil/Documents/Nova pasta/main.js:741>) chama `refundSale(vendaId, adminSenha, justificativa, user.id)`, enquanto [saleService.js:273](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:273>) espera um objeto `{ venda_id, motivo, admin_id }`. A chamada utilizada pelo IPC foi reproduzida e retorna “ID da venda para estorno é obrigatório”. Há também divergência entre os nomes dos campos enviados pelo formulário e os recebidos pelo handler.

**Correção indicada:** alinhar formulário, adaptador, IPC e serviço; manter a confirmação da senha administrativa no processo principal. Corrigir só a assinatura não resolve a dívida deixada pelo estorno, descrita no item 15.

### 2. SKU repetido permite vender além do estoque e altera o saldo incorretamente

[saleService.js:100](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:100>) valida cada linha contra o mesmo saldo original; [saleService.js:204](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:204>) grava o saldo calculado por linha. Com estoque de **5**, duas linhas de **4 unidades** do mesmo SKU vendem **8**, deixam estoque **1** e registram duas movimentações `5 → 1`. O estorno dessa venda deixa estoque **9**.

**Correção indicada:** agregar os itens por SKU antes de validar e baixar o estoque, preservando uma transação única. O caso foi comprovado no serviço; a interface normalmente pode agrupar itens, mas isso não protege a integridade do IPC.

### 3. Crediário em 1x não registra dívida

[saleService.js:238](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:238>) cria parcelas somente quando a quantidade é maior que 1. A interface oferece **“1x (30 dias)”** como opção padrão em [index.html:8593](<C:/Users/phil/Documents/Nova pasta/public/index.html:8593>). Uma venda de **R$ 10 em 1x** gera zero parcelas e saldo devedor **R$ 0**; não aparece nas cobranças. Esse caminho também permite concluir sem cliente, pois a exigência é condicionada a mais de uma parcela.

**Correção indicada:** gerar a parcela e exigir cliente para toda venda a prazo, inclusive em uma única parcela.

### 4. Duplo clique pode registrar duas vendas

Em [index.html:12970](<C:/Users/phil/Documents/Nova pasta/public/index.html:12970>), a confirmação aguarda a requisição sem bloquear nova execução. Duas chamadas da função antes da primeira resposta geraram duas requisições idênticas. O serviço não utiliza chave de idempotência; havendo estoque, ambas podem ser concluídas.

**Correção indicada:** bloquear a confirmação durante o processamento e adicionar idempotência no backend. A reprodução comprovou a duplicação das requisições; o aplicativo completo não foi operado para medir a frequência em uso real.

### 5. Restauração substitui o banco antes de validar compatibilidade

[backupService.js:215](<C:/Users/phil/Documents/Nova pasta/src/services/backupService.js:215>) substitui o banco atual após validar apenas que o SQLite está íntegro. A abertura e a aplicação do esquema acontecem depois, sem recuperação automática. Um backup íntegro, mas com tabela `usuarios` incompatível, causou `no such column: username`; a categoria original desapareceu e o banco incompatível permaneceu no lugar.

**Correção indicada:** validar esquema e migrações em um banco temporário, criar backup da situação atual e só então substituir os dados, com restauração automática em caso de falha.

### 6. Backup anterior ao patch omite dados do WAL

[patchService.js:409](<C:/Users/phil/Documents/Nova pasta/src/services/patchService.js:409>) copia apenas o arquivo `.db`, enquanto o banco usa WAL. Na reprodução, o banco ativo tinha **1 registro** e o backup preventivo tinha **0**. Falhas dessa cópia também são suprimidas e a atualização pode continuar.

**Correção indicada:** usar `db.backup()` e exigir que o snapshot esteja concluído e válido antes de aplicar o patch. O backup normal já usa essa API.

### 7. Patch com erro deixa arquivos parcialmente atualizados

[patchService.js:322](<C:/Users/phil/Documents/Nova pasta/src/services/patchService.js:322>) sobrescreve arquivos antes de concluir migrações e histórico. O tratamento de erro não recupera os arquivos antigos. Uma migração SQL inválida retornou erro, mas o arquivo de código permaneceu com o conteúdo novo.

**Correção indicada:** preparar todos os arquivos antes da troca, guardar a versão anterior e implementar recuperação de código e banco. O backup preventivo atual contém somente o banco.

### 8. Retenção pode apagar ZIPs que não são backups do sistema

[backupService.js:387](<C:/Users/phil/Documents/Nova pasta/src/services/backupService.js:387>) inclui qualquer `.zip` ou `.pdvbackup` da pasta escolhida na lista de backups; [backupService.js:425](<C:/Users/phil/Documents/Nova pasta/src/services/backupService.js:425>) exclui os mais antigos. Um ZIP particular foi apagado na reprodução da rotação.

**Correção indicada:** usar diretório exclusivo e validar identificação/manifesto dos arquivos antes de incluí-los na retenção.

### 9. Erro ao editar promoção apaga o registro original

[index.html:11234](<C:/Users/phil/Documents/Nova pasta/public/index.html:11234>) tenta excluir e recriar a promoção quando a atualização retorna erro. A tela aceita percentual **101**, mas o serviço rejeita valores acima de 100. O fluxo reproduzido foi `update → delete → create`: atualização recusada, original excluído e recriação também recusada.

**Correção indicada:** remover o fallback destrutivo. Um erro de validação deve preservar a promoção existente; validar o limite também na interface.

### 10. Nome de cliente pode executar JavaScript no botão de cobrança

[index.html:17492](<C:/Users/phil/Documents/Nova pasta/public/index.html:17492>) coloca o nome do cliente dentro de um `onclick`, usando escape para HTML em um contexto JavaScript. O navegador decodifica as entidades antes de compilar o handler. Um nome de auditoria executou um marcador em VM; nomes comuns contendo aspas também podem quebrar o botão. O CAIXA pode cadastrar clientes, e o código é executado na sessão de quem clica na cobrança.

**Correção indicada:** construir o botão sem JavaScript interpolado e usar `addEventListener` com os dados em uma closure. Revisar outros handlers construídos dessa mesma forma.

### 11. Sessão autoriza token inválido e usuário desativado

[main.js:236](<C:/Users/phil/Documents/Nova pasta/main.js:236>) usa a sessão em memória quando a validação do token falha. Depois de autenticar um administrador, `requireAdmin('invalid')` e `requireAdmin(null)` continuaram autorizados. O cargo vem do token, sem consulta ao usuário atual; desativar a conta também não impediu a autorização com seu token anterior.

**Correção indicada:** definir um único mecanismo de sessão, rejeitar tokens inválidos/expirados e verificar conta ativa e permissões atuais antes de autorizar ações. A repetição em VM utilizou o helper real e o serviço real de autenticação.

### 12. Testes podem modificar dados e configurações da loja

[patchService.test.js:19](<C:/Users/phil/Documents/Nova pasta/tests/patchService.test.js:19>), [customization.test.js:9](<C:/Users/phil/Documents/Nova pasta/tests/customization.test.js:9>) e [systemManager.test.js:7](<C:/Users/phil/Documents/Nova pasta/tests/systemManager.test.js:7>) abrem o banco padrão. Eles alteram tema, licença e rotina de backup. O cleanup do teste de patch exclui todo histórico cujo ID começa com `PATCH-`, podendo remover registros legítimos.

**Correção indicada:** tornar o isolamento automático e obrigatório no comando de testes; cada processo deve receber banco e diretório de uploads temporários. Os erros de ABI atuais impedem parte da execução, mas não tornam a suíte segura quando executada em um runtime compatível.

### 13. Protocolo de mídia permite escapar da pasta esperada

[main.js:75](<C:/Users/phil/Documents/Nova pasta/main.js:75>) decodifica o caminho recebido e usa `path.join` sem validar contenção. Um caminho com `..` codificado resolveu fora da raiz na reprodução. O handler também aceita arquivos da raiz da aplicação, em vez de restringir a mídia, e não exige autenticação.

**Correção indicada:** restringir a leitura a diretórios de mídia autorizados e verificar o caminho absoluto após normalização. A reprodução demonstrou a resolução de caminho; nenhum arquivo externo foi lido.

## P2 — Consistência e funcionamento

### 14. Validação de patch não verifica o conteúdo declarado

[patchService.js:249](<C:/Users/phil/Documents/Nova pasta/src/services/patchService.js:249>) não compara os hashes e tamanhos do manifesto com o ZIP. Arquivos declarados e ausentes são ignorados. Um conteúdo com SHA-256 incorreto foi aceito e gravado; outro pacote sem o arquivo declarado retornou sucesso, zero arquivos modificados e versão atualizada.

**Correção indicada:** verificar todos os arquivos, hashes e tamanhos antes da aplicação; rejeitar conteúdo ausente ou divergente antes de qualquer alteração.

### 15. Estorno do crediário mantém dívida e cobranças

[saleService.js:289](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:289>) devolve estoque e marca a venda como estornada, mas não cancela as parcelas. [clientService.js:80](<C:/Users/phil/Documents/Nova pasta/src/services/clientService.js:80>) continua somando as parcelas pendentes sem excluir a venda estornada. Na reprodução, uma venda estornada manteve três parcelas e **R$ 9,99 de saldo devedor**.

**Correção indicada:** tratar parcelas e eventuais recebimentos na mesma transação do estorno e excluir parcelas canceladas das consultas de cobrança.

### 16. Cálculos monetários rejeitam pagamentos corretos e perdem centavos

[saleService.js:140](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:140>) compara valores de ponto flutuante sem normalização. **R$ 1,10 × 3**, pago com **R$ 3,30**, foi rejeitado porque o total interno era `3.3000000000000003`. Em [saleService.js:242](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:242>), **R$ 10 em 3x** gera três parcelas de R$ 3,33, totalizando R$ 9,99.

**Correção indicada:** realizar cálculos em centavos inteiros, distribuir os restos do parcelamento e conferir que a soma das parcelas é exatamente o total.

### 17. Pagamento múltiplo não é reconciliado pelo serviço

[saleService.js:218](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:218>) grava os pagamentos sem conferir a soma. Venda de **R$ 10** com único pagamento PIX de **R$ 1** foi concluída pelo serviço. A validação da interface não substitui a validação no processo principal.

**Correção indicada:** validar meios, valores e soma dos pagamentos antes de persistir a venda e baixar estoque.

### 18. Desconto de um item pode abater outro e gerar total divergente

[saleService.js:91](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:91>) não limita o desconto manual ao valor da linha. Dois itens de **R$ 10**, com desconto de **R$ 20 somente no primeiro**, geraram soma de subtotais de **R$ 10**, cabeçalho de **R$ 0** e baixa dos dois itens.

**Correção indicada:** limitar descontos por linha e derivar os totais a partir dos valores efetivamente persistidos nos itens.

### 19. Exportação CSV termina em 100 registros sem aviso

[reportService.js:558](<C:/Users/phil/Documents/Nova pasta/src/services/reportService.js:558>) e [reportService.js:927](<C:/Users/phil/Documents/Nova pasta/src/services/reportService.js:927>) solicitam limite 10000, mas as consultas internas limitam a 100. Com 101 vendas e 101 movimentações, cada exportação incluiu somente 100 linhas de dados.

**Correção indicada:** exportar em lotes até terminar os resultados ou utilizar consulta de exportação sem o limite de paginação da interface.

### 20. Período personalizado usa o dia UTC

[reportService.js:18](<C:/Users/phil/Documents/Nova pasta/src/services/reportService.js:18>) compara timestamps UTC com limites do período informado como dia local. Venda em **13/10/2026 às 01h UTC**, correspondente a **12/10 às 22h em São Paulo**, não apareceu no filtro de 12/10 e apareceu no de 13/10.

**Correção indicada:** aplicar a mesma regra de fuso aos filtros padrão e personalizados, incluindo vendas, estornos e movimentações.

### 21. Editar custo atual reescreve o lucro histórico

[reportService.js:317](<C:/Users/phil/Documents/Nova pasta/src/services/reportService.js:317>) calcula CMV usando o custo atual do produto. Uma venda de **R$ 10**, com custo de **R$ 4**, tinha lucro de **R$ 6**; editar o custo para **R$ 8** mudou o relatório daquela venda antiga para lucro de **R$ 2**.

**Correção indicada:** registrar o custo aplicado em cada item no momento da venda. Para registros antigos, definir uma política explícita de preenchimento e indicar a limitação histórica.

### 22. Migração altera a separação de acréscimos já registrada

[database.js:114](<C:/Users/phil/Documents/Nova pasta/src/config/database.js:114>) recria a tabela de vendas sem copiar `acrescimo_cartao` e `acrescimo_loja`. Uma segunda passagem adiciona as colunas e infere a divisão pelo meio de pagamento. Um banco de versão anterior, sem `operador_nome`, tinha acréscimos **40 de cartão + 10 de loja**; depois da migração ficaram **50 de cartão + 0 de loja**.

**Correção indicada:** preservar todas as colunas existentes durante a reconstrução e testar atualizações a partir de cada esquema suportado. O caso foi reproduzido em banco temporário; não foi constatado que essa migração ainda esteja pendente no banco da loja.

### 23. Ajuste de estoque informa erro após gravar com sucesso

[index.html:13731](<C:/Users/phil/Documents/Nova pasta/public/index.html:13731>) acessa `res.movimentacao.quantidade_nova`, mas [main.js:650](<C:/Users/phil/Documents/Nova pasta/main.js:650>) retorna `quantidade_nova` diretamente. A operação persiste, fecha o modal e depois gera erro; a lista não é atualizada. A repetição do ajuste pode alterar o estoque novamente.

**Correção indicada:** alinhar a estrutura de resposta e atualizar a lista após confirmação do sucesso.

### 24. Painel de custos do estoque não recebe suas métricas

[index.html:13471](<C:/Users/phil/Documents/Nova pasta/public/index.html:13471>) depende de `res.metricas_estoque`, mas [productService.js:69](<C:/Users/phil/Documents/Nova pasta/src/services/productService.js:69>) retorna somente produtos e paginação. O endpoint de métricas existe, porém a tela não o chama. O painel permanece oculto.

**Correção indicada:** buscar as métricas autorizadas explicitamente ou incluí-las na resposta prevista pelo contrato.

### 25. Clientes e saldo devedor total ficam limitados à primeira página

[index.html:17289](<C:/Users/phil/Documents/Nova pasta/public/index.html:17289>) consulta clientes sem navegar nas páginas; o serviço usa limite padrão de 50. Os indicadores somam apenas os registros dessa página. Com mais de 50 clientes ativos, a listagem omite clientes e o saldo devedor apresentado como total fica subestimado.

**Correção indicada:** oferecer paginação e calcular os totais em consulta agregada independente da página visível.

### 26. CAIXA recebe preços de custo pelo IPC

[main.js:567](<C:/Users/phil/Documents/Nova pasta/main.js:567>) passa o cargo para o serviço, mas [productService.js:14](<C:/Users/phil/Documents/Nova pasta/src/services/productService.js:14>) ignora esse argumento e retorna `preco_custo`. A consulta de detalhe apresenta o mesmo comportamento. A visão geral requer somente autenticação e também retorna custos. A reprodução confirmou preço de custo nas respostas destinadas a CAIXA.

**Correção indicada:** filtrar campos de acordo com permissões no processo principal/serviço e proteger a visão geral financeira. Ocultar componentes na interface não restringe os dados expostos.

### 27. Configurações de backup não controlam várias rotinas

[systemManagerService.js:241](<C:/Users/phil/Documents/Nova pasta/src/services/systemManagerService.js:241>) salva horário diário, opção de backup ao fechar e retenção. Entretanto, [main.js:119](<C:/Users/phil/Documents/Nova pasta/main.js:119>) usa apenas o intervalo; o fechamento gera backup incondicionalmente, não existe agendamento do horário diário e [backupService.js:366](<C:/Users/phil/Documents/Nova pasta/src/services/backupService.js:366>) fixa retenção em 30. Nome e status continuam indicando 3 horas mesmo quando o intervalo muda.

**Correção indicada:** ligar todas as opções salvas à execução e derivar nomes/status da configuração efetiva.

### 28. Build anuncia banco limpo mesmo quando o gerador falha

[build_installer.ps1:20](<C:/Users/phil/Documents/Nova pasta/scripts/build_installer.ps1:20>) executa o gerador sem validar o código de saída e depois informa sucesso. O `try/catch` não garante detecção de falha de um executável nativo. O compilador ISCC já possui verificação de saída; o gerador não.

**Correção indicada:** conferir conclusão, código de saída e validade do banco gerado antes de compilar. Este achado é de inspeção estática; não foi executado um instalador real.

## P3 — Validação, irregularidades e redundâncias

### 29. CPF é validado no cadastro, mas não na edição

[clientService.js:132](<C:/Users/phil/Documents/Nova pasta/src/services/clientService.js:132>) permite salvar CPF com comprimento inválido. O cadastro rejeitou `123`, enquanto a edição aceitou e persistiu esse mesmo valor.

**Correção indicada:** compartilhar as regras de validação entre criação e edição.

### 30. Versões, arquivos redundantes e código repetido

- O pacote declara **1.1.0**, o manifesto de backup fixa **1.0.0** em [backupService.js:100](<C:/Users/phil/Documents/Nova pasta/src/services/backupService.js:100>) e o diagnóstico fixa **2.4.0** em [systemManagerService.js:520](<C:/Users/phil/Documents/Nova pasta/src/services/systemManagerService.js:520>). Isso dificulta identificar a versão que produziu um backup ou diagnóstico.
- `public/index.html.backup` e imagens de referência são incluídos pelo padrão `public/*` dos instaladores e patches, sem necessidade para o fluxo principal. `preload.js` apenas delega para `preload.cjs`, que já é carregado diretamente.
- Os wrappers de `selectPaymentMethod` e `updateCheckoutCalculations` aparecem em dois trechos da interface: [index.html:18046](<C:/Users/phil/Documents/Nova pasta/public/index.html:18046>) e [index.html:20070](<C:/Users/phil/Documents/Nova pasta/public/index.html:20070>). Eles formam camadas repetidas e dificultam prever a função final executada.
- As validações de criação/edição de promoções estão duplicadas. Acumuladores financeiros do relatório são calculados sem uso posterior. Índices explícitos repetem algumas garantias de índices criados por chaves únicas; não há evidência de que isso seja uma causa atual de falha.
- A interface concentra cerca de 20 mil linhas e 240 declarações de funções, além de CSS e adaptador de API. Esse tamanho favorece as divergências de contrato encontradas; separar módulos deve acompanhar testes dos fluxos existentes.

**Correção indicada:** centralizar a versão, definir quais arquivos pertencem ao pacote e consolidar wrappers/validações após corrigir os defeitos funcionais.

## Outros pontos que dependem da intenção do produto

- As credenciais iniciais administrativas e master são fixas no código, sem troca obrigatória. A configuração também contém segredo JWT padrão. Há necessidade de revisar esse desenho junto com o mecanismo de sessão e os achados de XSS/exposição de arquivos.
- A ativação de licença verifica essencialmente o tamanho da chave e grava `ATIVA`; não verifica autenticidade. Se o objetivo for licenciamento comercial efetivo, esse controle precisa ser implementado. Não tratei como defeito comprovado de um fluxo comercial, pois a especificação não foi fornecida.
- A impressão térmica está explicitamente desativada por comentários em botões, funções e área de impressão. É uma funcionalidade indisponível no código atual, mas não há evidência de que a desativação tenha sido acidental.
- Não há informação suficiente para afirmar quais arquivos de `scratch`, imagens de referência e backups históricos devem ser removidos. A existência de redundância foi registrada; nada foi apagado.

## Ordem sugerida para correção

1. Restaurar os contratos de estorno e movimentação de estoque; corrigir estoque com SKU repetido, crediário 1x e venda duplicada.
2. Proteger restauração, backup pré-patch, rotação e recuperação de atualização; corrigir o fallback que apaga promoções.
3. Corrigir autorização, handlers com dados interpolados e acesso a arquivos pelo protocolo de mídia.
4. Reconciliar valores monetários, pagamentos, parcelas, descontos e estornos; preservar custos e acréscimos históricos.
5. Corrigir exportação, fuso, paginação e indicadores; aplicar efetivamente as configurações de backup.
6. Tornar os testes isolados por padrão e atualizar os testes HTTP para a arquitetura Electron/IPC. Cobrir os casos reproduzidos antes de uma reorganização ampla do código.

## Evidências e reprodução

- [Autorização, custos, migração e integridade](<C:/Users/phil/Documents/Nova pasta/audit_tmp/root-evidence.json>) e [script](<C:/Users/phil/Documents/Nova pasta/audit_tmp/root-checks.mjs>).
- [Vendas, relatórios e clientes](<C:/Users/phil/Documents/Nova pasta/audit_tmp/sales_reports/evidence.json>) e [script](<C:/Users/phil/Documents/Nova pasta/audit_tmp/sales_reports/reproduce.mjs>).
- [Backup e patch](<C:/Users/phil/Documents/Nova pasta/audit_tmp/backup_updates/results.json>) e [script](<C:/Users/phil/Documents/Nova pasta/audit_tmp/backup_updates/reproduce.mjs>).
- [Restauração incompatível](<C:/Users/phil/Documents/Nova pasta/audit_tmp/backup_updates/restore/results.json>) e [script](<C:/Users/phil/Documents/Nova pasta/audit_tmp/backup_updates/restore_reproduce.mjs>).
- [Interface e IPC — execução verificada](<C:/Users/phil/Documents/Nova pasta/audit_tmp/ui_ipc/verification-run.json>) e [script](<C:/Users/phil/Documents/Nova pasta/audit_tmp/ui_ipc/reproduce_ui_ipc.mjs>).

Os scripts são materiais de auditoria. As reproduções com SQLite foram executadas no runtime Electron com `ELECTRON_RUN_AS_NODE=1`; o harness de interface foi verificado com Node, usando APIs e banco simulados. Eles usam bancos em memória ou caminhos temporários próprios; não são correções incorporadas ao aplicativo. A aprovação dos testes existentes não invalida os defeitos reproduzidos, porque a cobertura atual não exercita vários desses contratos e casos de borda.
