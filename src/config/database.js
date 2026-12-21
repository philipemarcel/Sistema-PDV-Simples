import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ENV } from './env.js';
import { ensureSqliteNormText } from '../utils/search.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let dbInstance = null;

function applyMigrations(db) {
  for (const [table, additions] of [
    ['itens_venda', [['desconto_base_centavos', 'INTEGER CHECK (desconto_base_centavos >= 0)'], ['quantidade_base_desconto', 'INTEGER CHECK (quantidade_base_desconto > 0)']]],
    ['venda_pagamentos', [['a_prazo', 'INTEGER CHECK (a_prazo IN (0, 1))']]],
    ['venda_edicoes', [['operador_nome', 'TEXT']]],
    ['parcelas_credito', [['valor_pago', 'REAL NOT NULL DEFAULT 0.0 CHECK (valor_pago >= 0)'], ['venda_pagamento_id', 'INTEGER REFERENCES venda_pagamentos(id) ON DELETE SET NULL'], ['substituida_edicao_id', 'INTEGER REFERENCES venda_edicoes(id)']]],
    ['devolucoes', [
      ['valor_divida_cancelada', 'REAL NOT NULL DEFAULT 0.0 CHECK (valor_divida_cancelada >= 0)'],
      ['valor_a_restituir', 'REAL NOT NULL DEFAULT 0.0 CHECK (valor_a_restituir >= 0)'],
      ['valor_restituido', 'REAL NOT NULL DEFAULT 0.0 CHECK (valor_restituido >= 0)'],
      ['status_restituicao', "TEXT NOT NULL DEFAULT 'DESCONHECIDA' CHECK (status_restituicao IN ('NAO_APLICAVEL', 'PENDENTE', 'PARCIAL', 'CONCLUIDA', 'DESCONHECIDA'))"],
      ['origem', "TEXT NOT NULL DEFAULT 'HISTORICO_VENDAS'"],
      ['composicao_json', 'TEXT'],
      ['idempotency_key', 'TEXT']
    ]]
  ]) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) continue;
    const columns = db.pragma('table_info(' + table + ')');
    for (const [name, definition] of additions) {
      if (!columns.some(column => column.name === name)) db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' ' + definition);
    }
  }
  try {
    const tableExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='produtos'").get();
    if (tableExists) {
      const columns = db.pragma('table_info(produtos)');
      const hasPrecoCusto = columns.some(c => c.name === 'preco_custo');
      if (!hasPrecoCusto) {
        db.exec('ALTER TABLE produtos ADD COLUMN preco_custo REAL NOT NULL DEFAULT 0.0 CHECK (preco_custo >= 0)');
      }
      const hasDataValidade = columns.some(c => c.name === 'data_validade');
      if (!hasDataValidade) {
        db.exec('ALTER TABLE produtos ADD COLUMN data_validade TEXT');
      }
      const hasParcelasPrazo = columns.some(c => c.name === 'parcelas_prazo');
      if (!hasParcelasPrazo) {
        db.exec('ALTER TABLE produtos ADD COLUMN parcelas_prazo INTEGER CHECK (parcelas_prazo IS NULL OR parcelas_prazo >= 1)');
      }
      const hasValorParcelaPrazo = columns.some(c => c.name === 'valor_parcela_prazo');
      if (!hasValorParcelaPrazo) {
        db.exec('ALTER TABLE produtos ADD COLUMN valor_parcela_prazo REAL CHECK (valor_parcela_prazo IS NULL OR valor_parcela_prazo >= 0)');
      }
      db.exec('CREATE INDEX IF NOT EXISTS idx_produtos_validade ON produtos(data_validade)');
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao aplicar migração preco_custo/data_validade em produtos:', err.message);
    throw err;
  }

  try {
    const tableVendas = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vendas'").get();
    if (tableVendas) {
      const columnsVendas = db.pragma('table_info(vendas)');
      const hasTotalAcrescimo = columnsVendas.some(c => c.name === 'total_acrescimo');
      if (!hasTotalAcrescimo) {
        db.exec('ALTER TABLE vendas ADD COLUMN total_acrescimo REAL NOT NULL DEFAULT 0.0 CHECK (total_acrescimo >= 0)');
      }
      const hasAcrescimoCartao = columnsVendas.some(c => c.name === 'acrescimo_cartao');
      if (!hasAcrescimoCartao) {
        db.exec('ALTER TABLE vendas ADD COLUMN acrescimo_cartao REAL NOT NULL DEFAULT 0.0 CHECK (acrescimo_cartao >= 0)');
      }
      const hasAcrescimoLoja = columnsVendas.some(c => c.name === 'acrescimo_loja');
      if (!hasAcrescimoLoja) {
        db.exec('ALTER TABLE vendas ADD COLUMN acrescimo_loja REAL NOT NULL DEFAULT 0.0 CHECK (acrescimo_loja >= 0)');
      }

      // Classificação retroativa das vendas existentes com acréscimo
      db.exec(`
        UPDATE vendas 
        SET acrescimo_cartao = total_acrescimo, acrescimo_loja = 0.0 
        WHERE total_acrescimo > 0 
          AND (acrescimo_cartao = 0.0 AND acrescimo_loja = 0.0)
          AND forma_pagamento IN ('CARTAO_CREDITO', 'CARTAO_DEBITO');

        UPDATE vendas 
        SET acrescimo_loja = total_acrescimo, acrescimo_cartao = 0.0 
        WHERE total_acrescimo > 0 
          AND (acrescimo_cartao = 0.0 AND acrescimo_loja = 0.0)
          AND forma_pagamento IN ('CREDITO_LOJA', 'PIX', 'DINHEIRO');

        UPDATE vendas 
        SET acrescimo_cartao = total_acrescimo, acrescimo_loja = 0.0 
        WHERE total_acrescimo > 0 
          AND (acrescimo_cartao = 0.0 AND acrescimo_loja = 0.0)
          AND forma_pagamento = 'MULTIPLO';
      `);
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao aplicar migração total_acrescimo / acrescimo_cartao em vendas:', err.message);
    throw err;
  }

  // Migração: tabela clientes
  try {
    const clientesExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='clientes'").get();
    if (!clientesExists) {
      db.exec(`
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
        CREATE INDEX IF NOT EXISTS idx_clientes_nome ON clientes(nome COLLATE NOCASE);
        CREATE INDEX IF NOT EXISTS idx_clientes_cpf ON clientes(cpf);
        CREATE INDEX IF NOT EXISTS idx_clientes_ativo ON clientes(ativo);
      `);
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao criar tabela clientes:', err.message);
    throw err;
  }

  // Migração: coluna cliente_id em vendas
  try {
    const tableVendasCliente = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vendas'").get();
    if (tableVendasCliente) {
      const colsVendas = db.pragma('table_info(vendas)');
      if (!colsVendas.some(c => c.name === 'cliente_id')) {
        db.exec('ALTER TABLE vendas ADD COLUMN cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL');
      }
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao adicionar cliente_id em vendas:', err.message);
    throw err;
  }

  // Migração: suporte a operador_nome e ON DELETE SET NULL em vendas
  try {
    const tableVendasRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='vendas'").get();
    if (tableVendasRow && (!tableVendasRow.sql.includes('operador_nome') || tableVendasRow.sql.includes('ON DELETE RESTRICT') || !tableVendasRow.sql.includes('MULTIPLO'))) {
      console.log('[DB MIGRATION] Atualizando tabela vendas para suportar operador_nome e ON DELETE SET NULL...');
      db.pragma('foreign_keys = OFF');
      db.transaction(() => {
        db.exec(`
          CREATE TABLE vendas_new (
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

          INSERT INTO vendas_new (id, usuario_id, operador_nome, total_bruto, total_desconto, total_acrescimo, acrescimo_cartao, acrescimo_loja, total_liquido, forma_pagamento, parcelas, cliente_id, status, criado_em)
          SELECT v.id, v.usuario_id,
                 COALESCE(
                   ${tableVendasRow.sql.includes('operador_nome') ? 'v.operador_nome,' : ''}
                   (SELECT nome FROM usuarios u WHERE u.id = v.usuario_id),
                   'Operador'
                 ) as operador_nome,
                 v.total_bruto, v.total_desconto, COALESCE(v.total_acrescimo, 0.0), v.acrescimo_cartao, v.acrescimo_loja, v.total_liquido, v.forma_pagamento, v.parcelas, v.cliente_id, v.status, v.criado_em
          FROM vendas v;

          DROP TABLE vendas;
          ALTER TABLE vendas_new RENAME TO vendas;

          CREATE INDEX IF NOT EXISTS idx_vendas_criado_em ON vendas(criado_em);
          CREATE INDEX IF NOT EXISTS idx_vendas_status ON vendas(status);
          CREATE INDEX IF NOT EXISTS idx_vendas_usuario ON vendas(usuario_id);
          CREATE INDEX IF NOT EXISTS idx_vendas_cliente ON vendas(cliente_id);
        `);

        const seqExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'").get();
        if (seqExists) {
          db.exec("INSERT OR REPLACE INTO sqlite_sequence (name, seq) VALUES ('vendas', COALESCE((SELECT MAX(id) FROM vendas), 0))");
        }
      })();
      db.pragma('foreign_keys = ON');
      console.log('[DB MIGRATION] Tabela vendas atualizada com operador_nome e ON DELETE SET NULL.');
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao atualizar constraint de vendas:', err.message);
    throw err;
  }

  // Migração: ON DELETE SET NULL em movimentacoes_estoque
  try {
    const tableMovRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='movimentacoes_estoque'").get();
    if (tableMovRow && tableMovRow.sql.includes('ON DELETE RESTRICT') && tableMovRow.sql.includes('usuarios(id)')) {
      console.log('[DB MIGRATION] Atualizando tabela movimentacoes_estoque para ON DELETE SET NULL...');
      db.pragma('foreign_keys = OFF');
      db.transaction(() => {
        db.exec(`
          CREATE TABLE movimentacoes_estoque_new (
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

          INSERT INTO movimentacoes_estoque_new (id, produto_id, tipo, quantidade, quantidade_anterior, quantidade_nova, motivo, usuario_id, criado_em)
          SELECT id, produto_id, tipo, quantidade, quantidade_anterior, quantidade_nova, motivo, usuario_id, criado_em
          FROM movimentacoes_estoque;

          DROP TABLE movimentacoes_estoque;
          ALTER TABLE movimentacoes_estoque_new RENAME TO movimentacoes_estoque;

          CREATE INDEX IF NOT EXISTS idx_movimentacoes_produto_data ON movimentacoes_estoque(produto_id, criado_em);
        `);

        const seqExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'").get();
        if (seqExists) {
          db.exec("INSERT OR REPLACE INTO sqlite_sequence (name, seq) VALUES ('movimentacoes_estoque', COALESCE((SELECT MAX(id) FROM movimentacoes_estoque), 0))");
        }
      })();
      db.pragma('foreign_keys = ON');
      console.log('[DB MIGRATION] Tabela movimentacoes_estoque atualizada com ON DELETE SET NULL.');
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao atualizar tabela movimentacoes_estoque:', err.message);
    throw err;
  }

  // Migração: ON DELETE SET NULL em devolucoes (somente quando usuarios(id) ainda usa ON DELETE RESTRICT)
  try {
    const tableDevRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='devolucoes'").get();
    if (tableDevRow && /REFERENCES\s+["`\[]?usuarios["`\]]?\s*\(\s*["`\[]?id["`\]]?\s*\)\s+ON\s+DELETE\s+RESTRICT/i.test(tableDevRow.sql)) {
      console.log('[DB MIGRATION] Atualizando tabela devolucoes para ON DELETE SET NULL...');
      const devCols = db.pragma('table_info(devolucoes)').map(c => c.name);
      const hasCol = (name) => devCols.includes(name);
      db.pragma('foreign_keys = OFF');
      db.transaction(() => {
        db.exec(`
          CREATE TABLE devolucoes_new (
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

          INSERT INTO devolucoes_new (
            id, venda_id, usuario_admin_id, motivo, valor_estornado,
            valor_divida_cancelada, valor_a_restituir, valor_restituido,
            status_restituicao, origem, composicao_json, idempotency_key, criado_em
          )
          SELECT
            id, venda_id, usuario_admin_id, motivo, valor_estornado,
            ${hasCol('valor_divida_cancelada') ? 'COALESCE(valor_divida_cancelada, 0.0)' : '0.0'},
            ${hasCol('valor_a_restituir') ? 'COALESCE(valor_a_restituir, 0.0)' : '0.0'},
            ${hasCol('valor_restituido') ? 'COALESCE(valor_restituido, 0.0)' : '0.0'},
            ${hasCol('status_restituicao') ? "COALESCE(status_restituicao, 'DESCONHECIDA')" : "'DESCONHECIDA'"},
            ${hasCol('origem') ? "COALESCE(origem, 'HISTORICO_VENDAS')" : "'HISTORICO_VENDAS'"},
            ${hasCol('composicao_json') ? 'composicao_json' : 'NULL'},
            ${hasCol('idempotency_key') ? 'idempotency_key' : 'NULL'},
            criado_em
          FROM devolucoes;

          DROP TABLE devolucoes;
          ALTER TABLE devolucoes_new RENAME TO devolucoes;
          CREATE UNIQUE INDEX IF NOT EXISTS idx_devolucoes_idempotency_key ON devolucoes(idempotency_key) WHERE idempotency_key IS NOT NULL;
          CREATE INDEX IF NOT EXISTS idx_devolucoes_status_restituicao ON devolucoes(status_restituicao);
        `);

        const seqExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'").get();
        if (seqExists) {
          db.exec("INSERT OR REPLACE INTO sqlite_sequence (name, seq) VALUES ('devolucoes', COALESCE((SELECT MAX(id) FROM devolucoes), 0))");
        }
      })();
      db.pragma('foreign_keys = ON');
      console.log('[DB MIGRATION] Tabela devolucoes atualizada com ON DELETE SET NULL.');
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao atualizar tabela devolucoes:', err.message);
    throw err;
  }

  // Migração: tabela venda_pagamentos
  try {
    const vpExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='venda_pagamentos'").get();
    if (!vpExists) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS venda_pagamentos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          venda_id INTEGER NOT NULL,
          forma_pagamento TEXT NOT NULL,
          valor REAL NOT NULL CHECK (valor > 0),
          parcelas INTEGER NOT NULL DEFAULT 1,
          FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_venda_pagamentos_venda ON venda_pagamentos(venda_id);
      `);
    } else {
      const colsVP = db.pragma('table_info(venda_pagamentos)');
      if (!colsVP.some(c => c.name === 'parcelas')) {
        db.exec('ALTER TABLE venda_pagamentos ADD COLUMN parcelas INTEGER NOT NULL DEFAULT 1');
      }
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao criar ou atualizar tabela venda_pagamentos:', err.message);
    throw err;
  }

  // Migração: tabela parcelas_credito
  try {
    const pcExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='parcelas_credito'").get();
    if (!pcExists) {
      db.exec(`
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
        CREATE INDEX IF NOT EXISTS idx_parcelas_credito_cliente ON parcelas_credito(cliente_id, status);
        CREATE INDEX IF NOT EXISTS idx_parcelas_credito_venda ON parcelas_credito(venda_id);
        CREATE INDEX IF NOT EXISTS idx_parcelas_credito_vencimento ON parcelas_credito(data_vencimento, status);
      `);
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao criar tabela parcelas_credito:', err.message);
    throw err;
  }

  // Migração: tabela configuracoes
  try {
    const cfgExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='configuracoes'").get();
    if (!cfgExists) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS configuracoes (
          chave TEXT PRIMARY KEY,
          valor TEXT NOT NULL,
          atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao criar tabela configuracoes:', err.message);
    throw err;
  }

  // Migração: nivel e modulo em auditoria_logs
  try {
    const tableLogs = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auditoria_logs'").get();
    if (tableLogs) {
      const colsLogs = db.pragma('table_info(auditoria_logs)');
      if (!colsLogs.some(c => c.name === 'nivel')) {
        db.exec("ALTER TABLE auditoria_logs ADD COLUMN nivel TEXT NOT NULL DEFAULT 'INFO'");
      }
      if (!colsLogs.some(c => c.name === 'modulo')) {
        db.exec("ALTER TABLE auditoria_logs ADD COLUMN modulo TEXT NOT NULL DEFAULT 'SISTEMA'");
      }
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_auditoria_nivel ON auditoria_logs(nivel);
        CREATE INDEX IF NOT EXISTS idx_auditoria_modulo ON auditoria_logs(modulo);
        CREATE INDEX IF NOT EXISTS idx_auditoria_criado_em ON auditoria_logs(criado_em);
      `);
    }
  } catch (err) {
    console.error('[DB MIGRATION] Erro ao adicionar nivel/modulo em auditoria_logs:', err.message);
    throw err;
  }
}

export function getDatabase(customPath = null) {
  if (process.env.NODE_TEST_CONTEXT && !process.env.PDV_TEST_ROOT) throw new Error('Use npm test para isolar banco e uploads.');
  if (customPath) closeDatabase();
  if (dbInstance) return dbInstance;
  const dbPath = customPath || process.env.DB_PATH || ENV.DB_PATH;
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(dbPath)), {recursive:true});
  const db = new Database(dbPath);
  try {
    ensureSqliteNormText(db);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = NORMAL');
    applyMigrations(db);
    db.exec(fs.readFileSync(path.resolve(__dirname, '../db/schema.sql'), 'utf8'));
    applyMigrations(db);
    applyBusinessMigrations(db);
    dbInstance = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

// Used to validate a restored database without replacing the live connection.
export function openDatabaseFile(dbPath) {
  const db = new Database(dbPath, { fileMustExist: true });
  ensureSqliteNormText(db);
  try {
    const required = {
      usuarios: ['id', 'nome', 'username', 'senha_hash', 'cargo', 'ativo'],
      categorias: ['id', 'nome'],
      produtos: ['id', 'nome', 'categoria_id', 'quantidade_estoque', 'preco_venda'],
      vendas: ['id', 'usuario_id', 'total_bruto', 'total_desconto', 'total_liquido', 'forma_pagamento'],
      itens_venda: ['id', 'venda_id', 'produto_id', 'quantidade', 'preco_unitario', 'subtotal']
    };
    for (const [table, columns] of Object.entries(required)) {
      const available = db.pragma(`table_info(${table})`).map(row => row.name);
      if (columns.some(column => !available.includes(column))) throw new Error('Esquema de backup incompatível: ' + table);
    }
    db.pragma('foreign_keys = ON');
    applyMigrations(db);
    db.exec(fs.readFileSync(path.resolve(__dirname, '../db/schema.sql'), 'utf8'));
    applyMigrations(db);
    applyBusinessMigrations(db);
    if (db.pragma('integrity_check')[0]?.integrity_check !== 'ok' || db.pragma('foreign_key_check').length) throw new Error('Integridade do banco restaurado inválida.');
    db.pragma('wal_checkpoint(TRUNCATE)');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function applyBusinessMigrations(db) {
  // Inicializa apenas itens antigos; nunca redefine a base após uma edição.
  db.exec('UPDATE itens_venda SET desconto_base_centavos = CAST(ROUND(desconto_aplicado * 100) AS INTEGER), quantidade_base_desconto = quantidade WHERE desconto_base_centavos IS NULL OR quantidade_base_desconto IS NULL');
  const itemColumns = db.pragma('table_info(itens_venda)');
  if (!itemColumns.some(column => column.name === 'preco_custo_unitario')) {
    // NULL marks historical sales whose original purchase cost is unknown.
    db.exec('ALTER TABLE itens_venda ADD COLUMN preco_custo_unitario REAL CHECK (preco_custo_unitario >= 0)');
  }
  if (!itemColumns.some(column => column.name === 'custo_historico_estimado')) {
    db.exec('ALTER TABLE itens_venda ADD COLUMN custo_historico_estimado INTEGER NOT NULL DEFAULT 0 CHECK (custo_historico_estimado IN (0, 1))');
  }
  // Freeze an explicitly marked estimate for legacy items; future price edits
  // never rewrite their historical report values.
  db.exec('UPDATE itens_venda SET preco_custo_unitario = COALESCE((SELECT preco_custo FROM produtos WHERE produtos.id = itens_venda.produto_id), 0), custo_historico_estimado = 1 WHERE preco_custo_unitario IS NULL');
  const installments = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='parcelas_credito'").get();
  if (installments?.sql && /status\s+TEXT[^,]*CHECK\s*\([^)]*'ATRASADA'[^)]*\)/i.test(installments.sql) && !installments.sql.includes('CANCELADA')) {
    const createSql = installments.sql.replace(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`\[]?parcelas_credito["`\]]?/i, 'CREATE TABLE parcelas_credito_new').replace("'ATRASADA'", "'ATRASADA', 'CANCELADA'");
    db.pragma('foreign_keys = OFF');
    try {
      db.transaction(() => {
        db.exec(createSql);
        db.exec('INSERT INTO parcelas_credito_new SELECT * FROM parcelas_credito; DROP TABLE parcelas_credito; ALTER TABLE parcelas_credito_new RENAME TO parcelas_credito;');
      })();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }
  db.exec(fs.readFileSync(path.resolve(__dirname, '../db/schema.sql'), 'utf8'));
  // Garante coerência de valor_pago em parcelas já quitadas em versões anteriores.
  db.exec("UPDATE parcelas_credito SET valor_pago = valor WHERE status = 'PAGA' AND COALESCE(valor_pago, 0) = 0");
}
