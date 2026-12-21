---
title: "01 - Escopo & Visão do Produto"
aliases:
  - Escopo do Projeto
  - Visão do Produto
tags:
  - moc
  - escopo
  - produto
versao: "1.6.0"
atualizado_em: "2026-12-08"
---

# 01 - Escopo & Visão do Produto

> [!info] Contexto Geral
> O **Dani Cristina Store • PDV & Gestão** (desenvolvido sob a arquitetura **Phystems**) é um sistema desktop nativo para Windows voltado à operação comercial offline de varejo (lojas de vestuário, boutiques, variedades, cosméticos e comércio em geral), unindo frente de caixa ágil, controle rigoroso de estoque e validade, gestão completa de crediário próprio e relatórios gerenciais conciliados em centavos.

---

## 1. Perfis de Acesso e Fronteiras de Permissão (RBAC)

O sistema opera com três níveis de autoridade estritamente isolados no backend (veja [[Segurança, Sessões & Permissões]]):

1. **Operador de Caixa (`CAIXA`)**:
   - **Permitido**: Realizar vendas no PDV, buscar produtos por nome/código de barras, consultar estoque disponível e validades, cadastrar/consultar clientes, registrar baixas de parcelas de crediário e visualizar o pulso comercial básico do dia (quantidade de vendas concluídas).
   - **Bloqueado (no UI e no IPC/Serviço)**: Preços de custo (`preco_custo` é removido das respostas JSON), margens de lucro, relatórios financeiros detalhados, exportação CSV gerencial, movimentação manual de estoque, edição/exclusão de produtos, edição de pedidos do crediário, estorno de vendas (exige senha de `ADMIN`), gestão de operadores e personalização visual.
2. **Administrador da Loja (`ADMIN`)**:
   - **Permitido**: Acesso integral aos módulos operacionais, financeiros e administrativos: Dashboard executivo completo, Estoque com métricas de custo e lucro projetado, criação/edição de produtos e categorias, promoções, edição transacional de pedidos do crediário, estorno de vendas, relatórios analíticos com exportação CSV, gestão de operadores e personalização visual da marca.
3. **Gerenciador Técnico Mestre (`MASTER` — `Ctrl + Shift + G`)**:
   - **Permitido**: Painel técnico independente com credencial própria (`master_credentials` na tabela `configuracoes`, separada dos operadores da loja). Gerencia Licença do Sistema, Rotinas de Backup Automático, Aplicação/Geração de Patches Incrementais (`.phypatch`) e Auditoria de Logs Forenses (`auditoria_logs` + `diagnostico.jsonl`).

---

## 2. Recursos entregues na versão 1.6.0

