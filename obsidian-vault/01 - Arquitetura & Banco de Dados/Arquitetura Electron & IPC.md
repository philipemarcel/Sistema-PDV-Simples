---
title: "Arquitetura Electron & IPC"
aliases:
  - Arquitetura Electron
  - Canais IPC
tags:
  - arquitetura
  - electron
  - ipc
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# Arquitetura Electron & IPC

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Esquema SQLite & Migrações]] • [[Segurança, Sessões & Permissões]]

---

## 1. Modelo de Processos (Main vs Renderer)

O sistema adota uma arquitetura **Desktop Nativa Offline** sobre o **Electron 34.5.8**, eliminando qualquer dependência de servidor HTTP externo ou porta de rede local aberta:

```mermaid
flowchart LR
    UI["Renderer Process\n(public/index.html)"]
    Preload["Preload Bridge\n(preload.cjs)\nwindow.api.*"]
    Main["Main Process\n(main.js)\n84 Handlers IPC"]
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
   - Inicializa o banco SQLite e todos os serviços de domínio antes de carregar a interface.
   - Registra o protocolo customizado `media://` restrito a diretórios de imagem autorizados (`uploads/` e `public/`), prevenindo ataques de *Path Traversal*.
   - Envolve todos os **84 canais IPC** em um interceptador comum de diagnóstico (`wrapIpcHandler`) que captura exceções síncronas e assíncronas, anexa metadados operacionais (módulo, ação, duração, sessão) e grava falhas no [[Gerenciador do Sistema, Backups & Diagnóstico|Logger Forense]].
2. **Ponte de Contexto (`preload.cjs`)**:
   - Opera com `contextIsolation: true` e `nodeIntegration: false`.
   - Expõe `window.api` contendo 84 métodos mapeados 1:1 para os canais `ipcMain.handle`.
3. **Camada de Apresentação (`public/index.html`)**:
   - Single-Page Application (SPA) modularizada em abas e modais.
   - Possui um adaptador interno (`apiRequest` / `handleIpcRequest`) que traduz chamadas semânticas estilo REST (`/api/produtos`, `/api/vendas`, etc.) diretamente para as funções IPC de `window.api`.

---

## 2. Catálogo de Canais IPC por Domínio (84 Canais)

| Domínio | Exemplos de Canais IPC | Serviço Responsável |
| :--- | :--- | :--- |
| **Controle de Janela** | `window:minimize`, `window:maximize`, `window:close`, `window:isMaximized` | `main.js` (`BrowserWindow`) |
| **Autenticação & Usuários** | `auth:login`, `auth:logout`, `auth:me`, `usuarios:listar`, `usuarios:criar`, `usuarios:atualizar`, `usuarios:excluir` | `AuthService` / `SessionService` |
| **Produtos, Estoque & Validade** | `produtos:listar`, `produtos:buscarPorId`, `produtos:criar`, `produtos:atualizar`, `produtos:excluir`, `produtos:movimentarEstoque`, `produtos:metricasEstoque`, `produtos:visaoGeralEstoque`, `produtos:exportarCsv` | `ProductService` |
| **Categorias & Imagens** | `categorias:listar`, `categorias:criar`, `categorias:atualizar`, `categorias:excluir`, `upload:imagem` | `CategoryService` / `ImageService` |
| **Vendas & PDV** | `vendas:criar`, `vendas:listar`, `vendas:buscarPorId`, `vendas:estornar` | `SaleService` |
| **Clientes & Crediário** | `clientes:listar`, `clientes:criar`, `clientes:atualizar`, `clientes:excluir`, `clientes:historico`, `clientes:pagarParcela`, `clientes:pagarMultiplasParcelas`, `clientes:lembretesVencimento`, `clientes:editarPedidoCrediario` | `ClientService` / `CreditOrderService` |
| **Relatórios & Fluxo** | `relatorios:vendas`, `relatorios:exportarVendasCsv`, `relatorios:movimentacoesEstoque`, `relatorios:detalheMovimentacaoEstoque`, `relatorios:exportarMovimentacoesCsv` | `ReportService` |
| **Promoções** | `promocoes:listar`, `promocoes:ativas`, `promocoes:criar`, `promocoes:atualizar`, `promocoes:alternarStatus`, `promocoes:excluir` | `PromotionService` |
| **Personalização Visual** | `personalizacao:obter`, `personalizacao:salvar`, `personalizacao:restaurarPadrao`, `personalizacao:gerarPaleta`, `personalizacao:extrairCoresLogo`, `personalizacao:uploadImagem` | `CustomizationService` |
| **Gerenciador, Backups & Patches** | `gerenciador:login`, `gerenciador:alterarSenha`, `gerenciador:licenca:*`, `gerenciador:backup:*`, `gerenciador:patch:*`, `gerenciador:logs:*`, `gerenciador:diagnostico` | `SystemManagerService` / `BackupService` / `PatchService` |
