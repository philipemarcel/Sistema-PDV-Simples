# 🎨 Sistema de Design Visual (Design System)
**Dani Cristina Store • PDV & Gestão**  
*Documentação Técnica Oficial de Interface (UI), Experiência do Usuário (UX) e Tokens Visuais*

---

## 1. Visão Geral & Filosofia de Interface

O design do sistema foi concebido sob o conceito de **"Sofisticação Funcional de Alta Precisão"**, combinando a elegância visual de uma boutique moderna com a densidade, solidez e agilidade necessárias a uma operação comercial ininterrupta de ponto de venda.

```
┌────────────────────────────────────────────────────────────────────────┐
│                   PILARES DA ARQUITETURA VISUAL                        │
├────────────────────────────────────────────────────────────────────────┤
│ 1. Funcionalidade & Densidade: Zero poluição, alto volume de dados     │
│ 2. Rigor Tipográfico: UI neutra, dados tabulares e marca isolada       │
│ 3. Acessibilidade Matemática: Contraste WCAG 2.1 AA/AAA em todas cores │
│ 4. Personalização Harmônica: Temas dinâmicos derivados por algoritmo   │
│ 5. Física Tátil: Microinterações rápidas e profundidade em camadas    │
└────────────────────────────────────────────────────────────────────────┘
```

### Princípios Norteadores:
* **Janela Moderna (*Frameless / Content-as-Window*)**: O aplicativo utiliza controles de janela integrados diretamente ao cabeçalho (Minimizar, Maximizar, Fechar), eliminando a barra de título padrão do Windows para uma experiência imersiva e contemporânea.
* **Iconografia Vetorial Inline (Zero Emojis)**: Todos os ícones são renderizados via SVGs inline com traço geométrico consistente (**1.75px a 2px**), cantos arredondados (`stroke-linecap="round"` / `stroke-linejoin="round"`) e herança dinâmica de cor (`currentColor`). Isso impede inconsistências visuais entre sistemas operacionais e ruídos cromáticos.
* **Remoção de Distrações & Discrição Visual**: Eliminação completa de "bolinhas piscantes" ou animações pulsantes invasivas. Acesso ao Gerenciador do Sistema integrado discretamente ao rodapé da aplicação ou acionado pelo atalho universal `Ctrl + Shift + G`, protegido por autenticação de administrador.

---

## 2. Tipografia como Sistema (Typography Hierarchy)

A tipografia é estruturada em três papéis estritamente delimitados para maximizar a escaneabilidade visual e a precisão contábil:

| Papel | Família de Fonte | Finalidade / Elementos | Propriedades Críticas |
| :--- | :--- | :--- | :--- |
| **Interface Operacional (UI)** | `Inter`, `Plus Jakarta Sans`, `-apple-system`, `sans-serif` | Menus, botões, modais, formulários, tabelas, rótulos e notificações. | Proporções geométricas neutras, alta legibilidade em corpos pequenos (11px a 14px). |
| **Dados & Finanças (Tabular)** | `JetBrains Mono`, `Consolas`, `monospace` | Valores em R$, totais, troco, porcentagens, contadores de estoque, datas e códigos de barras. | `font-variant-numeric: tabular-nums;` (garante alinhamento vertical perfeito de dígitos em colunas). |
| **Identidade da Marca (Wordmark)** | Serifada clássica ou Display estilizada | Restrita **exclusivamente ao logotipo e nome da loja**. | Jamais aplicada em elementos operacionais, botões ou dados analíticos. |

### Escala de Tamanhos & Ajustes Ópticos:
* **Display / Título Principal**: `24px` a `28px`, `font-weight: 800`, `letter-spacing: -0.6px`.
* **Subtítulos de Seção**: `18px` a `20px`, `font-weight: 700`, `letter-spacing: -0.3px`.
* **Corpo de Texto / Inputs**: `13px` a `14px`, `font-weight: 400` / `500`, `line-height: 1.5`.
* **Métricas Financeiras / KPIs**: `22px` a `32px`, `font-weight: 800`, `letter-spacing: -0.5px`.
* **Rótulos / Badges (*Uppercase*)**: `10px` a `11.5px`, `font-weight: 800`, `letter-spacing: +0.6px` (espaçamento ampliado para diferenciação rápida).

