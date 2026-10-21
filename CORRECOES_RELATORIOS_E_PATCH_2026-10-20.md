# Correções de relatórios e preservação da personalização — 1.2.1

As divergências da auditoria de relatórios foram corrigidas. A atualização também passou a preservar a identidade visual existente, sem inserir o nome informado na conversa nem alterar os valores padrão de nome da aplicação.

## Relatórios

- Acréscimos da loja são distribuídos entre itens proporcionalmente ao subtotal após descontos. Se todos os subtotais forem zero, o rateio usa as quantidades. O cálculo em centavos distribui os restos de forma determinística, sem perder dinheiro por arredondamento.
- Receita, lucro, categorias e rankings usam esse mesmo rateio. As tabelas passam a conciliar com o cabeçalho.
- Meios de pagamento usam os registros efetivos, inclusive vendas mistas. Uma venda conta uma vez em cada meio utilizado; cartões mistos entram no resumo de parcelamentos.
- Valores transacionados, percentuais e ticket por meio usam a mesma base. Bruto, desconto, acréscimos e receita da loja também conciliam por meio; a taxa repassada é atribuída primeiro aos cartões, e o restante dos componentes é rateado em centavos. Históricos sem detalhamento não ganham meios fictícios.
- O botão Exportar usa o serviço de exportação completa, com os filtros atuais e colunas distintas para receita da loja e total transacionado.
- O modal bruto recebe o período completo e apresenta as vendas em páginas de 50. Seus contadores e filtros incluem também registros anteriores aos antigos limites de 100 e 200.
- Preço médio unitário pondera a quantidade vendida. O custo histórico continua preservado.
- Gráficos agrupam por data completa e preservam anos distintos; um único dia usa horas. O gráfico de faturamento mostra receita da loja, sem taxa de cartão repassada.
- Tabelas, comprovantes, modais e histórico do crediário usam uma conversão comum de datas SQLite UTC para horário local.
- O tipo da movimentação de estoque deixou de mostrar `undefined`. O modal esclarece que o impacto financeiro usa preços atuais e que seus indicadores são globais do período.
- Foi corrigida uma condição de concorrência ao reabrir o editor de pedidos logo após salvar: a atualização anterior não deixa os controles bloqueados nem interfere na sessão nova.

## Nome e configurações existentes

O problema ocorria quando a loja dependia de valores padrão do código, sem uma configuração completa persistida. Substituir aquele código podia alterar o nome e o subtítulo exibidos, embora vendas e produtos continuassem no banco.

Agora:

1. O tema efetivo é materializado no banco, inclusive os valores padrão que estavam em uso e os campos ausentes de configurações parciais.
2. Nomes salvos, subtítulos vazios, cores e referências de imagens são preservados. Um subtítulo vazio não ganha a palavra “Store” automaticamente.
3. O aplicador interno de patches protege a configuração visual contra redefinições por migrações SQL.
4. O novo patch executável lê os padrões do **código instalado anteriormente**, materializa a configuração e cria uma cópia de segurança do banco antes de substituir os arquivos. Se não conseguir ler ou preservar a configuração, interrompe a atualização.

A proteção mantém a identidade encontrada na hora de aplicar o novo patch. Ela não tenta adivinhar ou restaurar automaticamente um nome que já tenha sido trocado por uma atualização anterior. Não houve mudança dos dados da instalação real durante este trabalho.

O preparo do instalador ocorre no evento anterior à instalação, conforme a documentação de [PrepareToInstall](https://github.com/jrsoftware/issrc/blob/main/ISHelp/isx.xml). A variável temporária usada para executar o runtime é removida ao terminar quando não existia antes, conforme a API [SetEnvironmentVariableW](https://learn.microsoft.com/en-us/windows/win32/api/processenv/nf-processenv-setenvironmentvariablew).

## Validação e entrega

- **96 testes aprovados**, sem falhas, cancelamentos ou testes ignorados.
- **52 conferências de relatórios no Electron**, sem divergências nem erros JavaScript no console.
- Cenário com 201 vendas: 201 reconhecidas, 201 exportadas e cinco páginas de detalhes com 50/50/50/50/1 registros. O desconto da venda mais antiga permanece acessível.
- Testes de preservação: padrão de versão antiga sem configuração salva; nome personalizado diferente do padrão; configuração parcial; subtítulo vazio; tentativa de redefinição via migração; recusa de configuração corrompida.
- Compilação do patch executável concluída. O instalador não foi aplicado à instalação real.

Arquivo: [Patch 1.2.1](dist/Patch_Dani_Cristina_PDV_v1.2.1.exe). Aplicar com o PDV fechado, na pasta da instalação existente.

Evidências:

- [Suíte completa](audit_tmp/correcoes-relatorios-e-patch-suite.log).
- [Conferências dos cálculos e modais](audit_tmp/correcoes-relatorios-calculos.json).
- [Preservação de personalização e patches](audit_tmp/correcoes-preservacao-patch.log).
- [Compilação do patch](audit_tmp/patch-1.2.1-build.log).
- [Testes de cálculo](tests/report_calculations.test.js), [testes de preservação](tests/customization_preservation.test.js) e [fluxos de relatórios no Electron](tests/support/reports-smoke.mjs).
