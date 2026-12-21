---
title: "Esquema SQLite & Migrações"
aliases:
  - Banco de Dados
  - Schema SQLite
  - Migrações
tags:
  - banco-de-dados
  - sqlite
  - arquitetura
versao: "1.6.1"
atualizado_em: "2026-12-21"
---

# Esquema SQLite & Migrações

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Arquitetura Electron & IPC]] • [[ADR-004 - Preservação de Custos e Descontos Históricos em Vendas]]

---

## 1. Configuração do Motor SQLite (`src/config/database.js`)

O banco de dados utiliza o driver síncrono C++ `better-sqlite3` com as seguintes garantias ativadas em toda conexão:
- `PRAGMA journal_mode = WAL;` — Alta performance concorrente de leitura/escrita e resistência a quedas de energia.
- `PRAGMA foreign_keys = ON;` — Integridade referencial estrita em todas as tabelas.
- `PRAGMA synchronous = NORMAL;` — Equilíbrio ideal entre durabilidade e velocidade em modo WAL.

---

## 2. Diagrama Entidade-Relacionamento (19 Tabelas)

```mermaid
erDiagram
    USUARIOS ||--o{ VENDAS : "realiza"
    USUARIOS ||--o{ MOVIMENTACOES_ESTOQUE : "registra"
    USUARIOS ||--o{ DEVOLUCOES : "autoriza"
    USUARIOS ||--o{ AUDITORIA_LOGS : "gera"
    USUARIOS ||--o{ CREDIARIO_PAGAMENTOS : "recebe"
    CATEGORIAS ||--o{ PRODUTOS : "classifica"
    PRODUTOS ||--o{ ITENS_VENDA : "compoe"
    PRODUTOS ||--o{ MOVIMENTACOES_ESTOQUE : "movimenta"
    CLIENTES ||--o{ VENDAS : "compra"
    CLIENTES ||--o{ PARCELAS_CREDITO : "deve"
    CLIENTES ||--o{ CREDIARIO_PAGAMENTOS : "paga"
    VENDAS ||--|{ ITENS_VENDA : "contem"
    VENDAS ||--o{ VENDA_PAGAMENTOS : "paga_com"
    VENDAS ||--o{ PARCELAS_CREDITO : "parcela_em"
    VENDAS ||--o| DEVOLUCOES : "estorna"
    DEVOLUCOES ||--o{ DEVOLUCAO_RESTITUICOES : "confirma_restituicao"
    VENDAS ||--o{ VENDA_EDICOES : "historico_edicao"
    VENDAS ||--o{ VENDA_REQUISICOES : "idempotencia"
    CREDIARIO_PAGAMENTOS ||--|{ CREDIARIO_PAGAMENTO_ALOCACOES : "aloca"
    PARCELAS_CREDITO ||--o{ CREDIARIO_PAGAMENTO_ALOCACOES : "recebe_abatimento"
```

---

## 3. Dicionário Completo de Tabelas (`src/db/schema.sql`)

