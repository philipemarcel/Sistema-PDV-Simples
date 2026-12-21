---
title: "Estoque, Produtos & Validades"
aliases:
  - Estoque
  - Produtos
  - Data de Validade
tags:
  - modulo
  - estoque
  - validade
versao: "1.6.0"
atualizado_em: "2026-12-08"
---

# Estoque, Produtos & Validades

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Esquema SQLite & Migrações]] • [[Relatórios Financeiros & Conciliação]]

---

## 1. Gestão de Produtos e Imagens (`ProductService` & `ImageService`)

Arquivos principais: `src/services/productService.js`, `src/services/categoryService.js` e `src/services/imageService.js`.

- **Identificador Flexível (`id TEXT`)**: Aceita código de barras padrão (EAN-13/EAN-8 lido por leitor óptico) ou código interno/SKU.
- **Validação Estrita de Tipos**: `quantidade_estoque` exige número inteiro seguro ($\ge 0$); `preco_custo` e `preco_venda` são validados como números finitos não-negativos normalizados em centavos.
- **Conversão Automática para WebP**: Imagens enviadas no cadastro ou edição são processadas via `sharp`, redimensionadas e salvas em formato `.webp` na pasta `uploads/produtos/`.

---

## 2. Data de Validade (Opcional) e Alertas de 3 Meses (v1.2.0)

> [!tip] Funcionalidade Opcional por Produto
> O campo `data_validade` (`AAAA-MM-DD`) é **100% opcional**. Produtos não perecíveis (ex.: roupas, acessórios, calçados) podem ser cadastrados sem data de validade (`null`), ou ter sua validade removida a qualquer momento clicando no botão **`Limpar`** nos modais de Novo/Editar Produto.

### Classificação Automática (`computeProductValidityInfo`):
Para cada produto, o backend calcula dinamicamente (usando fuso local):
- `SEM_VALIDADE`: Quando `data_validade` é `null` ou vazio (exibido como `—`).
- `VENCIDO`: Quando `data_validade < hoje` (badge vermelho `danger-red` com contagem de dias vencidos).
- `VENCENDO_3M`: Quando `hoje <= data_validade <= hoje + 3 meses` (badge âmbar `accent-yellow` indicando `Vence hoje`, `Vence amanhã` ou `Vence em Xd`).
- `EM_DIA`: Quando `data_validade > hoje + 3 meses` (badge verde `action-green`).

### Pontos de Alerta Visual na Interface:
1. **Radar do Dashboard (`#dashRadarValidadeCard`)**: Exibe a contagem consolidada de produtos vencidos e vencendo em até 3 meses; ao clicar, redireciona para a aba Estoque já filtrada por `ALERTA_3M`.
2. **Banner Preventivo na Aba Estoque (`#stockValidityAlertBanner`)**: Aparece automaticamente no topo do Estoque quando `total_em_alerta > 0`, mudando de âmbar para vermelho caso haja itens já vencidos, com botão de 1 clique **Filtrar Itens em Alerta**.
3. **Filtro Dedicado (`#filterValidadeSelect`)**: Permite filtrar por `ALERTA_3M`, `VENCENDO_3M`, `VENCIDO`, `EM_DIA` ou `SEM_VALIDADE`.
4. **Visão Geral do Estoque e Busca do PDV**: Coluna `Validade` com ordenação por *Validade Mais Próxima* na Visão Geral e alerta inline na busca rápida do Caixa.

---

## 3. Visão Geral do Estoque e Movimentações

- **Modal Visão Geral do Estoque (`getStockOverview`)**: Consolida total de SKUs ativos, soma de unidades físicas em prateleira, alertas de esgotados/baixo estoque e distribuição percentual de unidades por Categoria em cartões interativos.
- **Movimentação Manual Auditada (`adjustStock`)**: Registra entradas (`ENTRADA_MANUAL`) e baixas (`SAIDA_MANUAL`) exigindo motivo obrigatório e gravando `quantidade_anterior`, `quantidade_nova` e `usuario_id` em `movimentacoes_estoque`.

---

## 4. Opção de Valor de Parcelas a Prazo em Produtos (v1.3.0)

- **Campos Opcionais (`parcelas_prazo` e `valor_parcela_prazo`)**: Permitem cadastrar opcionalmente o preço parcelado tabelado do produto (ex.: Preço à Vista `R$ 200,00` e A Prazo `4x de R$ 60,00`).
- **Métricas Derivadas (`computeProductInstallmentInfo`)**:
  - `preco_prazo_total`: `parcelas_prazo * valor_parcela_prazo` (ex.: `R$ 240,00`).
  - `acrescimo_prazo_unitario`: `Math.max(0, preco_prazo_total - preco_venda)` (ex.: `+R$ 40,00`).
- **Exibição na Interface**: Exibido como badge âmbar nas tabelas de Estoque, Visão Geral do Estoque, busca do PDV e itens do carrinho, com botão rápido **`Limpar`** nos modais de Novo/Editar Produto.

## 5. Correções planejadas

Na v1.6.0, o vencimento gera um alerta visual e o checkout permite concluir a venda. O radar de estoque crítico filtra a primeira página de até 100 produtos. O [[Plano de Correção do PDV]] define a validação no serviço de venda (C02), o cálculo de alertas para todos os SKUs ativos (C03) e o custo histórico dos movimentos (C06).
