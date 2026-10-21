# 📐 Blueprint de Design Visual (Framework Reutilizável)
**Guia Agnóstico de Interface (UI/UX) para Aplicação em Qualquer Software**

> Este guia contém exclusivamente a **arquitetura estética e conceitual** do sistema. Ele é 100% desvinculado de regras de negócio, podendo ser aplicado diretamente em CRMs, ERPs, Dashboards Analíticos, Aplicativos de Saúde, Finanças ou qualquer outra plataforma moderna.

---

## 1. O Conceito Central: "Pigmented Modern Dark + Crisp Canvas"

O segredo visual que torna a interface sofisticada e agradável de usar durante horas é o contraste harmonioso entre duas atmosferas:
1. **Navegação Escura Pigmentada (*Brand-Tinted Dark*)**: A barra lateral de menu não usa preto puro (`#000000`) nem cinza genérico. Ela usa um tom ultraescuro que herda sutilmente a matiz (*hue*) da cor da sua marca.
2. **Área de Conteúdo Branca & Nítida (*Crisp Light Canvas*)**: Onde o usuário trabalha, os fundos são brancos ou neutros claríssimos com bordas de 1px hiperfinas (*hairlines*), transmitindo precisão cirúrgica e clareza.
3. **Ponto Focal Dramático (*Hero Card*)**: Cada tela principal possui um cartão dominante escuro com reflexo luminoso radial (*radial glow*) que destaca a métrica ou status mais importante.

```
┌────────────────────────────────────────────────────────────────────────┐
│                      ESTRUTURA VISUAL DO APP                           │
├───────────────────┬────────────────────────────────────────────────────┤
│   SIDEBAR ESCURA  │  CABEÇALHO INTEGRADO (Controles de Janela)         │
│   PIGMENTADA      ├────────────────────────────────────────────────────┤
│   (14% de luz)    │  HERO CARD (Escuro com Glow da cor da Marca)       │
│                   ├──────────────────┬─────────────────────────────────┤
│   • Ícones SVG    │  CARTÃO BRANCO   │  CARTÃO BRANCO                  │
│   • Traço 1.75px  │  (Borda 1px)     │  (Borda 1px)                    │
│   • Zero Emojis   ├──────────────────┴─────────────────────────────────┤
│                   │  TABELA DE ALTA DENSIDADE (Dígitos Tabulares)      │
└───────────────────┴────────────────────────────────────────────────────┘
```

---

## 2. A Fórmula das Cores: Gere o Tema Inteiro com Apenas 1 Cor

Para aplicar esse design em qualquer programa com a sua identidade visual, você só precisa escolher **uma única cor primária (HEX)**. Todo o restante é derivado matematicamente:

| Papel Visual | Como Calcular a partir da sua Cor Base | Exemplo (Azul `#2563eb`) | Exemplo (Vinho `#9e2a2b`) |
| :--- | :--- | :--- | :--- |
| **Cor Primária** | Sua cor de marca escolhida | `#2563eb` | `#9e2a2b` |
| **Hover** | Escureça 8% mantendo a saturação | `#1d4ed8` | `#7a1f20` |
| **Light / Tint** | Deixe 94% clara e reduza a saturação (para badges e chips) | `#eff6ff` | `#fdf2f2` |
| **Texto da Marca** | Garanta que passe no teste WCAG ($\ge 4.5:1$ de contraste contra branco) | `#1d4ed8` | `#9e2a2b` |
| **Sidebar Escura** | Use a mesma matiz da marca com apenas 12% a 14% de luminosidade | `#0f172a` | `#1c0d0e` |
| **Fundo da Aplicação** | Branco com toque de 98% de luminosidade da matiz | `#f8fafc` | `#faf8f8` |

---

## 3. Cores Semânticas Calibradas (Acessibilidade WCAG 2.1)

Em softwares corporativos, nunca use verde-limão, vermelho fluorescente ou amarelo apagado. Use tons "jóia" (profundos e elegantes), que oferecem leitura perfeita tanto sobre cartões brancos quanto sobre suas respectivas badges claras:

