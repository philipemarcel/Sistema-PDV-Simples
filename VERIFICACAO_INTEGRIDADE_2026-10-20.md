# Verificação de integridade — 20/10/2026

> Registro da auditoria anterior às correções. As cinco falhas prioritárias e as observações sobre cache e versão foram tratadas; a validação posterior passou em 82 testes. Consulte [Correções e evidências](CORRECOES_INTEGRIDADE_2026-10-20.md).

Versão examinada: **1.2.0**, conforme `package.json`. Diagnóstico dos arquivos atuais do projeto, com execução de serviços e da interface Electron em bancos, uploads e perfis temporários.

## Resultado

Os **75 testes existentes passaram**, sem falhas, cancelamentos ou testes ignorados. As sondagens adicionais reproduziram **cinco problemas prioritários**, descritos abaixo. O resultado positivo da suíte atual não cobre esses cenários.

| Verificação | Resultado observado |
| --- | --- |
| Suíte automatizada | 75 testes aprovados; inclui vendas, estoque, crediário, estorno, permissões, relatórios, migrações, backups, recuperação e atualizações |
| Sintaxe | 31 arquivos JavaScript e um script inline compilados sem erro |
| Contrato preload / processo principal | 84 canais invocados, 84 registrados; nenhum ausente ou duplicado |
| Referências da interface | 216 referências inline a funções existentes; nenhum ID duplicado no DOM inspecionado |
| Navegação Electron | Dashboard, caixa, clientes, estoque, promoções, relatórios, usuários e backup abertos sem erro de console na execução observada |
| Recursos locais | Referências locais de scripts e folhas de estilo encontradas |
| SQLite nos bancos temporários das sondagens | `integrity_check = ok`; `foreign_key_check` sem violações |

## Problemas confirmados, por prioridade

### 1. Alta — Dados de produtos podem executar código na interface

**Local:** [public/index.html:14082](<C:/Users/phil/Documents/Nova pasta/public/index.html:14082>).

`renderProductsTable` coloca o nome do produto diretamente em `innerHTML`, tanto no atributo `title` quanto no conteúdo da célula. O SKU e a categoria também são interpolados sem escape nessa região. Há interpolação semelhante no resultado de busca do caixa.

**Reprodução:** um nome fictício com uma imagem inválida e um evento que apenas altera uma variável em memória foi cadastrado no banco temporário. Ao renderizar a tabela, o elemento foi inserido e o evento executou: `xss.executed = true` e `xss.inserted = true`. Não houve requisição a servidor externo nem ação destrutiva.

**Impacto:** um campo de cadastro é interpretado como código no contexto da sessão aberta. Isso permite adulterar a interface e acionar recursos expostos ao renderer com as permissões dessa sessão.

**Correção indicada:** construir as células com `textContent` e atributos via DOM. Quando for necessário montar HTML, aplicar escape de texto e atributos em todos os campos persistidos. Expandir os testes que já protegem o carrinho para estoque, busca, categorias e promoções.

### 2. Alta — Perfil Caixa consegue consultar custos pelos relatórios de estoque

**Locais:** [main.js:991](<C:/Users/phil/Documents/Nova pasta/main.js:991>), [main.js:1002](<C:/Users/phil/Documents/Nova pasta/main.js:1002>) e [main.js:1013](<C:/Users/phil/Documents/Nova pasta/main.js:1013>).

Os canais de relatório, detalhe de movimentação e exportação CSV exigem somente autenticação e devolvem os custos sem aplicar a restrição usada na consulta de produtos.

**Reprodução:** com uma sessão legítima de `CAIXA`, a consulta de produtos ocultou `preco_custo`, mas o relatório e o detalhe retornaram o custo fictício **4**, e o CSV foi autorizado com colunas de custo.

**Impacto:** a restrição de acesso aos custos pode ser contornada por outros canais do mesmo aplicativo, mesmo quando a interface oculta essas informações.

**Correção indicada:** restringir os três canais a administrador ou criar respostas próprias para Caixa, removendo custos de itens, detalhes, indicadores e CSV no backend. Testar a mesma política em todos os canais relacionados.

### 3. Média — Cadastro e movimentação aceitam números inválidos

**Locais:** [productService.js:396](<C:/Users/phil/Documents/Nova pasta/src/services/productService.js:396>), [productService.js:469](<C:/Users/phil/Documents/Nova pasta/src/services/productService.js:469>) e [productService.js:515](<C:/Users/phil/Documents/Nova pasta/src/services/productService.js:515>).

**Reproduções:**

- Uma entrada manual de **1,75 unidade** foi aceita, registrada como **1** e aumentou o estoque em **1**. O uso de `parseInt` trunca a entrada antes da validação de inteiro.
- O cadastro aceitou **Infinity** como preço de venda. A validação com `isNaN` e comparação com zero não recusa valores infinitos.

