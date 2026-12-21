# Regras Estritas do Projeto — Cofre Obsidian (`obsidian-vault/`)

Este repositório mantém um Cofre do Obsidian estruturado em `obsidian-vault/` que atua como **Fonte Única de Verdade (Single Source of Truth)** e memória persistente da arquitetura, modificações, pendências e falhas do sistema.

> **REGRA ESTRITA E OBRIGATÓRIA (SEM EXCEÇÕES):**
> Nenhuma tarefa que modifique código, configuração, banco de dados, testes, scripts de build ou documentação pode ser encerrada sem consultar e atualizar o cofre `obsidian-vault/`.

---

## 1. Consulta Obrigatória ANTES de Alterar o Código

1. Leia `obsidian-vault/00 - Índice Mestre (MOC)/02 - Guia de Contexto Rápido para IA.md` para localizar exatamente o serviço (`src/services/*.js`), módulo frontend (`public/js/*.js`), canal IPC (`preload.cjs` / `main.js`) e tabela SQLite.
2. Leia a nota do módulo correspondente em `obsidian-vault/02 - Módulos & Serviços/` (e em `01 - Arquitetura & Banco de Dados/`, se aplicável) para respeitar regras de negócio e decisões vigentes.
3. Consulte `obsidian-vault/03 - Histórico de Versões & Changelog/Registro de Modificações, Pendências e Falhas.md` para verificar pendências abertas e falhas/erros ativos relacionados à área.

---

## 2. Atualização Obrigatória A CADA Modificação

Ao concluir **qualquer** modificação no projeto, execute obrigatoriamente todos os passos abaixo antes da resposta final:

1. **Atualizar `obsidian-vault/03 - Histórico de Versões & Changelog/Registro de Modificações, Pendências e Falhas.md`**, registrando explicitamente os 3 blocos:
   - **Modificações**: resumo objetivo do que foi alterado e lista de arquivos modificados.
   - **Pendências**: o que ficou pendente ou como próximo passo (ou declarar explicitamente `Nenhuma pendência aberta`), atualizando o status de pendências anteriores resolvidas.
   - **Falhas / Erros**: qualquer erro encontrado, teste falhando, bug conhecido ou limitação — com causa e status (`ABERTA`, `MITIGADA` ou `RESOLVIDA`) — ou declarar explicitamente `Nenhuma falha aberta`, atualizando também falhas anteriores resolvidas.
2. **Atualizar as notas afetadas** em `obsidian-vault/01 - Arquitetura & Banco de Dados/` e/ou `obsidian-vault/02 - Módulos & Serviços/` (incluindo `versao` e `atualizado_em` no frontmatter YAML).
3. **Sincronizar Versão (quando houver nova funcionalidade ou correção estrutural)**:
   - Incrementar a versão sincronizadamente em `package.json`, `package-lock.json`, `installer.iss` e `patch_installer.iss`.
   - Atualizar `obsidian-vault/03 - Histórico de Versões & Changelog/Linha do Tempo de Versões.md` e `obsidian-vault/00 - Índice Mestre (MOC)/00 - Home & Mapa do Projeto.md`.
4. **Executar `npm run obsidian:sync`** (`node scripts/sync_obsidian_vault.js`) para atualizar `obsidian-vault/00 - Índice Mestre (MOC)/99 - Status Automático do Repositório.md` e validar a sincronia de versão.
5. **Informar explicitamente na resposta final ao usuário** a confirmação da atualização do cofre e os itens registrados em **Modificações**, **Pendências** e **Falhas/Erros**.