| # | Tabela | Chave Primária | Colunas e Regras de Negócio Críticas |
| :--- | :--- | :--- | :--- |
| 1 | `usuarios` | `id INTEGER` | `nome`, `username` (UNIQUE), `senha_hash` (bcrypt), `cargo` (`ADMIN` \| `CAIXA`), `ativo` (`0` \| `1`). |
| 2 | `categorias` | `id INTEGER` | `nome` (UNIQUE), `descricao`, `ativo`. Protegida por `ON DELETE RESTRICT` nos produtos. |
| 3 | `produtos` | `id TEXT` (SKU/EAN) | `nome`, `categoria_id`, `quantidade_estoque` ($\ge 0$), `preco_custo`, `preco_venda`, `imagem_path`, **`data_validade TEXT` (Opcional, `AAAA-MM-DD`)**, **`parcelas_prazo`**, **`valor_parcela_prazo`**, `ativo`. Indexada por `idx_produtos_validade`. |
| 4 | `movimentacoes_estoque` | `id INTEGER` | `produto_id`, `tipo` (`ENTRADA_MANUAL`, `SAIDA_MANUAL`, `VENDA`, `ESTORNO`), `quantidade`, `quantidade_anterior`, `quantidade_nova`, `motivo`, `usuario_id` (`ON DELETE SET NULL`). |
| 5 | `vendas` | `id INTEGER` | `usuario_id`, `operador_nome`, `total_bruto`, `total_desconto`, `total_acrescimo`, `acrescimo_cartao`, `acrescimo_loja`, `total_liquido`, `forma_pagamento` (`DINHEIRO`, `PIX`, `CARTAO_CREDITO`, `CARTAO_DEBITO`, `MULTIPLO`, `CREDITO_LOJA`), `parcelas`, `cliente_id`, `status` (`CONCLUIDA`, `CANCELADA`, `ESTORNADA`). |
| 6 | `itens_venda` | `id INTEGER` | `venda_id`, `produto_id`, `quantidade`, `preco_unitario`, **`preco_custo_unitario`** (congela CMV no ato da venda), `custo_historico_estimado`, `desconto_aplicado`, **`desconto_base_centavos`**, **`quantidade_base_desconto`**, `subtotal`. |
| 7 | `devolucoes` | `id INTEGER` | `venda_id` (UNIQUE), `usuario_admin_id`, `motivo`, `valor_estornado` (comercial), **`valor_divida_cancelada`**, **`valor_a_restituir`**, **`valor_restituido`**, **`status_restituicao`** (`NAO_APLICAVEL` \| `PENDENTE` \| `PARCIAL` \| `CONCLUIDA` \| `DESCONHECIDA`), **`origem`**, **`composicao_json`**, **`idempotency_key`**, `criado_em`. |
| 8 | `promocoes` | `id INTEGER` | `nome`, `tipo_alvo` (`PRODUTO` \| `CATEGORIA`), `alvo_id`, `tipo_desconto` (`PORCENTAGEM` \| `VALOR_FIXO`), `valor_desconto`, `data_inicio`, `data_fim`, `ativo`. |
| 9 | `clientes` | `id INTEGER` | `nome`, `apelido`, `cpf` (UNIQUE), `telefone`, `endereco`, `ativo`. |
| 10 | `venda_pagamentos` | `id INTEGER` | `venda_id`, `forma_pagamento`, `valor`, `parcelas`, `a_prazo` (`0` \| `1`). Permite múltiplos pagamentos na mesma venda. |
| 11 | `parcelas_credito` | `id INTEGER` | `venda_id`, `cliente_id`, `numero_parcela`, `total_parcelas`, `valor`, **`valor_pago` (`REAL NOT NULL DEFAULT 0.0`)**, `data_vencimento`, `status` (`PENDENTE`, `PAGA`, `ATRASADA`, `CANCELADA`), `data_pagamento`, `usuario_baixa_id`, `venda_pagamento_id`, `substituida_edicao_id`. |
| 12 | `auditoria_logs` | `id INTEGER` | `usuario_id` (NULL permitido para sessão `MASTER` ou pré-login), `nivel` (`INFO`, `AVISO`, `ERRO`, `CRITICO`), `modulo`, `acao`, `detalhes` (JSON sanitizado), `ip`, `criado_em`. |
| 13 | `configuracoes` | `chave TEXT` | Armazena JSONs de sistema: `theme_settings` (Personalização Visual), `master_credentials` (Senha Mestre), `licenca_sistema`, `config_backup_rotina` e `update_online_config`. |
| 14 | `venda_requisicoes` | `chave TEXT` | Tabela de **idempotência** de checkout: armazena `request_hash`, `venda_id` e `resposta` para evitar vendas duplicadas em caso de duplo clique. |
| 15 | `venda_edicoes` | `id INTEGER` | Auditoria imutável de edições de pedidos do crediário (`venda_id`, `motivo`, `versao_anterior`, `request_hash`, `antes_json`, `depois_json`). |
| 16 | `patch_historico` | `id INTEGER` | Histórico de atualizações incrementais `.phypatch` aplicadas (`patch_id`, `versao`, `descricao`, `arquivos_modificados`, `backup_criado`). |
| 17 | `crediario_pagamentos` | `id INTEGER` | Registro de recebimentos avulsos e baixas agrupadas no crediário (`cliente_id`, `usuario_id`, `valor_total`, `forma_pagamento`, `observacao`, `criado_em`). |
| 18 | `crediario_pagamento_alocacoes` | `id INTEGER` | Rastreabilidade do rateio por parcela de cada recebimento (`pagamento_id`, `parcela_id`, `valor_aplicado`, `saldo_parcela_antes`, `saldo_parcela_depois`, `quitou_parcela`, `criado_em`). |
| 19 | `devolucao_restituicoes` | `id INTEGER` | Confirmações financeiras de restituição ao cliente vinculadas a estornos (`devolucao_id`, `venda_id`, `cliente_id`, `usuario_admin_id`, `valor`, `forma_restituicao`, `referencia`, `observacao`, `idempotency_key`, `criado_em`). |

