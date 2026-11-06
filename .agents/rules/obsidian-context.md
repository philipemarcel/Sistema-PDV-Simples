# Integração de Memória Persistente com Cofre Obsidian (Anti-Compactação de Contexto)

Este projeto mantém um Cofre do Obsidian completo e estruturado em `obsidian-vault/` que atua como memória de longo prazo e índice cirúrgico da arquitetura.

## Diretrizes Obrigatórias para o Agente

1. **Contextualização Rápida Antes de Ler Arquivos Extensos**:
   - Antes de fazer buscas amplas ou ler grandes blocos de `public/index.html` (>20.000 linhas), consulte primeiro `obsidian-vault/00 - Índice Mestre (MOC)/02 - Guia de Contexto Rápido para IA.md` para localizar exatamente o serviço (`src/services/*.js`), a tabela SQLite e a faixa de linhas em `public/index.html`.
   - Para entender as regras de negócio de um domínio (PDV, Estoque/Validade, Crediário/Edição de Pedidos, Relatórios, Temas WCAG, Backups/Logs ou Patches), leia a nota correspondente em `obsidian-vault/02 - Módulos & Serviços/`.

2. **Manutenção Contínua do Cofre e Contagem de Versão**:
   - Sempre que uma nova funcionalidade ou correção estrutural for completamente implementada:
     1. Incremente a versão do sistema (`package.json`, `package-lock.json`, `installer.iss`, `patch_installer.iss`).
     2. Atualize a nota do módulo correspondente em `obsidian-vault/02 - Módulos & Serviços/` e registre a versão em `obsidian-vault/03 - Histórico de Versões & Changelog/Linha do Tempo de Versões.md`.
     3. Execute `npm run obsidian:sync` (`node scripts/sync_obsidian_vault.js`) para atualizar a telemetria automática em `obsidian-vault/00 - Índice Mestre (MOC)/99 - Status Automático do Repositório.md`.
