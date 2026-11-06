---
title: "ADR-007 - Atualizações Online Desacopladas via GitHub Releases"
aliases:
  - ADR-007
  - Atualizacoes Online
  - GitHub Releases
  - Auto Updater
tags:
  - adr
  - patches
  - atualizacao
  - github
status: "Aceito"
data: "2026-11-05"
---

# ADR-007: Atualizações Online Desacopladas via GitHub Releases

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Sistema de Atualizações & Patches]] • [[Linha do Tempo de Versões]]

## Contexto
O sistema possuía suporte a patches incrementais locais via arquivos `.phypatch` (arquivos compactados zip com manifesto `patch.json`), inspecionados e aplicados pelo operador mestre no painel do Gerenciador (`Ctrl + Shift + G`).
Contudo, para atualizar máquinas de clientes finais distribuídas em lojas físicas, o envio manual de arquivos via e-mail ou pendrive era suscetível a erros humanos e atrasos operacionais.
Fazia-se necessária uma rotina em que o software pudesse verificar automaticamente novas versões disponíveis no início do aplicativo, efetuar o download dos pacotes pela internet e aplicá-los de forma segura e atômica.

## Decisão
1. **Utilizar GitHub Releases como Servidor de Distribuição de Versões**:
   - Elimina a necessidade de manter uma infraestrutura de backend/servidor própria dedicada apenas para distribuição de binários.
   - Endpoint oficial de verificação: `https://api.github.com/repos/:owner/:repo/releases/latest`.
   - Repositório padrão: `philipemarcel/Sistema-PDV-Simples` (configurável no SQLite para permitir espelhos ou repositórios alternativos).
   - Suporte a Token Personalizado (PAT) para repositórios privados ou contingência de limites de IP (Rate Limits).
2. **Serviço Centralizado `UpdateService` (`src/services/updateService.js`)**:
   - `checkForUpdates()`: Compara a versão remota (`releaseData.tag_name`) com a versão local do `package.json` utilizando o algoritmo SemVer robusto (`parseSemver` e `compareVersions`).
   - Priorização inteligente de ativos (Assets):
     - **1ª Prioridade (`.phypatch`)**: Pacote ultra-leve de código e migrations SQL. Permite aplicação atômica em memória pelo `PatchService` com backup preventivo e sem necessidade de permissões de administrador no Windows.
     - **2ª Prioridade (`Patch_*.exe`)**: Patch executável Inno Setup para substituição externa silenciosa.
     - **3ª Prioridade (`Setup_*.exe`)**: Instalador completo offline.
   - `downloadUpdate()`: Realiza streaming com pipeline e `Transform`, emitindo relatórios de progresso em tempo real (`downloadedBytes`, `totalBytes`, `percent`) para a interface.
   - `applyDownloadedUpdate()`: Conecta-se diretamente ao `PatchService.applyPatch()` para patches `.phypatch`, garantindo transação no SQLite, rollback automático em caso de falha e backup em `backups/pre-patch-*`.
3. **Verificação Silenciosa e Resiliente no Início da Aplicação**:
   - Quando o Electron carrega (`did-finish-load`), um temporizador assíncrono de 3,5 segundos dispara a verificação sem travar ou retardar a inicialização do PDV.
   - Desabilitado em modo de testes (`AUTOMATED_TEST === '1'`) para garantir testes determinísticos e rápidos.
   - Em caso de falha de conexão (offline), a exceção é capturada silenciosamente sem interromper as operações do caixa.
   - Se houver atualização disponível, o evento IPC `update:available` abre um modal dedicado `#modalAtualizacaoOnline` e exibe aviso para o operador.

## Consequências
- **Positivas**:
  - Clientes e lojas físicas recebem atualizações contínuas de forma 100% online e automática.
  - O banco de dados SQLite, produtos, vendas, carnês e identidade visual permanecem 100% preservados e com backup automático preventivo antes da aplicação.
  - Zero custo de infraestrutura de servidor para hospedagem de updates.
- **Cuidados**:
  - Releases no GitHub devem seguir a convenção de tags SemVer (`vX.Y.Z`) e disponibilizar o arquivo `.phypatch` ou `.exe` correspondente como asset da release.