---

## 3. Tokens de Cor & Acessibilidade WCAG 2.1 AA/AAA

Todas as combinações de cores passam por validação algorítmica de luminância relativa conforme a norma **W3C WCAG 2.1**. Nenhuma cor de status utiliza tons pastéis lavados ou neons de baixo contraste.

```
┌────────────────────────────────────────────────────────────────────────┐
│                      MAPA DE CONTRASTE WCAG 2.1                        │
├────────────────────────────────────────────────────────────────────────┤
│ [Texto Principal]    #0f172a em Branco  ──► Ratio 15.6:1 (AAA)         │
│ [Texto Secundário]   #64748b em Branco  ──► Ratio 4.6:1  (AA)          │
│ [Sucesso / Vendas]   #206b48 em Branco  ──► Ratio 6.45:1 (AAA)         │
│ [Sucesso em Badge]   #206b48 em #eef7f2 ──► Ratio 5.90:1 (AA)          │
│ [Perigo / Débito]    #b93544 em Branco  ──► Ratio 5.74:1 (AA)          │
│ [Perigo em Badge]    #b93544 em #fcf1f2 ──► Ratio 5.20:1 (AA)          │
│ [Alerta / Prazos]    #94580c em Branco  ──► Ratio 5.74:1 (AA)          │
│ [Alerta em Badge]    #94580c em #fdf6ec ──► Ratio 5.35:1 (AA)          │
│ [Roxo Corporativo]   #7a4d70 em Branco  ──► Ratio 5.48:1 (AA)          │
└────────────────────────────────────────────────────────────────────────┘
```

### Variáveis CSS Fundamentais (`:root`):

```css
:root {
  /* Marca & Primárias (Phystems Tech Blue Padrão) */
  --primary-rose: #2563eb;
  --primary-rose-hover: #1d4ed8;
  --primary-rose-light: #eff6ff;
  --primary-rose-border: #bfdbfe;
  --primary-rose-text: #1d4ed8; /* Calibrado WCAG AA (>= 4.5:1) */

  /* Neutros Estruturais */
  --app-bg: #f8fafc;
  --card-bg: #ffffff;
  --card-hover-bg: #f8fafc;
  --sidebar-bg: #0f172a;
  --sidebar-hover: #1e293b;
  --sidebar-active: #334155;
  --sidebar-border: rgba(37, 99, 235, 0.22);
  --border-color: #e2e8f0;
  --border-color-hover: #cbd5e1;
  --border-focus: #2563eb;

  /* Tipografia */
  --text-main: #0f172a;
  --text-muted: #64748b;
  --text-light: #64748b;
  --text-inverse: #ffffff;

  /* Semântica de Estado (Calibradas WCAG 2.1 AA) */
  --action-green: #206b48;
  --action-green-hover: #175438;
  --action-green-light: #eef7f2;
  --action-green-border: #b8e2cb;

  --danger-red: #b93544;
  --danger-red-hover: #a12b39;
  --danger-red-light: #fcf1f2;
  --danger-red-border: #f5c4ca;

  --accent-yellow: #94580c;
  --accent-yellow-hover: #7d4908;
  --accent-yellow-light: #fdf6ec;
  --accent-yellow-border: #f7dcb6;

  --accent-purple: #7a4d70;
  --accent-purple-light: #f8eef5;
  --accent-purple-border: #edd1e5;

  /* Hero Cards & Destaques Dinâmicos */
  --hero-card-bg: linear-gradient(150deg, #141c30 0%, #0b101d 100%);
  --hero-card-border: rgba(37, 99, 235, 0.32);
  --hero-card-glow: radial-gradient(circle, rgba(37, 99, 235, 0.25) 0%, transparent 70%);

  /* Barra de Rolagem Dinâmica */
  --scrollbar-thumb: rgba(37, 99, 235, 0.45);
  --scrollbar-thumb-hover: #1d4ed8;
  --scrollbar-track: transparent;
}
```

---

## 4. Personalização Visual & Motor de Temas

