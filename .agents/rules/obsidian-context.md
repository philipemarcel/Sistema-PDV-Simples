---
trigger: always_on
description: Regra estrita obrigatória de consulta e atualização do cofre Obsidian a cada modificação, registrando modificações, pendências e falhas/erros.
---

# Integração Obrigatória e Memória Persistente com Cofre Obsidian (`obsidian-vault/`)

Este projeto mantém um Cofre do Obsidian completo e estruturado em `obsidian-vault/` que atua como memória de longo prazo, índice cirúrgico da arquitetura e registro contínuo de modificações, pendências e falhas.

## Diretrizes Estritas para o Agente (Sem Exceções)

1. **Contextualização Prévia Obrigatória Antes de Ler ou Alterar Código**:
   - Antes de buscar arquivos extensos ou iniciar alterações, consulte:
     - `obsidian-vault/00 - Índice Mestre (MOC)/02 - Guia de Contexto Rápido para IA.md` (mapa de `src/services/*.js`, `public/js/*.js`, canais IPC e tabelas SQLite);
     - A nota do módulo correspondente em `obsidian-vault/02 - Módulos & Serviços/` (e em `01 - Arquitetura & Banco de Dados/`, se aplicável);
     - `obsidian-vault/03 - Histórico de Versões & Changelog/Registro de Modificações, Pendências e Falhas.md` para conhecer pendências e falhas ativas.

2. **Atualização Obrigatória do Cofre A CADA Modificação**:
   - Nenhuma tarefa que modifique código, configuração, banco de dados, testes, scripts ou documentação pode ser encerrada sem:
     1. **Registrar em `obsidian-vault/03 - Histórico de Versões & Changelog/Registro de Modificações, Pendências e Falhas.md`**:
        - **Modificações**: resumo do que mudou e arquivos modificados;
        - **Pendências**: itens em aberto / próximos passos (ou `Nenhuma pendência aberta`), atualizando pendências resolvidas;
        - **Falhas / Erros**: erros encontrados, testes falhando, bugs ou limitações com causa e status (`ABERTA`, `MITIGADA` ou `RESOLVIDA`), ou `Nenhuma falha aberta`, atualizando falhas resolvidas.
     2. **Atualizar as notas afetadas** em `obsidian-vault/01 - Arquitetura & Banco de Dados/` e `obsidian-vault/02 - Módulos & Serviços/` (atualizando `versao` e `atualizado_em` no frontmatter).
     3. **Quando houver nova funcionalidade ou correção estrutural com bump de versão**: incrementar sincronizadamente `package.json`, `package-lock.json`, `installer.iss` e `patch_installer.iss`, e registrar em `obsidian-vault/03 - Histórico de Versões & Changelog/Linha do Tempo de Versões.md` e `00 - Home & Mapa do Projeto.md`.
     4. **Executar `npm run obsidian:sync`** (`node scripts/sync_obsidian_vault.js`) para atualizar `obsidian-vault/00 - Índice Mestre (MOC)/99 - Status Automático do Repositório.md` e checar alinhamento de versão.
     5. **Reportar ao usuário na resposta final**: confirmar que o cofre foi atualizado e listar **Modificações**, **Pendências** e **Falhas/Erros** registrados.
