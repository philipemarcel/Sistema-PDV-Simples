# Correções de diagnóstico — versão 1.2.3

Implementação das correções apontadas em `AUDITORIA_LOGS_2026-10-20.md`.

## Comportamento entregue

- Erros do Gerenciador são gravados com ator explícito e `usuario_id` nulo, sem criar operador fictício ou violar a chave estrangeira.
- A API informa o resultado real da gravação: banco, arquivo alternativo ou falha. A gravação em arquivo é identificada por `persistidoNoBanco: false`.
- Os 84 canais IPC passam pelo tratamento comum, que recebe o Error original dos catches existentes e também captura exceções anteriores ao try do handler. Cancelamentos continuam sem gerar erro.
- Erros de relatórios, uploads, personalização, listagens e demais operações passam a ter módulo, ação, identificador de operação, duração e sessão quando disponível. São registrados parâmetros selecionados, sem copiar formulários inteiros.
- Erros tratados com `console.error` na interface também são registrados. A interface reconhece as falhas já gravadas pelo IPC e evita duplicá-las.
- Erros globais da interface e rejeições de promessa mantêm pilha, causas e identificação da tela/modal. Erros de inicialização do banco e serviços, encerramento inesperado do renderer, falha de carregamento e falta de resposta têm caminhos de diagnóstico próprios.
- Falhas de backup automático e ao fechar preservam o objeto Error completo.
- A proteção alcança variações de nomes de senha/token, objetos de erro, causas e formatos reconhecidos de credenciais em texto. Campos de identificação pessoal e conteúdo binário são omitidos do contexto. O canal da interface ignora usuário, módulo e nível fornecidos pelo payload; eventos anteriores ao login são explicitamente anônimos.
- O canal de diagnóstico da interface aceita somente três tipos de evento conhecidos, valida a janela de origem e limita o volume a 60 envios por minuto. Uma falha de registro não cria outra promessa rejeitada nem um ciclo de logs.
- Contextos circulares, BigInt, listas extensas e profundidade excessiva não descartam o registro. Há truncamento explícito e limite de tamanho de 32 KB, com espaço reservado para informações do agrupamento.
- Repetições próximas são agrupadas por conteúdo, contexto, ator e sessão durante janelas de 10 segundos. O registro mostra a quantidade, o horário da última ocorrência, a primeira operação e as últimas correlações. Os totais do histórico contam registros/grupos; a quantidade de ocorrências aparece em cada grupo.
- O filtro de crediário foi implementado. A consulta retorna total filtrado e global; a tela permite navegar por páginas de 100 registros, sem descartar os anteriores.
- O selo de rastreamento depende de uma pilha real. O modal identifica a ausência de pilha e exibe causas, operação, versão do programa, Electron e processo de origem. Registros antigos continuam legíveis, incluindo a classificação do histórico de autenticação.

## Arquivo alternativo

Quando o SQLite não aceita o registro, ele é salvo em `diagnostico.jsonl`, na subpasta `logs` do diretório de dados do usuário do Electron (`app.getPath('userData')`). O painel informa o caminho quando esse arquivo existe.

O arquivo ativo é rotacionado a partir de aproximadamente 1 MB, com três arquivos anteriores. A rotação copia e trunca os arquivos em caminhos fixos, para tolerar leitores no Windows. Os arquivos alternativos não são importados automaticamente no banco e não são apagados por “Limpar Antigos”.

Se banco e arquivo estiverem indisponíveis, o retorno informa falha e uma mensagem sanitizada é emitida no stderr, sem tentar registrar recursivamente o próprio erro.

## Validação

- **107 testes aprovados** na suíte completa, incluindo vendas, crediário, relatórios, segurança, backups e preservação da personalização.
- **41 verificações na interface Electron** para diagnóstico: erro interno de relatório, ausência de duplicação, pilha original, autoria, anonimato, sigilo, sessão mestre, modal, 201 registros de crediário em três páginas, limite de volume e retorno real dos destinos de gravação.
- Teste de inicialização com destino SQLite inacessível confirmou a persistência do erro no arquivo alternativo antes da abertura da interface.
- Testes do gravador cobrem ciclos, BigInt, Unicode, tamanho máximo, causas, proteção de segredos, rotação, falha de ambos os destinos e agrupamento por sessão.
- Checagem estática de 37 arquivos JavaScript e um script inline: sem erros de sintaxe; 84 chamadas IPC com 84 handlers, sem faltas ou duplicações; sem assets ausentes.

Evidências: `audit_tmp/logs-correcao-suite-completa.log`, `audit_tmp/logs-correcao-interface.json` e `audit_tmp/logs-correcao-estatica.json`.

Os testes usam bancos e perfis temporários. O patch foi compilado, mas não aplicado à instalação da loja. Nenhum nome, subtítulo ou preferência de personalização foi substituído. Eventos antigos que não chegaram a ser registrados não podem ser recuperados por esta correção.
