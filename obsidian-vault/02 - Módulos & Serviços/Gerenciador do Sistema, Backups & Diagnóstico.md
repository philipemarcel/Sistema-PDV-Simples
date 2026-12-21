---
title: "Gerenciador do Sistema, Backups & Diagnóstico"
aliases:
  - Gerenciador do Sistema
  - Backups
  - Logs Forenses
tags:
  - modulo
  - backup
  - diagnostico
  - seguranca
versao: "1.6.0"
atualizado_em: "2026-12-08"
---

# Gerenciador do Sistema, Backups & Diagnóstico

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[ADR-005 - Logger Forense Resiliente com Fallback JSONL]] • [[Sistema de Atualizações & Patches]]

---

## 1. Acesso Técnico Mestre (`SystemManagerService`)

Arquivos principais: `src/services/systemManagerService.js`, `src/services/diagnosticLogger.js`, `src/services/backupService.js` e `src/services/backupScheduler.js`.

- Acionado discretamente pelo rodapé da sidebar ou pelo atalho global `Ctrl + Shift + G`.
- Utiliza credencial própria (`master_credentials` na tabela `configuracoes`), completamente isolada da tabela `usuarios` da loja.
- Emite token JWT exclusivo de escopo `MASTER` e grava logs com `usuario_id = NULL` e metadado explícito do ator técnico (evitando violação de chave estrangeira).

---

## 2. Sistema de Backups e Agendamento (`BackupService` & `BackupScheduler`)

- **Formato `.pdvbackup`**: Arquivo compactado contendo snapshot consistente do SQLite (`db.backup()` incluindo transações do `WAL`), pasta `uploads/` com todas as imagens WebP e arquivo `manifest.json` com versão, data e estatísticas de registros.
- **Restauração Transacional com Rollback Automático (`restoreBackup`)**:
  1. Extrai e valida o arquivo `.pdvbackup` e seu `manifest.json`.
  2. Abre o banco restaurado em área temporária (`openDatabaseFile`), aplica migrações e executa `PRAGMA integrity_check` e `PRAGMA foreign_key_check` **antes** de tocar no banco ativo.
  3. Cria cópia de segurança do estado atual (banco + imagens).
  4. Caso ocorra qualquer falha durante a substituição do banco ou das imagens, restaura automaticamente o estado anterior sem perda de dados.
- **Rotina Automática e Retenção Segura (compatível com `CAIXA` — v1.5.16)**:
  - Executa backups pelo intervalo configurado em horas (`intervalo_horas`), no horário diário programado (`horario_diario`) e ao fechar o aplicativo (`backup_ao_fechar`).
  - O listener `backup:auto-completed` em `public/js/backups.js` e `main.js` garante que backups automáticos periódicos rodem normalmente em sessões `CAIXA` ou na tela de login sem disparar consultas IPC restritas a `ADMIN` (`backup:auto:status` / `backup:auto:listar`), registrando `BACKUP_AUTO_CONCLUIDO` nos logs forenses.
  - A rotação de arquivos antigos (`max_arquivos_retencao`) verifica o padrão de nome e o manifesto interno do sistema, **jamais apagando arquivos `.zip` particulares** que estejam na mesma pasta.

---

## 3. Logger Forense e Diagnóstico Resiliente (`DiagnosticLogger` — v1.2.3+)

- **Cobertura dos 92 Canais IPC e Erros de Interface**: Captura exceções de serviços, erros tratados com `console.error`, rejeições de promessa (`unhandledrejection`), falhas de inicialização e quedas do processo renderer (`render-process-gone`).
- **Sanitização Profunda de Segredos e PII**: Oculta qualquer variação de chaves de senha/token (`senha`, `senhaAdminAtual`, `senha_hash`, `access_token`, `authorization`), tokens em mensagens de erro (incluindo tokens GitHub Fine-grained e Classic) e dados pessoais/binários.
- **Tolerância a Ciclos e Limite de 32 KB**: Serializa com segurança referências circulares, `BigInt`, `Error.cause` encadeados e trunca listas extensas explicitamente.
- **Agrupamento de Repetições (Janela de 10s)**: Eventos idênticos na mesma sessão dentro de 10 segundos são consolidados em um único registro com contador de ocorrências.
- **Arquivo Alternativo `diagnostico.jsonl`**: Quando o SQLite está inacessível ou bloqueado, o evento é gravado em `logs/diagnostico.jsonl` (com rotação automática de 1 MB em até 3 arquivos históricos).

## 4. Ensaio de recuperação planejado

O item M02 do [[Plano de Correção do PDV]] prevê restaurar uma cópia externa em outra instalação Windows e conferir banco, imagens, usuários, configuração e tema.