```css
/* Sucesso / Concluído / Positivo */
--action-green:        #206b48; /* Ratio 6.45:1 contra branco */
--action-green-light:  #eef7f2; /* Fundo suave da badge */
--action-green-border: #b8e2cb;

/* Perigo / Cancelado / Crítico */
--danger-red:          #b93544; /* Ratio 5.74:1 contra branco */
--danger-red-light:    #fcf1f2;
--danger-red-border:   #f5c4ca;

/* Atenção / Pendente / Alerta */
--accent-yellow:        #94580c; /* Ratio 5.74:1 contra branco */
--accent-yellow-light:  #fdf6ec;
--accent-yellow-border: #f7dcb6;

/* Especial / Neutro Nobre */
--accent-purple:        #7a4d70; /* Ratio 5.48:1 contra branco */
--accent-purple-light:  #f8eef5;
--accent-purple-border: #edd1e5;
```

---

## 4. O Sistema de 3 Fontes (Typography Triad)

Nunca misture fontes aleatoriamente. Defina 3 papéis funcionais estritos:

1. **Fonte da Interface Operacional**: `Inter` ou `Plus Jakarta Sans`
   * *Onde usar*: 95% do programa (menus, botões, modais, formulários, tabelas).
   * *Por quê*: É neutra, geométrica e possui máxima legibilidade em tamanhos pequenos (11px a 13px).
2. **Fonte de Números e Dados**: `JetBrains Mono` ou qualquer `monospace`
   * *Onde usar*: Todos os números, valores monetários, datas, horas, códigos, CPFs/CNPJs e contadores.
   * *Regra de Ouro*: Use sempre `font-variant-numeric: tabular-nums;`. Isso garante que o número `1` ocupe exatamente a mesma largura do número `8`, alinhando colunas perfeitamente.
3. **Fonte da Marca**: Serifada ou Display exclusiva
   * *Onde usar*: **Exclusivamente no logotipo ou nome da empresa**.
   * *Regra de Ouro*: Jamais deixe essa fonte vazar para botões ou tabelas do sistema.

---

## 5. A Geometria dos Cantos (Escala de Border-Radius)

A harmonia visual de um app vem da consistência nos cantos arredondados:

* `9999px (Pílula Total)`: **Apenas para Badges e Chips** (ex: `Ativo`, `Pendente`, `v1.1.0`).
* `8px (Pequeno)`: Inputs de formulário, botões secundários, ícones de janela e paginação.
* `10px (Médio)`: Botões de ação principal (*Call to Action*).
* `16px (Grande)`: Cartões de dados (*Cards*), contêineres de gráficos e tabelas.
* `20px (Extra Grande)`: Janelas flutuantes (*Modais*) e gavetas de menu.

---

## 6. O "Segredo" do Toque Físico Sofisticado (Microinterações)

O que faz o usuário sentir que o software é de "luxo" e alta tecnologia são pequenos detalhes imperceptíveis à primeira vista:

### A. A Microiluminação de Topo (*Top Sheen*)
Em botões primários e cartões escuros, adicione uma borda interna semitransparente de 1px simulando uma luz de estúdio batendo no topo do elemento:
```css
box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 2px 6px rgba(0, 0, 0, 0.08);
```

### B. A Compressão Tátil ao Clicar
Ao clicar em qualquer botão ou linha interativa, o elemento deve encolher sutilmente, simulando um botão físico de hardware:
```css
.btn:active, .card-clicavel:active {
  transform: scale(0.98) translateY(1px);
  transition: transform 0.08s ease-out;
}
```

### C. Foco com Halo Luminoso (Zero contornos pretos feios)
Ao focar com Tab ou clicar em um campo de texto, substitua o outline padrão do navegador por um anel luminoso colorido suave:
```css
input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3.5px rgba(37, 99, 235, 0.2); /* 20% de opacidade da sua cor */
}
```

---

## 7. A Regra Universal de Exibição de Dados (Tabelas e Listas)

