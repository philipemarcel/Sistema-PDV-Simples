---
title: "Arquitetura Electron & IPC"
aliases:
  - Arquitetura Electron
  - Canais IPC
tags:
  - arquitetura
  - electron
  - ipc
versao: "1.6.1"
atualizado_em: "2026-12-21"
---

# Arquitetura Electron & IPC

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Esquema SQLite & Migrações]] • [[Segurança, Sessões & Permissões]]

---

## 1. Modelo de Processos (Main vs Renderer)

O sistema adota uma arquitetura **Desktop Nativa Offline** sobre o **Electron 34.5.8**, eliminando qualquer dependência de servidor HTTP externo ou porta de rede local aberta:

```mermaid
flowchart LR
    UI["Renderer Process\n(public/index.html + css + js/*)"]
    Preload["Preload Bridge\n(preload.cjs)\nwindow.api.*"]
    Main["Main Process\n(main.js)\n94 Handlers IPC"]
    Services["Camada de Serviços\n(src/services/*.js)"]
    DB[("SQLite3 Nativo\n(pdv.db em modo WAL)")]
    Media["Protocolo Seguro\n(media://uploads/...)"]

    UI <-->|"ContextBridge"| Preload
    Preload <-->|"ipcRenderer.invoke"| Main
    Main <--> Services
    Services <--> DB
    UI -.->|"Carregamento de WebP"| Media
    Media --> Main
```

### Componentes Principais:
1. **Processo Principal (`main.js`)**:
   - Gerencia a janela principal sem bordas nativas (`frame: false`, `titleBarStyle: 'hidden'`).
   - Inicializa o banco SQLite e todos os 18 serviços de domínio antes de carregar a interface.
   - Registra o protocolo customizado `media://` restrito a diretórios de imagem autorizados (`uploads/` e `public/`), prevenindo ataques de *Path Traversal*.
   - Envolve todos os **94 canais IPC** em um interceptador comum de diagnóstico (`wrapIpcHandler`) que captura exceções síncronas e assíncronas, anexa metadados operacionais (módulo, ação, duração, sessão) e grava falhas no [[Gerenciador do Sistema, Backups & Diagnóstico|Logger Forense]].
2. **Ponte de Contexto (`preload.cjs`)**:
   - Opera com `contextIsolation: true` e `nodeIntegration: false`.
   - Expõe `window.api` contendo **94 chamadas IPC (`ipcRenderer.invoke`)** além de assinaturas de eventos (`onAutoBackupCompleted`, `onAppClosingStatus`, `onClosingBackupError`, `onWindowMaximizedChange`, `onIconUpdated`, `onOperationDiagnostic`, `onUpdateAvailable`, `onUpdateDownloadProgress`).
3. **Camada de Apresentação (`public/index.html`, `public/css/`, `public/js/`)**:
   - Single-Page Application (SPA) modularizada (desde a `v1.4.0`) em marcação (`public/index.html`), folhas de estilo (`public/css/theme.css`, `public/css/app.css`) e 19 módulos JS por domínio (`public/js/*.js`).
   - Possui o adaptador interno em `public/js/api.js` (`apiRequest` / `handleIpcRequest`) que traduz chamadas semânticas estilo REST (`/api/produtos`, `/api/vendas`, `PUT /api/promocoes/:id`, etc.) diretamente para as funções IPC de `window.api`.

---

## 2. Catálogo de Canais IPC por Domínio (94 Canais)

| Domínio | Exemplos de Canais IPC | Serviço Responsável |
| :--- | :--- | :--- |
| **Controle de Janela** | `window:minimize`, `window:maximize`, `window:close`, `window:isMaximized` | `main.js` (`BrowserWindow`) |
| **Autenticação & Usuários** | `auth:login`, `auth:logout`, `auth:me`, `usuarios:listar`, `usuarios:criar`, `usuarios:atualizar`, `usuarios:excluir` | `AuthService` / `SessionService` |
| **Produtos, Estoque & Validade** | `produtos:listar`, `produtos:buscarPorId`, `produtos:criar`, `produtos:atualizar`, `produtos:excluir`, `produtos:movimentarEstoque`, `produtos:metricasEstoque`, `produtos:visaoGeralEstoque`, `produtos:exportarCsv` | `ProductService` |
| **Categorias & Imagens** | `categorias:listar`, `categorias:criar`, `categorias:atualizar`, `categorias:excluir`, `upload:imagem` | `CategoryService` / `ImageService` |
| **Vendas & PDV** | `vendas:criar`, `vendas:listar`, `vendas:buscarPorId`, `vendas:estornar` | `SaleService` |
| **Clientes & Crediário** | `clientes:list`, `clientes:search`, `clientes:get-by-id`, `clientes:create`, `clientes:update`, `clientes:deactivate`, `clientes:historico`, `clientes:parcelas`, `clientes:crediario-pagamentos`, `parcelas:pagar`, `parcelas:pagar-lote`, `crediario:receber-avulso`, `parcelas:atualizar-vencidas`, `clientes:lembretes-vencimento`, `vendas:preparar-edicao`, `vendas:editar-pedido` | `ClientService` / `CreditOrderService` |
| **Relatórios & Fluxo** | `relatorios:vendas`, `relatorios:exportar-csv`, `relatorios:estoque-movimentacoes`, `relatorios:estoque-movimentacao-detalhe`, `relatorios:estoque-exportar-csv` | `ReportService` |
| **Promoções** | `promocoes:list`, `promocoes:get`, `promocoes:create`, `promocoes:update`, `promocoes:delete` | `PromotionService` |
| **Personalização Visual** | `customizacao:get-config`, `customizacao:save-config`, `customizacao:reset-default`, `customizacao:upload-logo`, `customizacao:upload-login-bg`, `customizacao:extrair-cores` (+ evento `customizacao:icon-updated`) | `CustomizationService` |
| **Gerenciador, Backups & Patches** | `gerenciador:login`, `gerenciador:update-senha`, `gerenciador:licenca:*`, `gerenciador:backup-rotina:*`, `gerenciador:logs:*`, `gerenciador:diagnostico:get`, `backup:*`, `patch:*`, `app:reiniciar` | `SystemManagerService` / `BackupService` / `PatchService` |
| **Atualizações Online (GitHub Releases)** | `update:check`, `update:download`, `update:apply`, `update:get-config`, `update:save-config` (+ eventos `update:available`, `update:download-progress`) | `UpdateService` |
