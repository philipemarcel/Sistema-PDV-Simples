-- ===================================================
-- SCHEMA DO SISTEMA PDV - SQLITE
-- Integridade referencial ativada e modo WAL configurado
-- ===================================================

PRAGMA foreign_keys = ON;

-- 1. TABELA DE USUÁRIOS
CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    cargo TEXT NOT NULL CHECK (cargo IN ('ADMIN', 'CAIXA')),
    ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. TABELA DE CATEGORIAS
CREATE TABLE IF NOT EXISTS categorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL UNIQUE,
    descricao TEXT,
    ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. TABELA DE PRODUTOS
CREATE TABLE IF NOT EXISTS produtos (
    id TEXT PRIMARY KEY, -- Código de barras (EAN) ou SKU fornecido
    nome TEXT NOT NULL,
    categoria_id INTEGER NOT NULL,
    quantidade_estoque INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_estoque >= 0),
    preco_custo REAL NOT NULL DEFAULT 0.0 CHECK (preco_custo >= 0),
    preco_venda REAL NOT NULL CHECK (preco_venda >= 0),
    parcelas_prazo INTEGER CHECK (parcelas_prazo IS NULL OR parcelas_prazo >= 1),
    valor_parcela_prazo REAL CHECK (valor_parcela_prazo IS NULL OR valor_parcela_prazo >= 0),
    imagem_path TEXT,
    data_validade TEXT,
    ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_produtos_validade ON produtos(data_validade);

-- 4. HISTÓRICO DE MOVIMENTAÇÕES DE ESTOQUE
CREATE TABLE IF NOT EXISTS movimentacoes_estoque (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    produto_id TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('ENTRADA_MANUAL', 'SAIDA_MANUAL', 'VENDA', 'ESTORNO')),
    quantidade INTEGER NOT NULL,
    quantidade_anterior INTEGER NOT NULL,
    quantidade_nova INTEGER NOT NULL,
    motivo TEXT,
    usuario_id INTEGER,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (produto_id) REFERENCES produtos(id) ON DELETE CASCADE,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

