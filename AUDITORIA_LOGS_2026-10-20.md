# Auditoria da utilidade dos logs — 20/10/2026

> Auditoria anterior à correção. Implementação e validação entregues na versão 1.2.3: veja `CORRECOES_LOGS_2026-10-20.md`. As reproduções abaixo descrevem o comportamento encontrado na versão 1.2.2.

**Conclusão:** os registros contêm informações úteis em parte dos fluxos, mas ainda não constituem um diagnóstico confiável do programa. Há perda silenciosa de eventos, cobertura incompleta, proteção insuficiente de dados sensíveis e indicações enganosas de rastreamento.

Verificação realizada sobre a versão de código 1.2.2. Foram executados **27 cenários controlados no Electron**, com banco e perfil temporários, além dos **8 testes existentes de SystemManagerService**, todos aprovados. A aprovação dos testes existentes não cobre as lacunas demonstradas nesta auditoria. Nenhum arquivo de produção, banco da loja ou personalização foi alterado. Não houve aplicação de patch.

## O que funciona

- Um erro registrado por `logEvent` normalmente preserva mensagem, nome, código, pilha de execução, contexto, usuário, horário e informações do processo.
- Senhas nas chaves reconhecidas, como `senha` e `adminSenha`, e tokens na chave `token` são ocultados, inclusive em objetos aninhados.
- Erros JavaScript e promessas não tratadas na interface foram gravados durante sessão de administrador, com pilha e origem. O gancho de rejeição de promessa no processo principal também gravou o evento simulado.
- O modal abriu, exibiu o erro capturado e apresentou corretamente sua pilha e contexto.
- O filtro de erros inclui eventos antigos com `FALHA` na ação mesmo quando o nível armazenado é `INFO`.

## Problemas confirmados e ordem de correção

### 1. Alta — erros da sessão mestre são descartados com retorno de sucesso

Referências: `src/services/systemManagerService.js:117`, `src/services/systemManagerService.js:288`, `main.js:1428`, `src/db/schema.sql:170`.

O Gerenciador utiliza `usuario.id = 0` e não existe na tabela `usuarios`. O canal de registro repassa esse ID a `auditoria_logs.usuario_id`, que possui chave estrangeira. Com integridade referencial ativada, a inserção falha. `logEvent` captura a exceção e não informa o fracasso ao chamador; o IPC responde `{ sucesso: true }`.

**Reprodução:** login mestre, envio de erro pela API da interface, resposta de sucesso e nenhuma linha adicional no banco. Console: `FOREIGN KEY constraint failed`.

**Correção indicada:** gravar o ator mestre de forma compatível com o esquema, usando `usuario_id` nulo e identificação explícita do ator em metadados. Não criar um operador fictício apenas para acomodar o log. Retornar o resultado real da gravação e oferecer um destino alternativo se ela falhar.

### 2. Alta — falhas importantes não chegam ao histórico

Referências: `main.js:950`, `main.js:673`, `main.js:1122`, `main.js:235`, `public/index.html:20045`.

**Reproduções:** uma exceção interna injetada em `ReportService.getSalesReport` foi devolvida pelo IPC, mas não produziu registro. A mesma falha acionada pela tela foi tratada e escrita no console, permanecendo ausente do histórico. O upload sem imagem também retornou erro sem gravá-lo. Um `console.error` na interface não foi persistido.

Os ouvintes globais capturam erros **não tratados**. Um erro já capturado por `catch` e enviado ao console não dispara esses ouvintes. Há várias rotas com esse padrão, incluindo relatórios, listagens, personalização e partes do backup. Não foi constatado redirecionamento geral do console para um arquivo persistente.

O evento simulado `render-process-gone` também não gerou log: o manipulador atual apenas libera uma decisão pendente de fechamento. Por inspeção, a abertura do banco e a inicialização dos serviços ocorrem antes dos ganchos globais do processo; falhas nessa fase não estão cobertas por esses ganchos. Não foi provocada uma queda real do programa nem corrupção de banco.

O levantamento estático encontrou **84 canais IPC**, dos quais **21 chamam diretamente `logIpcError`**. Isso mede chamadas ao mecanismo central, não uma porcentagem absoluta de cobertura: alguns serviços registram eventos por conta própria e nem todo canal precisa produzir log de erro.

**Correção indicada:** padronizar o tratamento de falhas inesperadas das operações, com módulo, ação e contexto seguro; preservar a distinção entre cancelamento, validação e defeito interno. Capturar falhas de inicialização e encerramento do renderer. Evitar registrar o mesmo erro simultaneamente no serviço, IPC e interface.

### 3. Alta — proteção de segredos e autoria do registro são incompletas

Referências: `src/services/systemManagerService.js:266`, `src/services/systemManagerService.js:299`, `main.js:1428`.

**Reprodução com dados fictícios:** `senhaAdminAtual`, `senha_admin`, `senha_hash`, `access_token` e `authorization` permaneceram visíveis. A ocultação compara uma lista restrita de nomes exatos, convertidos para minúsculas. Um token dentro do objeto `erro` e segredos em mensagens/textos livres também foram preservados. Isso demonstra uma lacuna do gravador; não significa que todas essas chaves estejam sendo enviadas atualmente por cada tela.

O canal `gerenciador:logs:registrar` aceita um registro sem sessão e, nesse caso, aceita também o `usuarioId` informado pelo payload. A reprodução gravou um evento atribuído ao administrador sem autenticação. Essa API está exposta à interface local; a auditoria não identificou um endpoint de rede público.

