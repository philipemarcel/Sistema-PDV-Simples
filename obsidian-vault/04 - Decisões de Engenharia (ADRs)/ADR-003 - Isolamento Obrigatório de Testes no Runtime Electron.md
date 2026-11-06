---
title: "ADR-003 - Isolamento Obrigatório de Testes no Runtime Electron"
aliases:
  - ADR-003
  - Isolamento de Testes
tags:
  - adr
  - testes
  - arquitetura
status: "Aceito"
data: "2026-10-13"
---

# ADR-003: Isolamento Obrigatório de Testes no Runtime Electron

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Auditorias & Verificações de Integridade]]

## Contexto
O módulo nativo `better-sqlite3` é compilado para a ABI específica do Electron instalado (`electron ^34.5.8`). Além disso, rodar testes apontando para o diretório raiz poderia modificar o banco `pdv.db`, as configurações de tema ou a pasta `uploads/` real da loja.

## Decisão
1. O comando `npm test` executa `scripts/run_tests.cjs`, que cria um diretório temporário exclusivo no sistema operacional (`os.tmpdir()/pdv-tests-*`) e define `PDV_TEST_ROOT`.
2. O arquivo `tests/setup.mjs` é pré-carregado (`--import`) no binário do Electron com `ELECTRON_RUN_AS_NODE=1`, redirecionando `DB_PATH`, `UPLOAD_DIR` e `userData` para subpastas isoladas por processo dentro de `PDV_TEST_ROOT`.
3. Ao final da execução (`finally`), o diretório temporário é removido com segurança.

## Consequências
- **Positivas**: Compatibilidade 100% garantida com a ABI nativa do SQLite e certeza absoluta de que `npm test` jamais toca nos dados reais da loja.