**Impacto:** o estoque pode divergir do valor informado, e preços que não representam dinheiro válido podem entrar no cadastro e impedir vendas ou contaminar indicadores.

**Correção indicada:** validar o valor original com `Number.isSafeInteger` para quantidades e `Number.isFinite` para preços e custos; rejeitar entradas inválidas antes de gravar. Reaproveitar uma regra monetária uniforme no cadastro, alteração e venda.

### 4. Média — Reduzir e restaurar quantidade altera o desconto histórico

**Local:** [creditOrderService.js:115](<C:/Users/phil/Documents/Nova pasta/src/services/creditOrderService.js:115>).

**Reprodução:** venda de três unidades a R$ 10,00, com desconto total de R$ 1,00: total inicial **R$ 29,00**. Depois de editar para uma unidade, o desconto virou R$ 0,33. Ao reabrir e restaurar três unidades, ele passou para R$ 0,99, elevando o total a **R$ 29,01**.

**Causa:** cada revisão usa o desconto já arredondado da revisão anterior como nova base proporcional.

**Impacto:** operações sucessivas de quantidade podem mudar o valor cobrado mesmo quando a quantidade final volta à original.

**Correção indicada:** guardar uma base de preço/desconto estável, com precisão suficiente, e arredondar somente o resultado final de cada edição. Incluir teste de ida e volta de quantidades em revisões sucessivas.

### 5. Média — Criação de venda aceita taxa de cartão sem pagamento com cartão

**Local:** [saleService.js:78](<C:/Users/phil/Documents/Nova pasta/src/services/saleService.js:78>). A edição já possui uma validação correspondente em [creditOrderService.js:136](<C:/Users/phil/Documents/Nova pasta/src/services/creditOrderService.js:136>).

**Reprodução:** venda com item de R$ 10,00, pagamento exclusivamente PIX e `acrescimo_cartao = 2`. O serviço concluiu a venda com total de **R$ 12,00**, classificou R$ 2,00 como taxa de cartão e considerou **R$ 10,00** como receita da loja.

**Impacto:** criação e edição aplicam regras diferentes à mesma taxa, permitindo classificação financeira incompatível com os meios informados.

**Correção indicada:** validar a presença de cartão também na criação e compartilhar a regra entre criação e edição.

## Observações de menor prioridade

- **Cache de categorias compartilhado entre bancos:** ao consultar um banco, trocar explicitamente a conexão e consultar outro, o serviço devolveu as categorias do primeiro. A causa está no cache global de [categoryService.js:3](<C:/Users/phil/Documents/Nova pasta/src/services/categoryService.js:3>). A restauração normal de backup chama `clearCache`, portanto esta sondagem não demonstra falha naquele fluxo; evidencia falta de isolamento entre instâncias/conexões.
- **Versões divergentes:** `package.json` e `installer.iss` declaram 1.2.0; os metadados de raiz de `package-lock.json` permanecem em 1.1.0. As dependências carregaram nesta execução; convém alinhar os metadados antes de distribuir outra versão.
- **Impressão térmica:** os botões, funções e área de impressão continuam comentados como temporariamente inativos. Esse recurso não integra os fluxos considerados operacionais nesta verificação.

## Evidências e reprodução

- [Log dos 75 testes](<C:/Users/phil/Documents/Nova pasta/audit_tmp/integridade-2026-10-20-testes.log>).
- [Checagem de sintaxe, IPC e recursos](<C:/Users/phil/Documents/Nova pasta/audit_tmp/integridade-2026-10-20-estatica.json>).
- [Navegação, funções, execução de HTML e permissões](<C:/Users/phil/Documents/Nova pasta/audit_tmp/integridade-2026-10-20-interface.json>).
- [Sondagens de estoque, preços, desconto, taxa e cache](<C:/Users/phil/Documents/Nova pasta/audit_tmp/integridade-2026-10-20-sondagens.json>).

Comandos usados para repetir o diagnóstico:

```powershell
npm test
node audit_tmp/integridade-static.cjs
node audit_tmp/run-integridade-probes.cjs
node audit_tmp/run-integridade-ui.cjs
```

Os executores das sondagens criam e removem somente as suas pastas temporárias. Os arquivos de evidência ficam em `audit_tmp`. Esta rodada gerou diagnóstico e reproduções; as cinco correções prioritárias permanecem pendentes.

A checagem de sintaxe e a existência de handlers não equivalem a executar todas as combinações da interface. Não foram testados impressora física, instalador em outra máquina, atualização em produção ou a integridade dos registros do banco real.