Para que qualquer tabela de qualquer programa pareça desenvolvida por uma equipe sênior de design de produtos, siga sempre este alinhamento rígido:

```
┌──────────────────────────┬──────────────────┬──────────────────────────┐
│ ALINHAMENTO À ESQUERDA   │   CENTRALIZADO   │  ALINHAMENTO À DIREITA   │
├──────────────────────────┼──────────────────┼──────────────────────────┤
│ Nomes, Textos, Títulos   │ Badges de Status │ Todos os Números         │
│ Descrições e E-mails     │ Tags de Tipo     │ Valores Monetários (R$)  │
│ Categorias e SKUs        │ Indicadores On/Off│ Prazos, Datas e Horas   │
└──────────────────────────┴──────────────────┴──────────────────────────┘
```

---

## 8. Bloco de CSS Pronto para Copiar e Colar (Template Base)

Para iniciar seu novo projeto com esse mesmo visual, basta colar este bloco no seu arquivo CSS principal:

```css
:root {
  /* 1. Escolha a sua cor de marca aqui: */
  --primary: #2563eb;
  --primary-hover: #1d4ed8;
  --primary-light: #eff6ff;
  --primary-text: #1d4ed8;

  /* 2. Cores da Estrutura: */
  --sidebar-bg: #0f172a;       /* Escuro pigmentado */
  --sidebar-hover: #1e293b;
  --app-bg: #f8fafc;           /* Fundo da tela */
  --card-bg: #ffffff;          /* Fundo dos cartões */
  --border-color: #e2e8f0;     /* Linha divisória de 1px */
  --text-main: #0f172a;        /* Texto de leitura */
  --text-muted: #64748b;       /* Legendas e dicas */

  /* 3. Cores Semânticas de Alta Acessibilidade: */
  --success: #206b48;
  --success-bg: #eef7f2;
  --danger: #b93544;
  --danger-bg: #fcf1f2;
  --warning: #94580c;
  --warning-bg: #fdf6ec;

  /* 4. Escala de Arredondamento: */
  --radius-sm: 8px;
  --radius-md: 10px;
  --radius-card: 16px;
  --radius-modal: 20px;
  --radius-pill: 9999px;

  /* 5. Sombras em Camadas: */
  --shadow-card: 0 4px 16px -2px rgba(15, 23, 42, 0.05), 0 1px 3px rgba(15, 23, 42, 0.03);
  --shadow-modal: 0 24px 48px -12px rgba(15, 23, 42, 0.25);
}

/* Tipografia Base */
body {
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  background-color: var(--app-bg);
  color: var(--text-main);
  margin: 0;
}

/* Alinhamento de Dígitos */
.num, .valor, .data {
  font-family: 'JetBrains Mono', monospace;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

/* Cartão Padrão */
.card {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-card);
  padding: 20px;
}

/* Hero Card Dominante */
.hero-card {
  background: linear-gradient(150deg, #141c30 0%, #0b101d 100%);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: var(--radius-card);
  color: #ffffff;
  padding: 24px;
  position: relative;
  overflow: hidden;
}
.hero-card::after {
  content: '';
  position: absolute;
  top: -50px;
  right: -50px;
  width: 180px;
  height: 180px;
  background: radial-gradient(circle, var(--primary) 0%, transparent 70%);
  opacity: 0.35;
  pointer-events: none;
}
```

---

## 9. Resumo para Levar para Outros Projetos

1. **Sidebar Escura com Pigmento** + **Área de Conteúdo Branca com Linhas Finas**.
2. **1 Hero Card Escuro** com iluminação suave (*radial glow*) no topo para focar o olhar.
3. **Apenas 1 cor primária necessária**: o resto é calculado automaticamente.
4. **Zero Emojis**: apenas ícones vetoriais de linha única (1.75px) herdando a cor.
5. **Números com largura fixa** (`tabular-nums`) e alinhados à direita.
6. **Microinterações físicas**: afundamento sutil ao clicar e chanfro reflexivo no topo dos botões.
