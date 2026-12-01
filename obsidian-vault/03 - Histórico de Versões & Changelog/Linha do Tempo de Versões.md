---
title: "Linha do Tempo de Versões"
aliases:
  - Changelog
  - Histórico de Versões
  - Versões
tags:
  - changelog
  - versao
  - historico
versao: "1.5.16"
atualizado_em: "2026-12-01"
---

# Linha do Tempo de Versões (Changelog Oficial)

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Auditorias & Verificações de Integridade]] • [[Sistema de Atualizações & Patches]]

> [!info] Política de Versionamento Semântico (SemVer)
> Toda funcionalidade completamente implementada ou correção estrutural incrementa a versão oficial nos arquivos `package.json`, `package-lock.json`, `installer.iss` e `patch_installer.iss`.

---

## Tabela Consolidada de Releases

| Versão | Data | Tipo | Testes Aprovados | Resumo das Entregas e Alterações |
| :--- | :--- | :--- | :---: | :--- |
| **`1.5.16`** | `01/12/2026` | `PATCH` | **120+** | **Correção da Edição de Promoções (`PUT /api/promocoes/:id`), Aplicação de Promoções por Categoria e Backup Automático no Perfil `CAIXA`**: Implementado o roteamento IPC `PUT /api/promocoes/:id` em `public/js/api.js` (que falhava com `Endpoint IPC não implementado`), unificado o parsing de datas de vigência em horário local e arredondamento em centavos entre `PromotionService` e `calculateItemPromoDiscount`, adicionado suporte a múltiplos IDs/trim em `CATEGORIA` e validação de intervalo de datas invertido, garantida sincronização automática de `fetchActivePromotions()` ao abrir Frente de Caixa e Estoque e exibidos badges/preços promocionais no catálogo do PDV e na tabela de produtos; também corrigido o listener `backup:auto-completed` (`public/js/backups.js` e `main.js`) para que backups automáticos periódicos rodem normalmente durante sessões de `CAIXA` (ou tela de login) sem disparar consultas IPC restritas a `ADMIN` (`backup:auto:status` / `backup:auto:listar`) e registrando `BACKUP_AUTO_CONCLUIDO` nos logs forenses. |
| **`1.5.0`** | `05/11/2026` | `MINOR` | **119** | **Sistema de Atualizações Online via GitHub Releases**: Implementação do `UpdateService` (`src/services/updateService.js`), consulta à API do GitHub (`releases/latest`), algoritmo SemVer resiliente (`parseSemver`, `compareVersions`), verificação silenciosa automática no startup do Electron, download com stream e rastreamento de progresso percentual, priorização de pacotes `.phypatch` com aplicação atômica via `PatchService` (ou instaladores `.exe`), modal `#modalAtualizacaoOnline`, painel de gerenciamento no Gerenciador Mestre (`Ctrl + Shift + G`) e suporte a tokens para repositórios privados. |
| **`1.4.0`** | `05/11/2026` | `MINOR` | **111** | **Refatoração e Modularização do Frontend (Separação de CSS, JS e HTML)**: Extração do monólito `public/index.html` (de 21.233 para 5.505 linhas, redução de 74% / -15.728 linhas). Criação do diretório `public/css/` com `theme.css` (tokens de design, variáveis, tipografia e scrollbar) e `app.css` (componentes, telas e modais). Criação do diretório `public/js/` com 17 módulos desacoplados por domínio (`icons.js`, `utils.js`, `api.js`, `window-controls.js`, `auth.js`, `navigation.js`, `dashboard.js`, `categories.js`, `stock-overview.js`, `products.js`, `promotions.js`, `users.js`, `pos.js`, `checkout.js`, `clients.js`, `reports.js`, `backups.js`, `customizer.js`, `manager.js`). Preservação integral do padrão Single Page Application (SPA), referências DOM, canais IPC, atalhos de teclado e 100% dos 111 testes automatizados. |
| **`1.3.1`** | `05/11/2026` | `PATCH` | **111** | **Refinamento do Checkout: Parcelas e Valor por Parcela Substituindo Acréscimo Manual**: Nos métodos a prazo (Cartão Crédito, PIX a Prazo, Crediário), os campos manuais de acréscimo foram substituídos por campos dinâmicos de **Quantidade de Parcelas** e **Valor de Cada Parcela (R$)**, recebendo os valores estabelecidos no produto; ao selecionar qualquer método a prazo, o sistema ajusta o valor das parcelas e calcula o acréscimo automaticamente; adição do botão direto de **Crediário** na grade de pagamentos. |
| **`1.3.0`** | `05/11/2026` | `MINOR` | **111** | **Valor de Parcelas a Prazo em Produtos & Classificação Automática de Acréscimos (Cartão vs Dinheiro/PIX)**: Campos opcionais `parcelas_prazo` e `valor_parcela_prazo` em `produtos` (ex.: à vista `R$ 200,00`, a prazo `4x de R$ 60,00` = `R$ 240,00`), cálculo automático de `preco_prazo_total` e `acrescimo_prazo_unitario`, banner inteligente no Checkout (`#checkoutPrazoAutoBanner`) e classificação automática de acréscimos entre **Cartão (`acrescimo_cartao`)** e **Dinheiro / PIX / Crediário (`acrescimo_loja`)**, incluindo rateio proporcional em pagamentos `MULTIPLO`. |
| **`1.2.5`** | `05/11/2026` | `PATCH / INFRA` | **109+** | **Integração com Cofre Obsidian & Memória Anti-Compactação**: Criação do cofre estruturado em `obsidian-vault/` (MOCs, Arquitetura, Módulos, ADRs, Canvas e Changelog), script automático `npm run obsidian:sync` (`scripts/sync_obsidian_vault.js`) e regras de contextualização para IA (`.agents/rules/obsidian-context.md`). |
| **`1.2.4`** | `20/10/2026` | `PATCH` | **108** | **Blindagem de Imagens e Fontes em Patches (`VERIFICACAO_PERSONALIZACAO_PATCH`)**: Uso de `onlyifdoesntexist` para imagens/fontes em `public\` no `patch_installer.iss` e proteção equivalente no `PatchService`, garantindo que logos e fundos existentes jamais sejam sobrescritos na atualização. |
| **`1.2.3`** | `20/10/2026` | `PATCH` | **107** | **Logger Forense Resiliente & Diagnóstico (`CORRECOES_LOGS`)**: Tratamento unificado nos 84 canais IPC, ator mestre com `usuario_id = NULL`, sanitização profunda de segredos/PII, tolerância a ciclos/`BigInt`, agrupamento de repetições em janelas de 10s, filtro e paginação de logs de crediário e arquivo alternativo `diagnostico.jsonl` com rotação de 1 MB. |
| **`1.2.2`** | `20/10/2026` | `PATCH` | **96** | **Instrumentação de Auditoria de Logs**: Preparação e bateria de 27 cenários controlados de diagnóstico sobre o `SystemManagerService`. |
| **`1.2.1`** | `20/10/2026` | `PATCH` | **96** | **Conciliação de Relatórios & Preservação de Personalização (`CORRECOES_RELATORIOS_E_PATCH`)**: Rateio proporcional determinístico de acréscimos da loja em centavos por item/categoria, consolidação real de meios de pagamento em vendas mistas, exportação CSV sem limite de 100 linhas, fuso local uniforme e script `preserve_customization.cjs` no `PrepareToInstall` do patch. |
| **`1.2.0`** | `20/10/2026` | `MINOR` | **82** | **Data de Validade Opcional em Produtos & Alertas de 3 Meses + Correções de Integridade**: Coluna opcional `data_validade` em `produtos`, botão rápido `Limpar`, cálculo de status (`VENCIDO`, `VENCENDO_3M`, `EM_DIA`, `SEM_VALIDADE`), card no Radar do Dashboard, banner e filtro na aba Estoque; escape XSS universal, bloqueio de custos no fluxo de estoque para `CAIXA` e preservação de `desconto_base_centavos`. |
| **`1.1.1`** | `13/10/2026` | `PATCH` | **74** | **Refinamento do Modal de Edição de Pedido do Crediário**: Padronização visual ao Design System, remoção de botões redundantes, dimensões fixas (`920px × 680px`) nas 3 etapas (`Itens`, `Pagamentos`, `Revisão`), geração de instalador de patch e documentação `DESIGN_SYSTEM.md` + `DESIGN_BLUEPRINT.md`. |
| **`1.1.0`** | `07/10/2026` – `13/10/2026` | `MINOR` | **63** | **Sistema de Atualizações via Patches (`.phypatch` e `.exe`), Edição Transacional de Crediário e Pacote de 6 Etapas de Integridade**: Implementação do `PatchService`, `CreditOrderService`, Visão Geral do Estoque por Categoria, Relatório de Fluxo de Estoque, Gerenciador do Sistema (`Ctrl + Shift + G`), Hero Cards dinâmicos e correção integral dos 30 itens de `ANALISE_PROJETO.md`. |
| **`1.0.0`** | `Set/2026` | `MAJOR` | — | **Lançamento Inicial da Arquitetura Desktop Electron + SQLite**: PDV offline, cadastro de produtos com fotos WebP, categorias, clientes, crediário básico, promoções, relatórios iniciais e personalização de cores WCAG. |
