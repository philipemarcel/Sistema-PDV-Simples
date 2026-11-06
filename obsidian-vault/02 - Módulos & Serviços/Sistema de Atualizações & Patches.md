---
title: "Sistema de Atualizações & Patches"
aliases:
  - Patches
  - Atualizações
  - Instalador
tags:
  - modulo
  - patches
  - deploy
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# Sistema de Atualizações & Patches

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[ADR-002 - Separação Física Código vs Dados e Preservação de Tema nos Patches]] • [[Linha do Tempo de Versões]]

---

## 1. Arquitetura Dual de Distribuição

O projeto possui dois mecanismos complementares para atualizar qualquer máquina instalada sem perder dados:

| Modalidade | Arquivo Gerado | Quando Utilizar | Tamanho Típico |
| :--- | :--- | :--- | :--- |
| **1. Instalador de Patch Incremental (`.exe`)** | `dist/Patch_Dani_Cristina_PDV_vX.Y.Z.exe` (`patch_installer.iss`) | Atualização rápida em máquinas que já possuem o PDV instalado (qualquer versão anterior). | **~1.5 MB a 3 MB** |
| **2. Pacote Interno `.phypatch`** | `dist/patches/Patch_DaniCristinaPDV_vX.Y.Z.phypatch` (`PatchService`) | Aplicado diretamente por dentro do sistema (Gerenciador → Aba Patches). | **~200 KB a 500 KB** |
| **3. Instalador Completo (`.exe`)** | `dist/Instalador_Dani_Cristina_PDV.exe` (`installer.iss`) | Primeira instalação em computador novo ou quando há atualização do binário do Electron/módulos C++. | **~110 MB** |

---

## 2. Garantias de Preservação em Atualizações (v1.2.1 & v1.2.4)

> [!important] Proteção Total de Dados, Usuários e Personalização Visual
> Tanto o `Patch_Dani_Cristina_PDV_vX.Y.Z.exe` quanto o `.phypatch` aplicam uma blindagem em 4 camadas antes de substituir qualquer linha de código:

1. **Banco de Dados e Usuários Intactos**:
   - O arquivo `pdv.db` e a pasta `uploads/` nunca são empacotados no patch.
   - A função `seedUsers` só cria usuários padrão se `COUNT(*) === 0`, portanto operadores, senhas e cargos jamais são resetados.
2. **Materialização Prévia da Identidade Visual (`scripts/preserve_customization.cjs`)**:
   - No evento `PrepareToInstall` do Inno Setup (antes de copiar os arquivos novos), o instalador executa `preserve_customization.cjs` usando o código da instalação existente.
   - Ele lê o tema efetivo que estava em uso na loja (incluindo nome, slogan vazio ou preenchido, segmento, cores e caminhos de imagens), materializa tudo no banco `pdv.db` e gera um backup preventivo completo (`db.backup()` incluindo o `WAL`).
   - Se a configuração existente estiver ilegível ou corrompida, a instalação do patch é **abortada preventivamente** antes de tocar nos arquivos.
3. **Preservação de Imagens e Fontes Existentes em `public/` (v1.2.4)**:
   - Arquivos de imagem (`.png`, `.jpg`, `.webp`, `.svg`, `.ico`) e fontes (`.woff2`, `.ttf`) em `public/` utilizam a flag `onlyifdoesntexist` no `patch_installer.iss` e proteção equivalente no `PatchService`.
   - Assim, se a loja substituiu um arquivo de logo ou fundo dentro de `public/`, o patch jamais sobrescreve a imagem existente (verificado por hash `SHA-256`).
4. **Verificação `SHA-256` e Rollback Transacional (`.phypatch`)**:
   - O `PatchService` confere a presença, tamanho e hash `SHA-256` de 100% dos arquivos declarados no `manifest.json` antes de iniciar a escrita.
   - Se ocorrer qualquer erro de escrita de código ou de migração SQL, todos os arquivos de código e a transação do banco são revertidos ao estado anterior.