---

## 4. Pipeline de Migrações Idempotentes e Funções SQLite

Toda vez que o aplicativo inicia (ou restaura um backup via `openDatabaseFile`), duas funções de migração e o registro da função de busca são executados automaticamente:
1. **`applyMigrations(db)`**:
   - Verifica via `PRAGMA table_info(...)` a presença de colunas adicionadas em versões posteriores (`preco_custo`, `data_validade`, `parcelas_prazo` e `valor_parcela_prazo` em `produtos`; `operador_nome`, `total_acrescimo`, `acrescimo_cartao`, `acrescimo_loja` em `vendas`; `nivel` e `modulo` em `auditoria_logs`; `a_prazo` em `venda_pagamentos`; `venda_pagamento_id`, `substituida_edicao_id` e `valor_pago` em `parcelas_credito`).
   - Migra retroativamente `parcelas_credito.valor_pago = valor` nas parcelas legadas já quitadas (`status = 'PAGA'`) onde `valor_pago` ainda estivesse zerado.
   - Cria as tabelas `crediario_pagamentos` e `crediario_pagamento_alocacoes` (com índices) caso não existam em bancos legados.
   - Atualiza constraints de chave estrangeira legadas (`ON DELETE RESTRICT` → `ON DELETE SET NULL` para referências a `usuarios(id)`), preservando todas as colunas financeiras existentes.
2. **`applyBusinessMigrations(db)`**:
   - Inicializa `desconto_base_centavos` e `quantidade_base_desconto` apenas nos itens antigos onde estão `NULL`.
   - Congela o custo atual como estimativa (`custo_historico_estimado = 1`) apenas para vendas legadas onde `preco_custo_unitario IS NULL`, garantindo que alterações futuras de preço de custo nunca reescrevam relatórios passados.
3. **Função Customizada `NORM_TEXT` (`ensureSqliteNormText(db)`)**:
   - Registrada de forma idempotente tanto em `getDatabase()` quanto em `openDatabaseFile()` (`src/utils/search.js`), permitindo buscas SQLite bidirecionais insensíveis a acentos, caixa e espaçamento em produtos, clientes, relatórios e logs.

## 5. Requisitos das próximas migrações

O [[Plano de Correção do PDV]] reúne os requisitos para estornos e restituições, eventos de recebimento, custo histórico do estoque e vínculo com turnos. Cada migração deve preservar os registros originais e identificar dados legados com origem, custo ou confirmação de restituição desconhecidos. Os testes previstos incluem a reaplicação da migração e a conferência de totais e integridade em cópias isoladas.
