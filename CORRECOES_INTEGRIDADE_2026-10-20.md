# Correções da verificação de integridade — 20/10/2026

As cinco falhas prioritárias da auditoria foram corrigidas no código. Também foram corrigidos o isolamento do cache de categorias e os metadados de versão do arquivo de dependências.

| Falha | Alteração | Verificação |
| --- | --- | --- |
| Textos cadastrados interpretados como HTML | Escape de texto e atributos em produtos, categorias, promoções, buscas, relatórios, operadores e notificações; imagens também recebem escape no atributo | Teste Electron com nome, SKU, categoria e imagem persistidos contendo marcação. Textos preservados, sem inserir elementos nem executar eventos; notificações mantêm as quebras de linha |
| Caixa acessava custos por outros canais | Relatório de movimentações, detalhe e CSV exigem a mesma autorização administrativa usada nos demais relatórios financeiros | Administrador autorizado; Caixa e token inválido recusados nos três canais, sem dados financeiros na resposta |
| Estoque fracionário e preços inválidos | Validação do valor original, de números finitos e de inteiros seguros; conferência do estoque resultante e normalização monetária em centavos | Cadastro, alteração e movimentação recusam entradas inválidas sem gravação parcial; zero e números válidos enviados como texto continuam aceitos |
| Desconto acumulava arredondamentos | Item guarda desconto original em centavos e quantidade de referência. Edições preservam essa razão e arredondam uma única vez, com aritmética inteira; o modal usa o mesmo cálculo | Revisões 3 → 1 → 3 → 2 → 3 → 7 → 3 preservam o total inicial de R$ 29,00. Teste Electron confirma o total exibido e salvo |
| Taxa de cartão sem pagamento com cartão | Criação e edição compartilham a validação de presença de cartão | PIX, dinheiro e crediário sem cartão são recusados quando há taxa; cartão simples, cartão misto e acréscimo da loja continuam válidos |

O cache de categorias agora é associado à conexão SQLite, invalidado pelas alterações naquela conexão e devolve cópias dos objetos. O `package-lock.json` foi alinhado à versão 1.2.0 já declarada pelo projeto.

## Banco e pedidos antigos

A migração adiciona `desconto_base_centavos` e `quantidade_base_desconto` aos itens e inicializa somente as bases ausentes. Reabrir o banco não redefine esses valores. O teste de migração também verifica a preservação dos custos históricos e das chaves estrangeiras.

Em pedidos antigos, a primeira base corresponde ao desconto e à quantidade encontrados na migração. Diferenças de centavos que já tenham sido gravadas antes da correção não são recuperadas automaticamente, pois o valor original pode não estar disponível.

## Validação executada

- `npm test`: **82 testes aprovados**, 3 suítes, sem falhas, cancelamentos ou testes ignorados. Inclui sete novos testes de regressão, ampliação do teste Electron e da migração.
- Checagem de sintaxe: 31 arquivos JavaScript e o script embutido da página, sem erros.
- IPC: 84 chamadas e 84 handlers correspondentes, sem canais ausentes ou duplicados.
- Interface Electron: oito abas abertas; 216 referências a funções verificadas, sem funções ausentes, IDs duplicados ou erros no console.
- Todas as execuções usaram bancos, uploads e perfis temporários. Nenhuma venda, cadastro ou backup real foi alterado pelos testes. Não foi gerado um novo instalador.

Evidências nesta pasta do projeto:

- [Suíte completa](audit_tmp/correcoes-integridade-testes.log)
- [Sintaxe e canais IPC](audit_tmp/correcoes-integridade-estatica.json)
- [Navegação, segurança de renderização e permissões](audit_tmp/correcoes-integridade-interface.json)
- [Execução da navegação](audit_tmp/correcoes-integridade-navegacao.log)
- [Regressões dos serviços](tests/integrity_regressions.test.js)
- [Fluxos completos no Electron](tests/support/app-smoke.mjs)

A impressão térmica, indicada na auditoria como recurso deliberadamente desativado, não foi reativada nesta correção.