| Módulo | Funcionalidades Entregues e Validadas | Nota de Referência |
| :--- | :--- | :--- |
| **1. Dashboard Executivo** | Pulso comercial em tempo real (Faturamento Líquido, Bruto, Descontos, Ticket Médio, Método Líder), Radar de Atenção Imediata (3 cartões: Cobrança de Crediário no WhatsApp, Reposição de Estoque Crítico ≤ 2 un., e **Alerta de Validade ≤ 3 Meses**), Vitrine Top Sellers e Gráfico de Ritmo Semanal. | [[Relatórios Financeiros & Conciliação]] |
| **2. Frente de Caixa (PDV)** | Busca instantânea sem acentos (`NORM_TEXT`) por SKU/Código de barras ou nome (com aviso visual de validade próxima/vencida e badges promocionais), suporte a leitor óptico USB/HID, descontos automáticos de promoções e descontos manuais por item/total, acréscimo da loja e repasse de taxa de maquininha (por parcelas/valor de parcela), pagamento simples ou **Múltiplos Meios (`MULTIPLO`)**, cliente obrigatório para vendas parceladas ou a prazo no fluxo do PDV (`exigir_cliente_parcelado`), cálculo de troco e proteção contra duplo clique (idempotência). | [[PDV, Vendas & Pagamentos]] |
| **3. Estoque, Categorias & Validade** | Cadastro de produtos com código de barras/SKU personalizado, foto convertida para `WebP`, preço de custo, venda e parcelamento opcional a prazo (`parcelas_prazo` / `valor_parcela_prazo`), **Data de Validade (100% opcional)** com botão rápido de limpeza, **Banner e Filtro de Alertas de Vencimento em 3 Meses**, Modal de **Visão Geral do Estoque por Categoria** e Relatório Auditado de Fluxo de Estoque (Entradas/Saídas). | [[Estoque, Produtos & Validades]] |
| **4. Clientes & Crediário Próprio** | Cadastro de clientes com validação de CPF e busca sem acentos, geração automática de carnê/parcelas (incluindo `1x` para 30 dias), distribuição exata de centavos, **agrupamento de parcelas no mesmo vencimento** (baixa individual ou em lote `payParcelasBatch`), **recebimento avulso em cascata** (`receiveAvulsoPayment` com simulação em tempo real), central de lembretes de cobrança consolidada via WhatsApp e **Modal de Edição de Pedidos do Crediário** em 3 etapas fixas (Itens, Pagamentos, Revisão). | [[Clientes, Crediário & Edição de Pedidos]] |
| **5. Promoções & Campanhas** | Regras de desconto por Produto específico ou múltiplos IDs de Categoria (`PRODUTO` / `CATEGORIA`), em porcentagem (`%`) ou valor fixo (`R$`), com vigência local (`data_inicio` / `data_fim`), edição segura via IPC (`PUT /api/promocoes/:id`) e sincronização automática ao abrir PDV e Estoque. | [[Promoções & Descontos]] |
| **6. Relatórios & Conciliação** | Conciliação exata entre **Receita Líquida da Loja** e **Total Transacionado**, rateio proporcional de acréscimos da loja por item/categoria em centavos, CMV histórico congelado no ato da venda, detalhamento real de meios de pagamento (incluindo vendas mistas e parcelamentos de cartão), janelas inclusivas de período, busca sem acentos e exportação CSV sem truncamento. | [[Relatórios Financeiros & Conciliação]] |
| **7. Personalização Visual** | Customização de nome da loja, slogan, segmento, logotipo, imagem de fundo do login, sincronização dinâmica do ícone da janela/atalhos e paleta de cores com calibração automática de contraste **WCAG 2.1 AA/AAA**, 7 presets oficiais e extração automática de paleta a partir da logo. | [[Personalização Visual & Design System]] |
| **8. Gerenciador, Backups & Patches** | Backups `.pdvbackup` (banco + fotos WebP + manifesto) com restauração transacional segura, rollback automático e rotina automática compatível inclusive com sessões `CAIXA`; Logger Forense sanitizado com agrupamento de 10s e arquivo alternativo `diagnostico.jsonl`; instalador completo, **Patch Incremental** (`.exe` / `.phypatch`) e **Atualizações Online via GitHub Releases** (`UpdateService`) sem perda de dados ou personalização. | [[Gerenciador do Sistema, Backups & Diagnóstico]] • [[Sistema de Atualizações & Patches]] |

---

## 3. Fronteiras de Escopo, Periféricos e Roadmap Futuro

O [[Plano de Correção do PDV]] descreve as correções auditadas e a evolução proposta para o balcão, estoque e financeiro.

> [!warning] Items/Recursos Deliberadamente Desativados ou Fora do Escopo Atual
> Para evitar suposições incorretas durante manutenções futuras, observe o status exato dos itens abaixo:

1. **Impressão Térmica de Cupom (58mm / 80mm)**:
   - O layout de impressão térmica (`printSaleThermal` e `#thermalPrintArea` em `public/index.html`) encontra-se **deliberadamente comentado/inativo** no código atual. Não deve ser reativado sem solicitação explícita do usuário.
2. **Leitor de Código de Barras (USB / Sem Fio)**:
   - Leitores ópticos padrão USB HID (que emulam teclado e enviam `Enter` ao final do EAN) **já funcionam nativamente** nos campos de busca do PDV e de cadastro de produtos, sem exigir driver adicional.
3. **Integrações Futuras de Hardware / Fiscal (Roadmap potencial)**:
   - Importação em massa via XML de Nota Fiscal Eletrônica (NF-e).
   - Comunicação serial/USB direta com impressoras fiscais/não-fiscais (ESC/POS nativo) e integração TEF com maquininhas de cartão (Stone, PagBank, Mercado Pago Point, etc.).
   - *Nota sobre Atualizações*: Caso novas dependências NPM puras em JavaScript sejam adicionadas no futuro para esses recursos, o script de patch pode incluí-las; caso envolvam binários nativos C++ (`.node` / `.dll`), recomenda-se expandir a diretiva `[Files]` do `patch_installer.iss` ou distribuir via instalador completo (veja [[Sistema de Atualizações & Patches]]).

---

## 4. Garantias Inegociáveis do Projeto

- **Zero Perda de Dados em Atualizações**: Nenhuma atualização ou patch pode sobrescrever `pdv.db`, apagar usuários/senhas, remover fotos em `uploads/` ou resetar a personalização visual da loja.
- **Contagem Obrigatória de Versão (SemVer)**: Cada funcionalidade completamente implementada deve incrementar a versão sincronizadamente em `package.json`, `package-lock.json`, `installer.iss` e `patch_installer.iss` (veja [[Linha do Tempo de Versões]]).
- **Integridade Monetária em Centavos**: Jamais usar ponto flutuante puro para validar somas de pagamentos, rateios ou parcelamentos; utilizar sempre os utilitários de centavos inteiros em `src/utils/money.js` ([[ADR-001 - Aritmética Monetária em Centavos Inteiros]]).
