---
title: "Personalização Visual & Design System"
aliases:
  - Design System
  - Personalização Visual
  - Temas WCAG
tags:
  - modulo
  - design-system
  - ui-ux
versao: "1.6.0"
atualizado_em: "2026-12-07"
---

# Personalização Visual & Design System

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Sistema de Atualizações & Patches]]

---

## 1. Filosofia de Interface: "Sofisticação Funcional de Alta Precisão"

Documentação completa na raiz: `DESIGN_SYSTEM.md` e `DESIGN_BLUEPRINT.md`.
Serviço responsável: `src/services/customizationService.js` (e módulo frontend `public/js/customizer.js`).

### Os 5 Pilares Visuais:
1. **Janela Moderna (*Frameless*)**: Controles nativos integrados ao cabeçalho, sem barra de título padrão do Windows.
2. **Iconografia Vetorial Inline (*Zero Emojis*)**: Proibição estrita de emojis na interface operacional; uso exclusivo de SVGs inline com `stroke-width: 1.75px–2px` e `currentColor`.
3. **Hierarquia Tipográfica Tripla**:
   - **UI Operacional**: `Inter` / `Plus Jakarta Sans` para menus, rótulos e botões.
   - **Dados & Finanças (`.tabular-font`)**: `JetBrains Mono` com `font-variant-numeric: tabular-nums` para moedas (`R$`), estoques, códigos e datas (`DD/MM/AAAA`).
   - **Identidade da Marca**: Fonte display restrita exclusivamente ao nome/logotipo da loja.
4. **Contraste Matemático WCAG 2.1 AA/AAA**:
   - Toda cor primária escolhida pelo usuário ou extraída do logotipo passa por cálculo de luminância relativa W3C (`getContrastRatio`).
   - Se o contraste sobre fundo claro for $< 4.5:1$, o algoritmo escurece progressivamente a variável `--primary-rose-text` até atingir conformidade AA.
5. **Bento Grids & Hero Cards Reativos**:
   - Os Hero Cards (`--hero-card-bg`, `--hero-card-border`, `--hero-card-glow`) e a barra de rolagem (`--scrollbar-thumb`) derivam dinamicamente da matiz (`HSL`) do tema ativo.

---

## 2. Presets Oficiais & Extração de Cores de Logotipo

O `CustomizationService` oferece:
- **7 Paletas Oficiais**: *Phystems Tech Blue* (`#2563eb`), *Tech Minimalista* (`#0ea5e9`), *Boutique Rosé* (`#d1998c`), *Esmeralda Nobre* (`#10b981`), *Safira Corporativa* (`#3b82f6`), *Carvão & Âmbar* (`#d97706`) e *Ametista Real* (`#8b5cf6`).
- **Extração Automática por Imagem (`extractLogoColors`)**: Analisa os pixels da logo enviada via `sharp`, agrupa matizes dominantes descartando brancos/pretos de fundo e sugere paletas harmônicas completas.
- **Materialização e Blindagem de Tema (`materializeEffectiveSettings`)**: Garante que a identidade visual em uso (nome, slogan — inclusive vazio —, segmento, cores e caminhos de imagem) fique integralmente gravada na chave `theme_settings` da tabela `configuracoes`, protegida contra redefinições em atualizações (veja [[ADR-002 - Separação Física Código vs Dados e Preservação de Tema nos Patches]]).
- **Sincronização Dinâmica do Ícone do App (v1.5.0 & v1.5.2)**: Ao enviar nova logo ou restaurar padrão (`public/favicon_default.ico`), o `CustomizationService` e `main.js` sincronizam o ícone da janela/atalhos e notificam o renderer via evento `customizacao:icon-updated`.