-- 5. TABELA DE VENDAS
CREATE TABLE IF NOT EXISTS vendas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    operador_nome TEXT,
    total_bruto REAL NOT NULL CHECK (total_bruto >= 0),
    total_desconto REAL NOT NULL DEFAULT 0.0 CHECK (total_desconto >= 0),
    total_acrescimo REAL NOT NULL DEFAULT 0.0 CHECK (total_acrescimo >= 0),
    acrescimo_cartao REAL NOT NULL DEFAULT 0.0 CHECK (acrescimo_cartao >= 0),
    acrescimo_loja REAL NOT NULL DEFAULT 0.0 CHECK (acrescimo_loja >= 0),
    total_liquido REAL NOT NULL CHECK (total_liquido >= 0),
    forma_pagamento TEXT NOT NULL CHECK (forma_pagamento IN ('DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'MULTIPLO', 'CREDITO_LOJA')),
    parcelas INTEGER NOT NULL DEFAULT 1 CHECK (parcelas >= 1),
    cliente_id INTEGER,
    status TEXT NOT NULL DEFAULT 'CONCLUIDA' CHECK (status IN ('CONCLUIDA', 'CANCELADA', 'ESTORNADA')),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
);

-- 6. ITENS DA VENDA
CREATE TABLE IF NOT EXISTS itens_venda (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venda_id INTEGER NOT NULL,
    produto_id TEXT NOT NULL,
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    preco_unitario REAL NOT NULL CHECK (preco_unitario >= 0),
    preco_custo_unitario REAL CHECK (preco_custo_unitario >= 0),
    custo_historico_estimado INTEGER NOT NULL DEFAULT 0 CHECK (custo_historico_estimado IN (0, 1)),
    desconto_aplicado REAL NOT NULL DEFAULT 0.0 CHECK (desconto_aplicado >= 0),
    desconto_base_centavos INTEGER CHECK (desconto_base_centavos >= 0),
    quantidade_base_desconto INTEGER CHECK (quantidade_base_desconto > 0),
    subtotal REAL NOT NULL CHECK (subtotal >= 0),
    FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE CASCADE,
    FOREIGN KEY (produto_id) REFERENCES produtos(id) ON DELETE RESTRICT
);

-- 7. REEMBOLSOS E DEVOLUÇÕES
CREATE TABLE IF NOT EXISTS devolucoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venda_id INTEGER NOT NULL UNIQUE,
    usuario_admin_id INTEGER,
    motivo TEXT NOT NULL,
    valor_estornado REAL NOT NULL CHECK (valor_estornado >= 0),
    valor_divida_cancelada REAL NOT NULL DEFAULT 0.0 CHECK (valor_divida_cancelada >= 0),
    valor_a_restituir REAL NOT NULL DEFAULT 0.0 CHECK (valor_a_restituir >= 0),
    valor_restituido REAL NOT NULL DEFAULT 0.0 CHECK (valor_restituido >= 0),
    status_restituicao TEXT NOT NULL DEFAULT 'DESCONHECIDA' CHECK (status_restituicao IN ('NAO_APLICAVEL', 'PENDENTE', 'PARCIAL', 'CONCLUIDA', 'DESCONHECIDA')),
    origem TEXT NOT NULL DEFAULT 'HISTORICO_VENDAS',
    composicao_json TEXT,
    idempotency_key TEXT,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE RESTRICT,
    FOREIGN KEY (usuario_admin_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

-- 7.1. CONFIRMAÇÕES DE RESTITUIÇÃO FINANCEIRA DE ESTORNOS
CREATE TABLE IF NOT EXISTS devolucao_restituicoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    devolucao_id INTEGER NOT NULL,
    venda_id INTEGER NOT NULL,
    cliente_id INTEGER,
    usuario_admin_id INTEGER,
    valor REAL NOT NULL CHECK (valor > 0),
    forma_restituicao TEXT NOT NULL CHECK (forma_restituicao IN ('DINHEIRO', 'PIX', 'CARTAO_ESTORNO', 'TRANSFERENCIA')),
    referencia TEXT,
    observacao TEXT,
    idempotency_key TEXT UNIQUE,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (devolucao_id) REFERENCES devolucoes(id) ON DELETE RESTRICT,
    FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE RESTRICT,
    FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL,
    FOREIGN KEY (usuario_admin_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

-- 8. REGRAS DE PROMOÇÕES / DESCONTOS
CREATE TABLE IF NOT EXISTS promocoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    tipo_alvo TEXT NOT NULL CHECK (tipo_alvo IN ('PRODUTO', 'CATEGORIA')),
    alvo_id TEXT NOT NULL,
    tipo_desconto TEXT NOT NULL CHECK (tipo_desconto IN ('PORCENTAGEM', 'VALOR_FIXO')),
    valor_desconto REAL NOT NULL CHECK (valor_desconto > 0),
    data_inicio DATETIME,
    data_fim DATETIME,
    ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 9. CLIENTES (Cadastro para Crediário e Histórico de Compras)
CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    apelido TEXT,
    cpf TEXT UNIQUE,
    telefone TEXT,
    endereco TEXT,
    ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 10. DETALHAMENTO DE PAGAMENTOS POR VENDA (Suporte a múltiplos métodos)
CREATE TABLE IF NOT EXISTS venda_pagamentos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venda_id INTEGER NOT NULL,
    forma_pagamento TEXT NOT NULL CHECK (forma_pagamento IN ('DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'CREDITO_LOJA')),
    valor REAL NOT NULL CHECK (valor > 0),
    parcelas INTEGER NOT NULL DEFAULT 1,
    a_prazo INTEGER CHECK (a_prazo IN (0, 1)),
    FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE CASCADE
);

-- 11. PARCELAS DE CREDIÁRIO (Vendas a Prazo vinculadas a Clientes)
CREATE TABLE IF NOT EXISTS parcelas_credito (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venda_id INTEGER NOT NULL,
    cliente_id INTEGER NOT NULL,
    numero_parcela INTEGER NOT NULL,
    total_parcelas INTEGER NOT NULL,
    valor REAL NOT NULL CHECK (valor > 0),
    valor_pago REAL NOT NULL DEFAULT 0.0 CHECK (valor_pago >= 0),
    data_vencimento DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'PAGA', 'ATRASADA', 'CANCELADA')),
    data_pagamento DATETIME,
    usuario_baixa_id INTEGER,
    venda_pagamento_id INTEGER REFERENCES venda_pagamentos(id) ON DELETE SET NULL,
    substituida_edicao_id INTEGER REFERENCES venda_edicoes(id),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE RESTRICT,
    FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE RESTRICT,
    FOREIGN KEY (usuario_baixa_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

-- 11.1. RECEBIMENTOS DO CREDIÁRIO (Pagamentos avulsos e baixas agrupadas)
CREATE TABLE IF NOT EXISTS crediario_pagamentos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente_id INTEGER NOT NULL,
    usuario_id INTEGER,
    valor_total REAL NOT NULL CHECK (valor_total > 0),
    forma_pagamento TEXT CHECK (forma_pagamento IS NULL OR forma_pagamento IN ('DINHEIRO', 'PIX', 'CARTAO_DEBITO', 'CARTAO_CREDITO')),
    observacao TEXT,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE RESTRICT,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

-- 11.2. ALOCAÇÃO DOS RECEBIMENTOS POR PARCELA
CREATE TABLE IF NOT EXISTS crediario_pagamento_alocacoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pagamento_id INTEGER NOT NULL,
    parcela_id INTEGER NOT NULL,
    valor_aplicado REAL NOT NULL CHECK (valor_aplicado > 0),
    saldo_parcela_antes REAL NOT NULL CHECK (saldo_parcela_antes >= 0),
    saldo_parcela_depois REAL NOT NULL CHECK (saldo_parcela_depois >= 0),
    quitou_parcela INTEGER NOT NULL DEFAULT 0 CHECK (quitou_parcela IN (0, 1)),
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (pagamento_id) REFERENCES crediario_pagamentos(id) ON DELETE CASCADE,
    FOREIGN KEY (parcela_id) REFERENCES parcelas_credito(id) ON DELETE RESTRICT
);

-- 12. AUDITORIA DE AÇÕES CRÍTICAS E DIAGNÓSTICO DO SISTEMA
CREATE TABLE IF NOT EXISTS auditoria_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    nivel TEXT NOT NULL DEFAULT 'INFO',
    modulo TEXT NOT NULL DEFAULT 'SISTEMA',
    acao TEXT NOT NULL,
    detalhes TEXT,
    ip TEXT,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_auditoria_nivel ON auditoria_logs(nivel);
CREATE INDEX IF NOT EXISTS idx_auditoria_modulo ON auditoria_logs(modulo);
CREATE INDEX IF NOT EXISTS idx_auditoria_criado_em ON auditoria_logs(criado_em);

-- ===================================================
-- ÍNDICES ESTRATÉGICOS (MÁXIMA VELOCIDADE DE CONSULTA)
-- ===================================================
CREATE INDEX IF NOT EXISTS idx_produtos_nome ON produtos(nome COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_produtos_categoria ON produtos(categoria_id);
CREATE INDEX IF NOT EXISTS idx_produtos_ativo ON produtos(ativo);

CREATE INDEX IF NOT EXISTS idx_vendas_criado_em ON vendas(criado_em);
CREATE INDEX IF NOT EXISTS idx_vendas_status ON vendas(status);
CREATE INDEX IF NOT EXISTS idx_vendas_usuario ON vendas(usuario_id);

CREATE INDEX IF NOT EXISTS idx_itens_venda_venda_id ON itens_venda(venda_id);
CREATE INDEX IF NOT EXISTS idx_itens_venda_produto_id ON itens_venda(produto_id);

CREATE INDEX IF NOT EXISTS idx_movimentacoes_produto_data ON movimentacoes_estoque(produto_id, criado_em);

CREATE INDEX IF NOT EXISTS idx_usuarios_username ON usuarios(username);

CREATE INDEX IF NOT EXISTS idx_clientes_nome ON clientes(nome COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_clientes_cpf ON clientes(cpf);
CREATE INDEX IF NOT EXISTS idx_clientes_ativo ON clientes(ativo);

CREATE INDEX IF NOT EXISTS idx_venda_pagamentos_venda ON venda_pagamentos(venda_id);

CREATE INDEX IF NOT EXISTS idx_parcelas_credito_cliente ON parcelas_credito(cliente_id, status);
CREATE INDEX IF NOT EXISTS idx_parcelas_credito_venda ON parcelas_credito(venda_id);
CREATE INDEX IF NOT EXISTS idx_parcelas_credito_vencimento ON parcelas_credito(data_vencimento, status);
CREATE INDEX IF NOT EXISTS idx_crediario_pagamentos_cliente ON crediario_pagamentos(cliente_id, criado_em);
CREATE INDEX IF NOT EXISTS idx_crediario_alocacoes_pagamento ON crediario_pagamento_alocacoes(pagamento_id);
CREATE INDEX IF NOT EXISTS idx_crediario_alocacoes_parcela ON crediario_pagamento_alocacoes(parcela_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_devolucoes_idempotency_key ON devolucoes(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_devolucoes_status_restituicao ON devolucoes(status_restituicao);
CREATE INDEX IF NOT EXISTS idx_devolucao_restituicoes_devolucao ON devolucao_restituicoes(devolucao_id);
CREATE INDEX IF NOT EXISTS idx_devolucao_restituicoes_venda ON devolucao_restituicoes(venda_id);
CREATE INDEX IF NOT EXISTS idx_devolucao_restituicoes_cliente ON devolucao_restituicoes(cliente_id);

CREATE INDEX IF NOT EXISTS idx_promocoes_busca ON promocoes(ativo, tipo_alvo, alvo_id);

-- 12. TABELA DE CONFIGURAÇÕES GERAIS DO SISTEMA
CREATE TABLE IF NOT EXISTS configuracoes (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL,
    atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS venda_requisicoes (
    chave TEXT PRIMARY KEY,
    usuario_id INTEGER,
    request_hash TEXT NOT NULL,
    venda_id INTEGER NOT NULL,
    resposta TEXT NOT NULL,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS venda_edicoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venda_id INTEGER NOT NULL REFERENCES vendas(id) ON DELETE RESTRICT,
    usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    operador_nome TEXT,
    motivo TEXT NOT NULL,
    versao_anterior TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    antes_json TEXT NOT NULL,
    depois_json TEXT NOT NULL,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(venda_id, versao_anterior)
);