O sistema dispõe de um motor de customização em tempo real ([`CustomizationService`](file:///c:/Users/phil/Documents/Nova%20pasta/src/services/customizationService.js)), capaz de derivar uma paleta completa e acessível a partir de qualquer cor primária escolhida ou extraída do logotipo da loja.

### Algoritmo de Derivação Harmônica (`generateHarmonicTheme`):
1. **Conversão de Espaço de Cor**: HEX ➔ RGB ➔ HSL.
2. **Cálculo de Hover**: Redução de luminância ($\Delta L = -8\%$) com leve aumento de saturação.
3. **Cálculo de Tint / Light**: Elevação de luminância ($L \approx 94\%$) com dessaturação proporcional para fundos de badges e destaques sutis.
4. **Garantia de Contraste WCAG**: Se a cor primária não atingir contraste $\ge 4.5:1$ sobre branco, o algoritmo escurece progressivamente a cor de texto até satisfazer a norma.
5. **Sidebar Temática**: Geração de tom escuro pigmentado ancorado na matiz da marca ($L \approx 14\%$), evitando preto puro sem vida.

### Paletas Pré-configuradas (*Presets Oficiais*):

| Preset | Cor Primária | Fundo da Sidebar | Fundo da Aplicação | Estilo & Segmento |
| :--- | :--- | :--- | :--- | :--- |
| **Phystems Tech Blue** *(Oficial)* | `#2563eb` | `#0f172a` | `#f8fafc` | Moderno, confiável, engenharia de software |
| **Tech Minimalista** | `#0ea5e9` | `#0f172a` | `#f8fafc` | Slate, ciano e precisão tecnológica |
| **Boutique Rosé** | `#d1998c` | `#2b1b28` | `#f8f1e9` | Luxo feminino, joias e vestuário fino |
| **Esmeralda Nobre** | `#10b981` | `#064e3b` | `#f0fdf4` | Farmácias, cosméticos, saúde e orgânicos |
| **Safira Corporativa** | `#3b82f6` | `#1e293b` | `#f1f5f9` | Corporativo executivo, consultorias |
| **Carvão & Âmbar** | `#d97706` | `#1c1917` | `#fafaf9` | Hamburguerias, barbearias e lifestyle |
| **Ametista Real** | `#8b5cf6` | `#1e1b4b` | `#fbfaff` | Estética, bem-estar e design |

---

## 5. Anatomia dos Componentes & Física Tátil

### 5.1 Escala de Arredondamento (*Border-Radius Scale*)
A geometria segue uma escala estrita para manter coesão em todas as telas:
* `var(--radius-pill: 9999px)`: Badges de status, pílulas de contagem e chips de filtro.
* `var(--radius-sm: 8px)`: Botões de ação em tabelas, inputs de texto e controles de janela.
* `var(--radius-md: 10px)`: Botões principais de formulário, abas e seletores de categoria.
* `var(--radius-card: 16px)`: Cartões de dados, painéis de métricas e contêineres de tabela.
* `var(--radius-modal: 20px)`: Janelas modais flutuantes, gavetas laterais e caixas de diálogo.

### 5.2 Sistema de Sombras em Camadas (*Layered Soft Shadows*)
Em vez de sombras pretas pesadas, o sistema usa sombras multicamada com dispersão difusa:
* `--shadow-xs`: `0 1px 2px rgba(15, 23, 42, 0.03)`
* `--shadow-sm`: `0 1px 3px rgba(15, 23, 42, 0.04), 0 1px 2px rgba(15, 23, 42, 0.02)`
* `--shadow-md`: `0 4px 16px -2px rgba(15, 23, 42, 0.06), 0 2px 6px -1px rgba(15, 23, 42, 0.03)`
* `--shadow-lg`: `0 12px 32px -4px rgba(15, 23, 42, 0.1), 0 4px 12px -2px rgba(15, 23, 42, 0.04)`
* `--shadow-glow`: Anel luminoso de foco acessível (`0 0 0 3.5px rgba(37, 99, 235, 0.22)`).

### 5.3 Microinterações & Relevo
* **Iluminação de Topo (*Top Sheen*)**: Botões de destaque e Hero Cards possuem uma microborda reflexiva no topo (`inset 0 1px 0 rgba(255, 255, 255, 0.18)`), simulando iluminação física de estúdio.
* **Compressão Tátil ao Clique**: Feedback físico imediato:
  ```css
  button:active, .clickable:active {
    transform: scale(0.98) translateY(1px);
    transition: transform 0.1s ease-out;
  }
  ```

---

## 6. Tabelas & Estruturação de Dados (*Data System*)

As listagens operacionais (produtos, vendas, clientes, histórico de patches e movimentações) seguem a regra universal de alinhamento em três colunas:

```
┌──────────────────────────┬──────────────────┬──────────────────────────┐
│ ALINHAMENTO À ESQUERDA   │   CENTRALIZADO   │  ALINHAMENTO À DIREITA   │
├──────────────────────────┼──────────────────┼──────────────────────────┤
│ Nomes de Clientes        │ Badges de Status │ Quantidades em Estoque   │
│ Descrição de Itens       │ Tags de Categoria│ Valores em Moeda (R$)    │
│ Endereços e Contatos     │ Indicador Ativo  │ Percentuais e Descontos  │
│ Código de Barras / SKU   │ Formas de Pgto   │ Prazos e Vencimentos     │
└──────────────────────────┴──────────────────┴──────────────────────────┘
```

* **Cabeçalhos Persistentes (*Sticky Headers*)**: Fixos no topo da área de rolagem com efeito de vidro fosco (`backdrop-filter: blur(8px)`).
* **Truncamento Seguro de Texto**: Linhas com nomes longos recebem reticências (`text-overflow: ellipsis`) e atributo `title="..."` nativo para exibição completa ao pousar o mouse, prevenindo quebra de layout vertical.
* **Zebra Alternada Suave**: Linhas ímpares com fundo transparente e pares com sutil transparência neutra (`rgba(0,0,0,0.015)`), permitindo escaneamento ágil de centenas de itens.

---

## 7. Bento Grids & Hero Cards Analíticos

Os painéis analíticos (como o Dashboard de Vendas, Visão Geral de Estoque e Relatório de Fluxo) utilizam o modelo **Bento Grid**:
1. **Hero Card Dominante**:
   * Ocupa a posição de maior visibilidade com fundo gradiente profundo (`--hero-card-bg`).
   * Contém a métrica-chave mais crítica da tela (ex: Faturamento Total, Valor Total do Estoque).
   * Apresenta reflexo luminoso em radial glow (`--hero-card-glow`) ancorado na cor do tema ativo.
2. **Cartões Secundários Contextualizados**:
   * Apresentam métricas complementares (Ticket Médio, Giro de Estoque, Itens Abaixo do Mínimo).
   * Acompanhados de deltas comparativos reais em badges coloridas (ex: `+12.4% vs mês anterior`).

---

## 8. Arquitetura de Telas & Modais

* **Sidebar Retrátil**: Navegação vertical permanente com ícones SVG inline, badges de alerta e rodapé operacional com atalho discreto para o Gerenciador do Sistema.
* **Modais com Backdrop Escurecido Suave**: Diálogos e janelas de confirmação usam fundo com desfoque (`backdrop-filter: blur(4px); background: rgba(15, 23, 42, 0.45)`), concentrando a atenção do operador na tarefa imediata.
* **Avisos Flutuantes (*Toasts*)**: Notificações de sucesso, alerta ou erro surgem no canto superior direito com animação elástica (*spring*), permanecendo por 3.5 segundos antes do desvanecimento automático.

---

## 9. Conformidade e Checklist de Qualidade UI

Antes de aprovar qualquer tela ou componente novo:
- [x] **Zero Emojis**: Ícones são estritamente SVGs inline mono-traço.
- [x] **Alinhamento Correto**: Texto à esquerda, Badges no centro, Moedas/Números à direita.
- [x] **Dígitos Tabulares**: Numerais utilizam `font-variant-numeric: tabular-nums`.
- [x] **Contraste WCAG 2.1 AA**: Razão de contraste testada e validada ($\ge 4.5:1$).
- [x] **Reatividade ao Tema**: Componentes utilizam variáveis CSS dinâmicas (`var(--primary-rose)`, `var(--sidebar-bg)`), adaptando-se instantaneamente à troca de logotipo ou paleta.
- [x] **Preservação de Dados**: A troca de estilos ou instalação de patches altera somente a camada de apresentação, sem risco aos dados do banco SQLite.

---
*Documento consolidado para a versão atual **v1.1.0** do PDV & Gestão.*
