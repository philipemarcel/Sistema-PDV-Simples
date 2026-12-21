---
title: "00 - Home & Mapa do Projeto"
aliases:
  - Home
  - MOC
  - Mapa do Projeto
tags:
  - moc
  - indice
  - pdv
versao: "1.6.1"
atualizado_em: "2026-12-21"
status: "Ativo"
---

# Dani Cristina Store • PDV & Gestão — Cofre de Conhecimento (Obsidian)

> [!abstract] Propósito deste Cofre (Memória Persistente Anti-Compactação)
> Este cofre Obsidian funciona como a **Fonte Única de Verdade (Single Source of Truth)** e memória semântica persistente do projeto **PDV & Gestão**. Ele foi estruturado com Mapas de Conteúdo (MOCs), `[[Wikilinks]]` e índices cirúrgicos de código para **eliminar perdas por compactação de contexto** e permitir que desenvolvedores e agentes de IA compreendam instantaneamente o que já foi implementado, as regras de negócio vigentes e o escopo completo do sistema.

---

## Navegação Central (Maps of Content)

### 00 • Visão Geral & Contexto Rápido
- [[01 - Escopo & Visão do Produto]] — Escopo funcional entregue, perfis de acesso (`ADMIN`, `CAIXA`, `MASTER`), garantias não-funcionais e roadmap de periféricos.
- [[02 - Guia de Contexto Rápido para IA]] — **Leitura Obrigatória para Agentes**: mapa enxuto de arquivos, serviços, canais IPC, tabelas SQLite e regras críticas para evitar leituras desnecessárias de código extenso.
- [[99 - Status Automático do Repositório]] — Telemetria viva do repositório (versão atual, contagem de serviços, tabelas SQLite, suítes de teste e artefatos de build), sincronizada via `npm run obsidian:sync`.

### 01 • Arquitetura, Banco de Dados & Segurança
- [[Arquitetura Electron & IPC]] — Processo Principal (`main.js`), Preload seguro (`preload.cjs`), 94 canais IPC, protocolo `media://` e frontend SPA modularizado (`public/index.html`, `public/css/` e 19 módulos em `public/js/`).
- [[Esquema SQLite & Migrações]] — Modelagem relacional completa (19 tabelas em modo WAL), chaves estrangeiras, índices estratégicos e pipeline de migrações idempotentes.
- [[Segurança, Sessões & Permissões]] — Autenticação JWT + sessão ativa, isolamento de custos para operadores `CAIXA`, prevenção de XSS e contenção de caminhos.

### 02 • Módulos de Negócio & Serviços
- [[PDV, Vendas & Pagamentos]] — Frente de caixa, aritmética em centavos inteiros, pagamentos mistos (`MULTIPLO`), separação entre taxa de cartão e acréscimo da loja, idempotência e estornos.
- [[Estoque, Produtos & Validades]] — Catálogo com conversão automática para WebP (`sharp`), movimentações auditadas, Visão Geral por Categoria, **Data de Validade opcional** e **Alertas Preventivos de 3 Meses**.
- [[Clientes, Crediário & Edição de Pedidos]] — Gestão de carnês/parcelas (incluindo `1x`), cobrança via WhatsApp, baixas parciais e o **Modal Transacional de Edição de Pedidos** (Itens, Pagamentos e Revisão).
- [[Relatórios Financeiros & Conciliação]] — Pulso comercial, DRE simplificado (Receita da Loja vs Total Transacionado), rateio proporcional de acréscimos em centavos, CMV histórico congelado e exportação CSV integral.
- [[Promoções & Descontos]] — Motor de promoções por produto/categoria, desconto manual limitado por linha e preservação de razão de desconto em centavos (`desconto_base_centavos`).
- [[Personalização Visual & Design System]] — Identidade *Sofisticação Funcional de Alta Precisão*, motor de contraste matemático WCAG 2.1 AA/AAA, 7 paletas oficiais, tipografia tabular e política *Zero Emojis*.
- [[Gerenciador do Sistema, Backups & Diagnóstico]] — Painel mestre (`Ctrl + Shift + G`), backups `.pdvbackup` com validação prévia em banco temporário, agendamento híbrido e Logger Forense com fallback `diagnostico.jsonl`.
- [[Sistema de Atualizações & Patches]] — Instalador completo, Patch Incremental (`.phypatch` e `.exe` via Inno Setup) e atualizações online via GitHub Releases (`UpdateService`), com materialização prévia de tema e preservação 100% garantida de dados, usuários e imagens.

### 03 • Histórico de Versões, Auditorias & Qualidade
- [[Plano de Correção do PDV]] — Pendências das funcionalidades atuais, novas implementações e integrações, e manutenção. Inclui sequência, dependências e critérios de aceite.
- [[Registro de Modificações, Pendências e Falhas]] — **Leitura e Atualização Obrigatória a Cada Modificação**: log contínuo de modificações, pendências em aberto e falhas/erros do sistema.
- [[Linha do Tempo de Versões]] — Registro cronológico de todas as versões (`v1.0.0` → `v1.6.1`), detalhando cada funcionalidade e correção entregue.
- [[Auditorias & Verificações de Integridade]] — Síntese das 5 auditorias técnicas profundas realizadas sobre o sistema e suas respectivas baterias de testes de regressão.

### 04 • Decisões de Engenharia (ADRs)
- [[ADR-001 - Aritmética Monetária em Centavos Inteiros]]
- [[ADR-002 - Separação Física Código vs Dados e Preservação de Tema nos Patches]]
- [[ADR-003 - Isolamento Obrigatório de Testes no Runtime Electron]]
- [[ADR-004 - Preservação de Custos e Descontos Históricos em Vendas]]
- [[ADR-005 - Logger Forense Resiliente com Fallback JSONL]]
- [[ADR-006 - Modularização do Frontend e Preservação de SPA no Electron]]
- [[ADR-007 - Atualizações Online Desacopladas via GitHub Releases]]

### 05 • Mapa Visual (Obsidian Canvas)
- [[Arquitetura_Sistema_PDV.canvas]] — Diagrama visual interativo conectando todas as camadas do sistema.

---

## Resumo da Stack Tecnológica

| Camada | Tecnologia | Papel no Sistema |
| :--- | :--- | :--- |
| **Runtime Desktop** | `Electron ^34.5.8` (Node 20.19 / Chromium) | Janela nativa *frameless*, isolamento de contexto (`contextIsolation: true`) e acesso ao sistema de arquivos local. |
| **Banco de Dados** | `better-sqlite3 ^11.8.1` (SQLite3 C++ Nativo) | Persistência transacional ACID offline em modo `WAL` (`journal_mode = WAL`) e `foreign_keys = ON`. |
| **Processamento de Mídia** | `sharp ^0.33.5` | Redimensionamento e conversão automática de fotos de produtos e logos para `WebP`. |
| **Segurança & Criptografia** | `bcryptjs ^2.4.3`, `jsonwebtoken ^9.0.2`, `crypto` | Hashes de senha de operadores/gerenciador, tokens de sessão e verificação `SHA-256` de patches. |
| **Empacotamento & Instalação** | `adm-zip ^0.6.1`, `Inno Setup 6` (`.iss`) | Geração de backups `.pdvbackup`, pacotes `.phypatch` e instaladores `.exe` para Windows x64. |
| **Testes Automatizados** | `node:test` + `Electron Headless Smoke` | 145 testes automatizados distribuídos em 29 arquivos rodando em bancos e perfis temporários isolados (`PDV_TEST_ROOT`). |
