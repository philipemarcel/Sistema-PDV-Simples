---
title: "ADR-005 - Logger Forense Resiliente com Fallback JSONL"
aliases:
  - ADR-005
  - Logger Forense
tags:
  - adr
  - diagnostico
  - seguranca
status: "Aceito"
data: "2026-10-20"
---

# ADR-005: Logger Forense Resiliente com Fallback JSONL

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Gerenciador do Sistema, Backups & Diagnóstico]]

## Contexto
Quando ocorria falha de inicialização do banco SQLite ou erro durante sessão do Gerenciador Técnico (`usuario.id = 0`, inexistente na tabela `usuarios`), o registro de auditoria falhava silenciosamente por chave estrangeira ou indisponibilidade do banco. Além disso, objetos com referências circulares, `BigInt` ou chaves variadas de senha precisavam de tratamento seguro.

## Decisão
Implementar `src/services/diagnosticLogger.js` integrado a todos os 84 canais IPC e eventos globais do processo:
1. Sessões técnicas (`MASTER`) e eventos pré-login gravam `usuario_id = NULL` em `auditoria_logs` com identificação explícita do ator no JSON de detalhes.
2. Sanitização recursiva oculta qualquer chave ou padrão textual de credencial/token e omite PII/binários, suportando ciclos, `BigInt` e `Error.cause` até o teto de 32 KB.
3. Caso a escrita no SQLite falhe por qualquer motivo, o registro é persistido em `logs/diagnostico.jsonl` com rotação automática de 1 MB (até 3 arquivos históricos).

## Consequências
- **Positivas**: Rastreabilidade completa de falhas mesmo em cenários extremos de banco inacessível, sem vazamento de senhas/tokens e sem poluição por eventos repetidos (janela de deduplicação de 10s).