**Correção indicada:** normalizar nomes de campos sensíveis, aplicar proteção a erro e contexto, limitar os campos aceitos e derivar a identidade exclusivamente da sessão. Se forem necessários erros anteriores ao login, registrá-los explicitamente como anônimos, com permissões e volume limitados. Não gravar formulários completos nem dados de clientes quando IDs e parâmetros operacionais bastarem.

### 4. Alta — o próprio gravador perde eventos sem sinalizar a falha

Referência: `src/services/systemManagerService.js:288`.

**Reproduções:** contexto com referência circular causou estouro de pilha; contexto com `BigInt` falhou na serialização JSON. Nos dois casos, o erro original deixou de ser gravado. Um destino de banco simulado como indisponível teve o mesmo comportamento: apenas uma mensagem secundária no console e nenhum retorno de falha.

Não foi encontrado um arquivo alternativo de diagnóstico para esse caminho. Isso reduz a utilidade justamente quando o SQLite está indisponível, cheio ou com problema de acesso.

**Correção indicada:** serialização tolerante a ciclos, tipos especiais e profundidade excessiva; limites de tamanho; retorno explícito do resultado; arquivo alternativo com rotação, também sanitizado. A falha ao registrar não deve esconder nem substituir o erro original.

### 5. Média — “rastreio disponível” nem sempre significa que há rastreio

Referências: `src/services/systemManagerService.js:445`, `src/services/systemManagerService.js:535`, `main.js:137`, `main.js:213`, `public/index.html:19841`, `public/index.html:19923`.

O indicador `hasError` fica verdadeiro pelo nível `ERRO`/`CRITICO`, mesmo sem objeto de erro ou pilha. A interface utiliza esse indicador para anunciar “RASTREIO DISPONÍVEL”. Nos backups automáticos, o chamador passa apenas `error.message` ao wrapper e perde a pilha e o código. A reprodução confirmou um erro de backup com selo de rastreio, porém sem pilha.

Os registros antigos de `AuthService.logAudit` continuam gravando o nível e módulo padrão (`INFO` e `SISTEMA`), inclusive em ações contendo `FALHA`. Eles aparecem no filtro textual de erros, mas sua apresentação não é consistente com os registros estruturados.

**Correção indicada:** separar indicadores de erro, contexto e pilha real. Exibir “sem rastreamento técnico” quando necessário; passar o objeto Error completo nos backups e uniformizar novos registros de auditoria, mantendo compatibilidade com o histórico.

### 6. Média — faltam informações operacionais e sobra ruído

Referências: `src/services/systemManagerService.js:299`, `src/services/systemManagerService.js:339`, `main.js:719`, `public/index.html:20045`.

- `Error.cause` não foi preservado: a causa original de um erro encadeado desapareceu no teste.
- O ambiente estruturado guarda Node, plataforma, PID e heap, com campos duplicados. Não há versão da aplicação, versão do Electron, identificador da sessão, duração ou identificação explícita do processo de origem. Nos erros da interface, o user agent contém versões incidentalmente, mas os erros exclusivos do processo principal não recebem esse contexto.
- O contexto global da interface contém URL do arquivo e user agent, mas não informa a tela ativa, o modal ou a operação do usuário. Como várias telas compartilham `index.html`, a URL não distingue o local funcional da falha.
- A tentativa comum de finalizar uma venda vazia foi gravada como `ERRO` com pilha, no mesmo nível de defeitos internos.
- Cinco registros idênticos geraram cinco linhas completas, sem agrupamento. Um contexto de texto de 250 mil caracteres produziu um registro de aproximadamente 250 KB.
- Listas de contexto foram reduzidas de 75 para 50 elementos sem indicação de truncamento.

**Correção indicada:** contexto pequeno e selecionado por operação; versão da aplicação; ator, tela, operação e identificador de correlação; causas encadeadas; classificação de validações; agrupamento controlado de repetições; limites com truncamento explícito. Heap e PID podem permanecer como dados auxiliares.

### 7. Média — a consulta do histórico tem lacunas

Referências: `src/services/systemManagerService.js:390`, `public/index.html:7727`, `public/index.html:19779`.

**Reprodução:** o filtro “Crediário & Clientes” envia `tipo: 'CREDIARIO'`, mas o serviço não implementa esse caso e retorna também outros módulos.

A tela solicita somente os 100 registros mais recentes que correspondem à consulta e não disponibiliza paginação, embora o serviço aceite `offset`. Eventos anteriores continuam no banco, mas não podem ser percorridos normalmente pela interface. A busca pode localizar registros antigos por texto conhecido; isso não substitui a navegação do histórico.

O contador “Total Registrado” é global e não é recalculado pelos filtros. Isso é compatível com o rótulo atual; não foi tratado como defeito de cálculo.

**Correção indicada:** implementar o filtro de crediário e paginação com total filtrado e total global identificados separadamente.

## Evidências e limites

- `audit_tmp/logs-audit-evidence.json`: resultados dos 27 cenários e levantamento dos canais IPC.
- `audit_tmp/logs-audit-run.log`: saída da execução controlada no Electron.
- `audit_tmp/logs-existing-tests.log`: 8 testes existentes aprovados.
- `audit_tmp/logs-audit.mjs` e `audit_tmp/run-logs-audit.cjs`: reprodução isolada da auditoria.

Foram usados somente dados fictícios. A análise confirma o comportamento do código atual; não determina retroativamente quais erros ocorreram em instalações de clientes nem recupera eventos que já deixaram de ser registrados. As correções acima estão propostas e ainda não foram implementadas.
