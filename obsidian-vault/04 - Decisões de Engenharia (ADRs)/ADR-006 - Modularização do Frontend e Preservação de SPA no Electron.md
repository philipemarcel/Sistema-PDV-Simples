---
title: "ADR-006 - Modularização do Frontend e Preservação de SPA no Electron"
aliases:
  - ADR-006
  - Modularizacao Frontend
  - Frontend Modular
tags:
  - adr
  - frontend
  - arquitetura
  - refatoracao
status: "Aceito"
data: "2026-11-05"
---

# ADR-006: Modularização do Frontend e Preservação de SPA no Electron

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Arquitetura Electron & IPC]] • [[Linha do Tempo de Versões]]

## Contexto
O arquivo `public/index.html` havia crescido até atingir mais de 21.200 linhas (~960 KB), agregando todo o CSS (`<style>` de 5.400 linhas), marcação HTML (5.450 linhas) e código JavaScript (`<script>` de 10.350 linhas).
Essa concentração excessiva:
1. Elevava o consumo de contexto dos agentes e desenvolvedores durante a análise de código.
2. Aumentava o risco de colisões em edições contíguas.
3. Dificultava a manutenção de módulos independentes (como POS, Crediário, Relatórios e Gerenciador).
4. Surgiu a dúvida se a aplicação deveria ser dividida em múltiplas páginas HTML independentes (`login.html`, `pos.html`, etc.) ou manter-se como Single Page Application (SPA).

## Decisão
1. **Preservar a Arquitetura SPA (Single Page Application)**:
   - Dividir o Electron em múltiplas páginas HTML destruiria o runtime state da janela a cada transição (descarregando carrinho `posCart`, token de autenticação em memória, canais e listeners IPC), além de provocar piscadas visuais brancas e latência perceptível no desktop.
   - O aplicativo permanece como SPA dentro de `public/index.html`.
2. **Separação Completa do CSS em `public/css/`**:
   - `public/css/theme.css`: Design system, variáveis `:root`, paletas WCAG, estilos de moldura de janela, ícones vetoriais e animações.
   - `public/css/app.css`: Telas, bento grids, layout, componentes, tabelas, modais, formulários, alertas e regras de impressão.
3. **Modularização do JavaScript em `public/js/`**:
   - Criação de 17 módulos desacoplados por responsabilidade de domínio:
     - `icons.js`: Mapa SVG `AppIcons` e despachantes de ações seguras.
     - `utils.js`: Notificações flutuantes (`showToast`), validação Bootstrap 5, diálogos e formatadores.
     - `api.js`: Camada de abstração IPC e comunicação de API.
     - `window-controls.js`: Controles da janela borderless nativa.
     - `auth.js`: Ciclo de vida de sessão, login, logout e bootstrap inicial.
     - `navigation.js`: Navegação em abas, cabeçalhos dinâmicos e indicador deslizante.
     - `dashboard.js`: Pulso comercial, cards bento e gráficos analíticos.
     - `categories.js`: Cache e gestão de categorias.
     - `stock-overview.js`: Panorama completo de estoque por categoria e filtros rápidos de validade.
     - `products.js`: Catálogo de produtos, modal de cadastro e edição de produtos.
     - `promotions.js`: Gestão de regras promocionais e descontos.
     - `users.js`: Gestão de operadores, troca de senha e modo administrador.
     - `pos.js`: Frente de caixa, carrinho reativo, cálculo de totais e parcelamentos a prazo.
     - `checkout.js`: Modal de checkout, cálculo em tempo real de troco e acréscimos, seleção de clientes e encerramento.
     - `clients.js`: Cadastro de clientes, consulta e baixa de parcelas de crediário e lembretes de cobrança.
     - `reports.js`: DRE executivo, vendas por período, drill-downs e relatório de movimentações de estoque.
     - `backups.js`: Rotinas de backup manual, rotinas automáticas periódicas e fechamento seguro.
     - `customizer.js`: Personalização visual de marca, paleta de cores, upload de logotipo e contraste WCAG.
     - `manager.js`: Gerenciador do sistema master (`Ctrl + Shift + G`), diagnósticos forenses e controle de patches.
4. **Compatibilidade Transparente com Patches e Instaladores**:
   - Os arquivos `installer.iss` e `patch_installer.iss` já contêm a flag `recursesubdirs` no diretório `public\*`, garantindo empacotamento e entrega automáticos dos novos diretórios `public/css/` e `public/js/`.

## Consequências
- **Positivas**:
  - `public/index.html` reduzido de 21.233 para 5.505 linhas (-74% / -15.728 linhas).
  - Análise cirúrgica e imediata de cada recurso sem precisar carregar todo o front-end.
  - Zero quebra de contratos: 100% dos 111 testes automatizados continuam passando sem modificação de testes.
  - Compatibilidade garantida com atualizações de patches incrementais.
