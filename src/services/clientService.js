import { getDatabase } from '../config/database.js';
import { normalizeSearchText, ensureSqliteNormText } from '../utils/search.js';

export class ClientService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  /**
   * Lista todos os clientes com suporte a busca e paginação
   */
  listClients({ busca = '', ativo = null, page = 1, limit = 50 } = {}) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (pageNum - 1) * limitNum;

    const conditions = [];
    const params = [];

    if (busca && String(busca).trim()) {
      ensureSqliteNormText(this.db);
      const raw = String(busca).trim();
      const norm = normalizeSearchText(raw);
      const term = `%${norm}%`;
      const rawTerm = `%${raw}%`;
      const cleanDigits = raw.replace(/\D/g, '');
      const digitTerm = cleanDigits.length >= 2 ? `%${cleanDigits}%` : rawTerm;
      conditions.push(`(
        NORM_TEXT(c.nome) LIKE ?
        OR (c.apelido IS NOT NULL AND NORM_TEXT(c.apelido) LIKE ?)
        OR (c.cpf IS NOT NULL AND (c.cpf LIKE ? OR replace(replace(c.cpf, '.', ''), '-', '') LIKE ?))
        OR (c.telefone IS NOT NULL AND (c.telefone LIKE ? OR replace(replace(replace(replace(c.telefone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?))
        OR CAST(c.id AS TEXT) = ?
      )`);
      params.push(term, term, rawTerm, digitTerm, rawTerm, digitTerm, raw);
    }

    if (ativo !== null && ativo !== undefined && ativo !== '') {
      const isAtivo = (ativo === '1' || ativo === 1 || ativo === true || ativo === 'true');
      conditions.push('c.ativo = ?');
      params.push(isAtivo ? 1 : 0);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countSql = `SELECT COUNT(*) as total, COALESCE(SUM((SELECT SUM(pc.valor) FROM parcelas_credito pc JOIN vendas v ON v.id=pc.venda_id WHERE pc.cliente_id=c.id AND pc.status IN ('PENDENTE','ATRASADA') AND v.status='CONCLUIDA')),0) as saldo_devedor_total FROM clientes c ${whereClause}`;
    const { total, saldo_devedor_total } = this.db.prepare(countSql).get(...params);

    const listSql = `
      SELECT
        c.id, c.nome, c.apelido, c.cpf, c.telefone, c.endereco,
        c.ativo, c.criado_em, c.atualizado_em,
        (SELECT COUNT(*) FROM vendas v WHERE v.cliente_id = c.id) as total_compras,
        COALESCE((SELECT SUM(v.total_liquido) FROM vendas v WHERE v.cliente_id = c.id AND v.status = 'CONCLUIDA'), 0) as total_gasto,
        COALESCE((SELECT SUM(pc.valor) FROM parcelas_credito pc WHERE pc.cliente_id = c.id AND pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA')), 0) as saldo_devedor
      FROM clientes c
      ${whereClause}
      ORDER BY c.id DESC
      LIMIT ? OFFSET ?
    `;

    const clientes = this.db.prepare(listSql).all(...params, limitNum, offset);

    return {
      clientes,
      metricas: {total_clientes: total, saldo_devedor_total: Math.round(saldo_devedor_total * 100)/100},
      paginacao: {
        total,
        page: pageNum,
        limit: limitNum,
        total_pages: Math.ceil(total / limitNum) || 1
      }
    };
  }

  getClientById(id) {
    const stmt = this.db.prepare(`
      SELECT
        c.id, c.nome, c.apelido, c.cpf, c.telefone, c.endereco,
        c.ativo, c.criado_em, c.atualizado_em,
        COALESCE((SELECT SUM(pc.valor) FROM parcelas_credito pc WHERE pc.cliente_id = c.id AND pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA')), 0) as saldo_devedor
      FROM clientes c
      WHERE c.id = ?
    `);
    return stmt.get(id);
  }

  createClient({ nome, apelido = null, cpf = null, telefone = null, endereco = null }) {
    if (!nome || !nome.trim()) {
      throw new Error('O nome do cliente é obrigatório.');
    }

    const cleanCpf = cpf ? cpf.replace(/\D/g, '').trim() : null;
    if (cleanCpf && cleanCpf.length !== 11) {
      throw new Error('CPF inválido. Informe apenas os 11 dígitos numéricos.');
    }

    if (cleanCpf) {
      const existing = this.db.prepare('SELECT id FROM clientes WHERE cpf = ?').get(cleanCpf);
      if (existing) {
        throw new Error(`Já existe um cliente cadastrado com este CPF.`);
      }
    }

    try {
      const stmt = this.db.prepare(`
        INSERT INTO clientes (nome, apelido, cpf, telefone, endereco, ativo)
        VALUES (?, ?, ?, ?, ?, 1)
      `);
      const info = stmt.run(
        nome.trim(),
        apelido ? apelido.trim() : null,
        cleanCpf,
        telefone ? telefone.trim() : null,
        endereco ? endereco.trim() : null
      );

      return this.getClientById(info.lastInsertRowid);
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed: clientes.cpf')) {
        throw new Error('Já existe um cliente cadastrado com este CPF.');
      }
      throw err;
    }
  }

  updateClient(id, { nome, apelido, cpf, telefone, endereco, ativo }) {
    const client = this.db.prepare('SELECT * FROM clientes WHERE id = ?').get(id);
    if (!client) throw new Error('Cliente não encontrado.');

    const newNome = nome !== undefined ? nome.trim() : client.nome;
    const newApelido = apelido !== undefined ? (apelido ? apelido.trim() : null) : client.apelido;
    const cleanCpf = cpf !== undefined ? (cpf ? cpf.replace(/\D/g, '').trim() : null) : client.cpf;
    const newTel = telefone !== undefined ? (telefone ? telefone.trim() : null) : client.telefone;
    const newEnd = endereco !== undefined ? (endereco ? endereco.trim() : null) : client.endereco;
    let newAtivo = client.ativo;
    if (ativo !== undefined && ativo !== null) {
      newAtivo = (ativo === 0 || ativo === '0' || ativo === false || ativo === 'false') ? 0 : 1;
    }

    if (!newNome) throw new Error('O nome do cliente não pode ser vazio.');
    if (cleanCpf && cleanCpf.length !== 11) throw new Error('CPF inválido. Informe apenas os 11 dígitos numéricos.');

    try {
      this.db.prepare(`
        UPDATE clientes
        SET nome = ?, apelido = ?, cpf = ?, telefone = ?, endereco = ?, ativo = ?, atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(newNome, newApelido, cleanCpf, newTel, newEnd, newAtivo, id);

      return this.getClientById(id);
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed: clientes.cpf')) {
        throw new Error('Já existe outro cliente cadastrado com este CPF.');
      }
      throw err;
    }
  }

  /**
   * Soft delete: inativa o cliente sem excluir
   */
  deactivateClient(id) {
    const client = this.db.prepare('SELECT id, nome FROM clientes WHERE id = ?').get(id);
    if (!client) throw new Error('Cliente não encontrado.');

    this.db.prepare('UPDATE clientes SET ativo = 0, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?').run(id);
    return { mensagem: `Cliente "${client.nome}" inativado com sucesso.` };
  }

  /**
   * Histórico completo de compras do cliente
   */
  getClientHistory(clienteId, { page = 1, limit = 20 } = {}) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const { total } = this.db.prepare('SELECT COUNT(*) as total FROM vendas WHERE cliente_id = ?').get(clienteId);

    const vendas = this.db.prepare(`
      SELECT
        v.id, v.total_bruto, v.total_desconto, v.total_acrescimo, v.total_liquido,
        v.forma_pagamento, v.parcelas, v.status, v.criado_em,
        COALESCE(v.operador_nome, u.nome, 'Caixa') as operador_nome
      FROM vendas v
      LEFT JOIN usuarios u ON u.id = v.usuario_id
      WHERE v.cliente_id = ?
      ORDER BY v.id DESC
      LIMIT ? OFFSET ?
    `).all(clienteId, limitNum, offset);

    return {
      vendas,
      paginacao: { total, page: pageNum, limit: limitNum, total_pages: Math.ceil(total / limitNum) || 1 }
    };
  }

  /**
   * Lista parcelas em aberto de um cliente
   */
  getClientParcelas(clienteId, { status = null } = {}) {
    const conditions = ['pc.cliente_id = ?', "v.status = 'CONCLUIDA'"];
    const params = [clienteId];

    if (status) {
      conditions.push('pc.status = ?');
      params.push(status);
    }

    return this.db.prepare(`
      SELECT
        pc.id, pc.venda_id, pc.numero_parcela, pc.total_parcelas,
        pc.valor, pc.data_vencimento, pc.status, pc.data_pagamento,
        pc.criado_em,
        v.total_liquido as venda_total,
        v.criado_em as venda_data
      FROM parcelas_credito pc
      JOIN vendas v ON v.id = pc.venda_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY pc.id DESC
    `).all(...params);
  }

  /**
   * Dá baixa (pagamento) de uma parcela
   */
  payParcela(parcelaId, usuarioBaixaId) {
    const parcela = this.db.prepare('SELECT * FROM parcelas_credito WHERE id = ?').get(parcelaId);
    if (!parcela) throw new Error('Parcela não encontrada.');
    if (parcela.status === 'PAGA') throw new Error('Esta parcela já foi paga.');
    if (parcela.status === 'CANCELADA' || this.db.prepare('SELECT status FROM vendas WHERE id = ?').get(parcela.venda_id)?.status !== 'CONCLUIDA') throw new Error('A parcela pertence a uma venda cancelada ou estornada.');

    this.db.prepare(`
      UPDATE parcelas_credito
      SET status = 'PAGA', data_pagamento = CURRENT_TIMESTAMP, usuario_baixa_id = ?
      WHERE id = ?
    `).run(usuarioBaixaId, parcelaId);

    return { mensagem: 'Parcela baixada com sucesso.', parcela_id: parcelaId };
  }

  /**
   * Atualiza status de parcelas vencidas automaticamente
   */
  updateOverdueParcelas() {
    const result = this.db.prepare(`
      UPDATE parcelas_credito
      SET status = 'ATRASADA'
      WHERE status = 'PENDENTE' AND date(data_vencimento) < date('now', 'localtime')
    `).run();
    return { atualizadas: result.changes };
  }

  /**
   * Busca rápida de clientes (para autocomplete no caixa)
   */
  searchClients(busca) {
    if (!busca || !String(busca).trim()) return [];
    ensureSqliteNormText(this.db);
    const raw = String(busca).trim();
    const norm = normalizeSearchText(raw);
    const term = `%${norm}%`;
    const rawTerm = `%${raw}%`;
    const cleanDigits = raw.replace(/\D/g, '');
    const digitTerm = cleanDigits.length >= 2 ? `%${cleanDigits}%` : rawTerm;

    return this.db.prepare(`
      SELECT 
        c.id, 
        c.nome, 
        c.apelido, 
        c.cpf, 
        c.telefone, 
        c.endereco,
        COALESCE(SUM(CASE WHEN pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA') THEN pc.valor ELSE 0 END), 0) as saldo_devedor
      FROM clientes c
      LEFT JOIN parcelas_credito pc ON pc.cliente_id = c.id AND pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA')
      WHERE c.ativo = 1 AND (
        NORM_TEXT(c.nome) LIKE ?
        OR (c.apelido IS NOT NULL AND NORM_TEXT(c.apelido) LIKE ?)
        OR (c.cpf IS NOT NULL AND (c.cpf LIKE ? OR replace(replace(c.cpf, '.', ''), '-', '') LIKE ?))
        OR (c.telefone IS NOT NULL AND (c.telefone LIKE ? OR replace(replace(replace(replace(c.telefone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?))
        OR CAST(c.id AS TEXT) = ?
      )
      GROUP BY c.id
      ORDER BY c.nome COLLATE NOCASE ASC
      LIMIT 15
    `).all(term, term, rawTerm, digitTerm, rawTerm, digitTerm, raw);
  }

  /**
   * Lista parcelas com vencimento próximo (em até X dias) ou em atraso
   */
  getUpcomingDueParcelas({ dias = 7, status = null } = {}) {
    const diasNum = Math.max(1, parseInt(dias, 10) || 7);

    // Atualiza automaticamente as parcelas atrasadas
    this.updateOverdueParcelas();

    const conditions = [
      "pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA')",
      "c.ativo = 1",
      "date(pc.data_vencimento) <= date('now', 'localtime', '+' || ? || ' days')"
    ];
    const params = [diasNum];

    if (status && (status === 'PENDENTE' || status === 'ATRASADA')) {
      conditions.push("pc.status = ?");
      params.push(status);
    }

    return this.db.prepare(`
      SELECT 
        pc.id as parcela_id,
        pc.venda_id,
        pc.numero_parcela,
        pc.total_parcelas,
        pc.valor,
        pc.data_vencimento,
        pc.status,
        c.id as cliente_id,
        c.nome as cliente_nome,
        c.apelido as cliente_apelido,
        c.telefone as cliente_telefone,
        c.cpf as cliente_cpf,
        v.total_liquido as venda_total,
        CAST(julianday(date(pc.data_vencimento)) - julianday(date('now', 'localtime')) AS INTEGER) as dias_para_vencimento
      FROM parcelas_credito pc
      JOIN clientes c ON c.id = pc.cliente_id
      JOIN vendas v ON v.id = pc.venda_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY pc.data_vencimento ASC, pc.id ASC
    `).all(...params);
  }
}

