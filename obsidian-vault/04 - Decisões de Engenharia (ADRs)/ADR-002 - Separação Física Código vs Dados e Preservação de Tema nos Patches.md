---
title: "ADR-002 - Separação Física Código vs Dados e Preservação de Tema nos Patches"
aliases:
  - ADR-002
  - Preservação em Patches
tags:
  - adr
  - patches
  - deploy
status: "Aceito"
data: "2026-10-20"
---

# ADR-002: Separação Física Código vs Dados e Preservação de Tema nos Patches

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Sistema de Atualizações & Patches]] • [[Personalização Visual & Design System]]

## Contexto
O cliente precisa atualizar instalações existentes em outras máquinas através de instaladores leves de patch (`.exe` ou `.phypatch`) sem perder vendas, produtos, usuários/senhas nem a personalização visual da loja (inclusive quando a loja utilizava padrões de versões anteriores ou substituiu arquivos de imagem em `public/`).

## Decisão
1. **Isolamento de Dados e Usuários**: Nem `patch_installer.iss` nem `PatchService` incluem `pdv.db` ou `uploads/`. A função `seedUsers` só roda quando `SELECT COUNT(*) FROM usuarios === 0`.
2. **Materialização Pré-Instalação (`preserve_customization.cjs`)**: No hook `PrepareToInstall` do Inno Setup, o instalador executa um script no runtime Electron da instalação existente para ler o tema efetivo antigo, materializá-lo na tabela `configuracoes` (`theme_settings`) e gerar um snapshot completo do banco (`db.backup()` com `WAL`) antes de copiar qualquer arquivo novo.
3. **Preservação de Assets (`onlyifdoesntexist`)**: Imagens e fontes dentro de `public/` nunca são sobrescritas se já existirem na máquina de destino.

## Consequências
- **Positivas**: Atualizações de ~2 MB aplicáveis sobre qualquer versão anterior com garantia comprovada de zero perda de dados, senhas ou identidade visual.
