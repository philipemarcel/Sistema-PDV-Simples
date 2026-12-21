import { getDatabase } from '../config/database.js';
import { normalizeSearchText, ensureSqliteNormText } from '../utils/search.js';
import { toCents, fromCents, positiveInteger } from '../utils/money.js';

const AVULSO_PAYMENT_METHODS = new Set(['DINHEIRO', 'PIX', 'CARTAO_DEBITO', 'CARTAO_CREDITO']);
const OPEN_SALDO_CENTS_SQL = "MAX(0, CAST(ROUND((pc.valor - COALESCE(pc.valor_pago, 0)) * 100) AS INTEGER))";

function normalizeFormaPagamento(forma) {
  if (forma === null || forma === undefined || String(forma).trim() === '') return null;
  const normalized = String(forma).trim().toUpperCase();
  if (!AVULSO_PAYMENT_METHODS.has(normalized)) {
    throw new Error('Forma de pagamento inválida para recebimento do crediário.');
  }
  return normalized;
}

function normalizeObservacao(obs) {
  if (obs === null || obs === undefined) return null;
  const trimmed = String(obs).trim();
  if (!trimmed) return null;
  if (trimmed.length > 250) {
    throw new Error('A observação deve ter no máximo 250 caracteres.');
  }
  return trimmed;
}

function enrichParcelaRow(row) {
  const valorCents = toCents(row.valor, 'Valor da parcela');
  const isPaid = row.status === 'PAGA';
  const isOpen = row.status === 'PENDENTE' || row.status === 'ATRASADA';
  const pagoCents = isPaid ? valorCents : Math.min(valorCents, toCents(row.valor_pago || 0, 'Valor pago'));
  const restanteCents = isOpen ? Math.max(0, valorCents - pagoCents) : 0;
  return {
    ...row,
    valor: fromCents(valorCents),
    valor_original: fromCents(valorCents),
    valor_pago: fromCents(pagoCents),
    valor_restante: fromCents(restanteCents),
    parcialmente_paga: isOpen && pagoCents > 0 && restanteCents > 0
  };
}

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

    const countSql = `SELECT COUNT(*) as total, COALESCE(SUM((SELECT SUM(${OPEN_SALDO_CENTS_SQL}) FROM parcelas_credito pc JOIN vendas v ON v.id=pc.venda_id WHERE pc.cliente_id=c.id AND pc.status IN ('PENDENTE','ATRASADA') AND v.status='CONCLUIDA')),0) / 100.0 as saldo_devedor_total FROM clientes c ${whereClause}`;
    const { total, saldo_devedor_total } = this.db.prepare(countSql).get(...params);

    const listSql = `
      SELECT
        c.id, c.nome, c.apelido, c.cpf, c.telefone, c.endereco,
        c.ativo, c.criado_em, c.atualizado_em,
        (SELECT COUNT(*) FROM vendas v WHERE v.cliente_id = c.id) as total_compras,
        COALESCE((SELECT SUM(v.total_liquido) FROM vendas v WHERE v.cliente_id = c.id AND v.status = 'CONCLUIDA'), 0) as total_gasto,
        COALESCE((SELECT SUM(${OPEN_SALDO_CENTS_SQL}) FROM parcelas_credito pc WHERE pc.cliente_id = c.id AND pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA')), 0) / 100.0 as saldo_devedor,
        COALESCE((SELECT SUM(MAX(0, CAST(ROUND((COALESCE(d.valor_a_restituir, 0) - COALESCE(d.valor_restituido, 0)) * 100) AS INTEGER))) FROM devolucoes d JOIN vendas vr ON vr.id = d.venda_id WHERE vr.cliente_id = c.id AND d.status_restituicao IN ('PENDENTE', 'PARCIAL')), 0) / 100.0 as total_a_restituir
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
        COALESCE((SELECT SUM(${OPEN_SALDO_CENTS_SQL}) FROM parcelas_credito pc WHERE pc.cliente_id = c.id AND pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA')), 0) / 100.0 as saldo_devedor,
        COALESCE((SELECT SUM(MAX(0, CAST(ROUND((COALESCE(d.valor_a_restituir, 0) - COALESCE(d.valor_restituido, 0)) * 100) AS INTEGER))) FROM devolucoes d JOIN vendas vr ON vr.id = d.venda_id WHERE vr.cliente_id = c.id AND d.status_restituicao IN ('PENDENTE', 'PARCIAL')), 0) / 100.0 as total_a_restituir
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
        COALESCE(v.operador_nome, u.nome, 'Caixa') as operador_nome,
        COALESCE((
          SELECT SUM(${OPEN_SALDO_CENTS_SQL})
          FROM parcelas_credito pc
          WHERE pc.venda_id = v.id AND pc.status IN ('PENDENTE', 'ATRASADA') AND v.status = 'CONCLUIDA'
        ), 0) / 100.0 as saldo_aberto,
        (
          SELECT COUNT(*)
          FROM parcelas_credito pc
          WHERE pc.venda_id = v.id AND pc.status IN ('PENDENTE', 'ATRASADA') AND v.status = 'CONCLUIDA'
        ) as qtd_parcelas_abertas,
        EXISTS(SELECT 1 FROM parcelas_credito pc WHERE pc.venda_id = v.id) as tem_crediario,
        d.id as estorno_id,
        d.motivo as estorno_motivo,
        d.valor_estornado,
        COALESCE(d.valor_divida_cancelada, 0) as valor_divida_cancelada,
        COALESCE(d.valor_a_restituir, 0) as valor_a_restituir,
        COALESCE(d.valor_restituido, 0) as valor_restituido,
        d.status_restituicao,
        d.origem as estorno_origem,
        d.criado_em as estorno_criado_em,
        ua.nome as estorno_admin_nome
      FROM vendas v
      LEFT JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN devolucoes d ON d.venda_id = v.id
      LEFT JOIN usuarios ua ON ua.id = d.usuario_admin_id
      WHERE v.cliente_id = ?
      ORDER BY v.id DESC
      LIMIT ? OFFSET ?
    `).all(clienteId, limitNum, offset).map(v => {
      const aRestCents = toCents(v.valor_a_restituir || 0);
      const restCents = toCents(v.valor_restituido || 0);
      const saldoAbertoCents = toCents(v.saldo_aberto || 0);
      const totalCents = toCents(v.total_liquido || 0);
      return {
        ...v,
        tem_crediario: Boolean(v.tem_crediario) || v.forma_pagamento === 'CREDITO_LOJA',
        saldo_aberto: fromCents(saldoAbertoCents),
        valor_recebido: v.status === 'CONCLUIDA' ? fromCents(Math.max(0, totalCents - saldoAbertoCents)) : fromCents(aRestCents),
        saldo_a_restituir: v.estorno_id ? fromCents(Math.max(0, aRestCents - restCents)) : 0
      };
    });

    return {
      vendas,
      paginacao: { total, page: pageNum, limit: limitNum, total_pages: Math.ceil(total / limitNum) || 1 }
    };
  }

  /**
   * Lista parcelas de um cliente (incluindo valor pago e saldo restante)
   */
  getClientParcelas(clienteId, { status = null } = {}) {
    this.updateOverdueParcelas();

    const conditions = ['pc.cliente_id = ?', "v.status = 'CONCLUIDA'"];
    const params = [clienteId];

    if (status) {
      conditions.push('pc.status = ?');
      params.push(status);
    }

    const rows = this.db.prepare(`
      SELECT
        pc.id, pc.venda_id, pc.cliente_id, pc.numero_parcela, pc.total_parcelas,
        pc.valor, COALESCE(pc.valor_pago, 0) as valor_pago,
        pc.data_vencimento, pc.status, pc.data_pagamento,
        pc.criado_em,
        v.total_liquido as venda_total,
        v.criado_em as venda_data
      FROM parcelas_credito pc
      JOIN vendas v ON v.id = pc.venda_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY
        CASE WHEN pc.status IN ('PENDENTE', 'ATRASADA') THEN 0 ELSE 1 END ASC,
        CASE WHEN pc.status IN ('PENDENTE', 'ATRASADA') THEN date(pc.data_vencimento) END ASC,
        pc.id DESC
    `).all(...params);

    return rows.map(enrichParcelaRow);
  }

  /**
   * Agrupa parcelas de um cliente por data de vencimento e situação (ABERTA / PAGA / CANCELADA),
   * consolidando parcelas distintas que vencem no mesmo dia em uma única entrada com detalhamento.
   */
  groupParcelasByDueDate(parcelas = []) {
    const groupsMap = new Map();

    for (const raw of parcelas) {
      const p = raw.valor_restante !== undefined ? raw : enrichParcelaRow(raw);
      const isOpen = p.status === 'PENDENTE' || p.status === 'ATRASADA';
      const bucket = isOpen ? 'ABERTA' : p.status;
      const key = `${p.cliente_id ?? ''}:${p.data_vencimento}:${bucket}`;

      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          grupo_key: key,
          bucket,
          cliente_id: p.cliente_id ?? null,
          data_vencimento: p.data_vencimento,
          parcelas: []
        });
      }
      groupsMap.get(key).parcelas.push(p);
    }

    const bucketOrder = { ABERTA: 0, PAGA: 1, CANCELADA: 2 };

    return Array.from(groupsMap.values())
      .map(group => {
        const items = group.parcelas.slice().sort((a, b) => a.id - b.id);
        const sumOriginalCents = items.reduce((acc, i) => acc + toCents(i.valor_original ?? i.valor), 0);
        const sumPagoCents = items.reduce((acc, i) => acc + toCents(i.valor_pago || 0), 0);
        const sumRestanteCents = items.reduce((acc, i) => acc + toCents(i.valor_restante || 0), 0);
        const vendaIds = [...new Set(items.map(i => i.venda_id))];
        const status = group.bucket === 'ABERTA'
          ? (items.some(i => i.status === 'ATRASADA') ? 'ATRASADA' : 'PENDENTE')
          : group.bucket;

        return {
          grupo_key: group.grupo_key,
          bucket: group.bucket,
          cliente_id: group.cliente_id,
          data_vencimento: group.data_vencimento,
          status,
          agrupada: items.length > 1,
          quantidade_parcelas: items.length,
          parcela_ids: items.map(i => i.id),
          venda_ids: vendaIds,
          valor_original: fromCents(sumOriginalCents),
          valor_pago: fromCents(sumPagoCents),
          valor_restante: fromCents(sumRestanteCents),
          valor: group.bucket === 'ABERTA' ? fromCents(sumRestanteCents) : fromCents(sumOriginalCents),
          parcialmente_paga: group.bucket === 'ABERTA' && sumPagoCents > 0 && sumRestanteCents > 0,
          parcelas: items
        };
      })
      .sort((a, b) => {
        const bo = (bucketOrder[a.bucket] ?? 9) - (bucketOrder[b.bucket] ?? 9);
        if (bo !== 0) return bo;
        if (a.bucket === 'ABERTA') {
          return String(a.data_vencimento).localeCompare(String(b.data_vencimento));
        }
        return String(b.data_vencimento).localeCompare(String(a.data_vencimento));
      });
  }

  /**
   * Lista parcelas agrupadas por vencimento de um cliente
   */
  getClientParcelasGrouped(clienteId, { status = null } = {}) {
    const parcelas = this.getClientParcelas(clienteId, { status });
    return this.groupParcelasByDueDate(parcelas);
  }

  /**
   * Histórico de recebimentos do crediário (avulsos e baixas) do cliente
   */
  getClientCrediarioPagamentos(clienteId, { limit = 50 } = {}) {
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const pagamentos = this.db.prepare(`
      SELECT
        cp.id, cp.cliente_id, cp.usuario_id, cp.valor_total,
        cp.forma_pagamento, cp.observacao, cp.criado_em,
        COALESCE(u.nome, 'Operador') as operador_nome
      FROM crediario_pagamentos cp
      LEFT JOIN usuarios u ON u.id = cp.usuario_id
      WHERE cp.cliente_id = ?
      ORDER BY cp.id DESC
      LIMIT ?
    `).all(clienteId, limitNum);

    if (!pagamentos.length) return [];

    const allocStmt = this.db.prepare(`
      SELECT
        a.id, a.pagamento_id, a.parcela_id, a.valor_aplicado,
        a.saldo_parcela_antes, a.saldo_parcela_depois, a.quitou_parcela,
        pc.venda_id, pc.numero_parcela, pc.total_parcelas, pc.data_vencimento,
        v.status as venda_status
      FROM crediario_pagamento_alocacoes a
      JOIN parcelas_credito pc ON pc.id = a.parcela_id
      JOIN vendas v ON v.id = pc.venda_id
      WHERE a.pagamento_id = ?
      ORDER BY a.id ASC
    `);

    return pagamentos.map(pag => ({
      ...pag,
      alocacoes: allocStmt.all(pag.id).map(a => ({
        ...a,
        quitou: a.quitou_parcela === 1
      }))
    }));
  }

  /**
   * Dá baixa (pagamento integral do saldo restante) de uma parcela
   */
  payParcela(parcelaId, usuarioBaixaId, { forma_pagamento = null, observacao = null } = {}) {
    const formaNorm = normalizeFormaPagamento(forma_pagamento);
    const obsNorm = normalizeObservacao(observacao);

    return this.db.transaction(() => {
      const parcela = this.db.prepare('SELECT * FROM parcelas_credito WHERE id = ?').get(parcelaId);
      if (!parcela) throw new Error('Parcela não encontrada.');
      if (parcela.status === 'PAGA') throw new Error('Esta parcela já foi paga.');
      const venda = this.db.prepare('SELECT status FROM vendas WHERE id = ?').get(parcela.venda_id);
      if (parcela.status === 'CANCELADA' || venda?.status !== 'CONCLUIDA') {
        throw new Error('A parcela pertence a uma venda cancelada ou estornada.');
      }

      const valorCents = toCents(parcela.valor, 'Valor da parcela');
      const pagoAntesCents = Math.min(valorCents, toCents(parcela.valor_pago || 0, 'Valor pago'));
      const restanteCents = valorCents - pagoAntesCents;
      if (restanteCents <= 0) throw new Error('Esta parcela já foi paga.');

      this.db.prepare(`
        UPDATE parcelas_credito
        SET valor_pago = valor, status = 'PAGA', data_pagamento = CURRENT_TIMESTAMP, usuario_baixa_id = ?
        WHERE id = ?
      `).run(usuarioBaixaId, parcelaId);

      const pagamentoId = this.db.prepare(`
        INSERT INTO crediario_pagamentos (cliente_id, usuario_id, valor_total, forma_pagamento, observacao)
        VALUES (?, ?, ?, ?, ?)
      `).run(parcela.cliente_id, usuarioBaixaId, fromCents(restanteCents), formaNorm, obsNorm || `Baixa da parcela #${parcelaId}`).lastInsertRowid;

      this.db.prepare(`
        INSERT INTO crediario_pagamento_alocacoes (
          pagamento_id, parcela_id, valor_aplicado, saldo_parcela_antes, saldo_parcela_depois, quitou_parcela
        ) VALUES (?, ?, ?, ?, 0, 1)
      `).run(pagamentoId, parcelaId, fromCents(restanteCents), fromCents(restanteCents));

      this.db.prepare(`
        INSERT INTO auditoria_logs (usuario_id, modulo, acao, detalhes)
        VALUES (?, 'CREDIARIO', 'BAIXA_PARCELA', ?)
      `).run(usuarioBaixaId, JSON.stringify({
        pagamento_id: pagamentoId,
        parcela_id: parcelaId,
        cliente_id: parcela.cliente_id,
        venda_id: parcela.venda_id,
        valor_pago: fromCents(restanteCents)
      }));

      return {
        mensagem: 'Parcela baixada com sucesso.',
        parcela_id: parcelaId,
        pagamento_id: pagamentoId,
        valor_pago: fromCents(restanteCents)
      };
    }).immediate();
  }

  /**
   * Dá baixa atômica em um lote de parcelas (ex: parcelas agrupadas do mesmo vencimento)
   */
  payParcelasBatch(parcelaIds, usuarioBaixaId, { forma_pagamento = null, observacao = null } = {}) {
    if (!Array.isArray(parcelaIds) || parcelaIds.length === 0) {
      throw new Error('Informe ao menos uma parcela para dar baixa.');
    }
    const uniqueIds = [...new Set(parcelaIds.map(id => positiveInteger(id, 'Parcela')))];
    const formaNorm = normalizeFormaPagamento(forma_pagamento);
    const obsNorm = normalizeObservacao(observacao);

    return this.db.transaction(() => {
      const placeholders = uniqueIds.map(() => '?').join(',');
      const rows = this.db.prepare(`
        SELECT pc.*, v.status as venda_status
        FROM parcelas_credito pc
        JOIN vendas v ON v.id = pc.venda_id
        WHERE pc.id IN (${placeholders})
        ORDER BY date(pc.data_vencimento) ASC, pc.id ASC
      `).all(...uniqueIds);

      if (rows.length !== uniqueIds.length) {
        throw new Error('Uma ou mais parcelas informadas não foram encontradas.');
      }

      const clienteId = rows[0].cliente_id;
      let totalCents = 0;
      const prepared = rows.map(row => {
        if (row.cliente_id !== clienteId) {
          throw new Error('Todas as parcelas do lote devem pertencer ao mesmo cliente.');
        }
        if (row.status === 'PAGA') {
          throw new Error(`A parcela #${row.id} já foi paga.`);
        }
        if (row.status === 'CANCELADA' || row.venda_status !== 'CONCLUIDA') {
          throw new Error(`A parcela #${row.id} pertence a uma venda cancelada ou estornada.`);
        }
        const valorCents = toCents(row.valor, 'Valor da parcela');
        const pagoAntesCents = Math.min(valorCents, toCents(row.valor_pago || 0, 'Valor pago'));
        const restanteCents = valorCents - pagoAntesCents;
        if (restanteCents <= 0) {
          throw new Error(`A parcela #${row.id} já está quitada.`);
        }
        totalCents += restanteCents;
        return { ...row, valorCents, pagoAntesCents, restanteCents };
      });

      const pagamentoId = this.db.prepare(`
        INSERT INTO crediario_pagamentos (cliente_id, usuario_id, valor_total, forma_pagamento, observacao)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        clienteId,
        usuarioBaixaId,
        fromCents(totalCents),
        formaNorm,
        obsNorm || `Baixa agrupada de ${prepared.length} parcela(s)`
      ).lastInsertRowid;

      const updateStmt = this.db.prepare(`
        UPDATE parcelas_credito
        SET valor_pago = valor, status = 'PAGA', data_pagamento = CURRENT_TIMESTAMP, usuario_baixa_id = ?
        WHERE id = ?
      `);
      const allocStmt = this.db.prepare(`
        INSERT INTO crediario_pagamento_alocacoes (
          pagamento_id, parcela_id, valor_aplicado, saldo_parcela_antes, saldo_parcela_depois, quitou_parcela
        ) VALUES (?, ?, ?, ?, 0, 1)
      `);

      const alocacoes = [];
      for (const p of prepared) {
        updateStmt.run(usuarioBaixaId, p.id);
        allocStmt.run(pagamentoId, p.id, fromCents(p.restanteCents), fromCents(p.restanteCents));
        alocacoes.push({
          parcela_id: p.id,
          venda_id: p.venda_id,
          numero_parcela: p.numero_parcela,
          total_parcelas: p.total_parcelas,
          data_vencimento: p.data_vencimento,
          valor_aplicado: fromCents(p.restanteCents),
          saldo_antes: fromCents(p.restanteCents),
          saldo_depois: 0,
          quitou: true
        });
      }

      this.db.prepare(`
        INSERT INTO auditoria_logs (usuario_id, modulo, acao, detalhes)
        VALUES (?, 'CREDIARIO', 'BAIXA_PARCELAS_AGRUPADAS', ?)
      `).run(usuarioBaixaId, JSON.stringify({
        pagamento_id: pagamentoId,
        cliente_id: clienteId,
        parcela_ids: prepared.map(p => p.id),
        valor_total: fromCents(totalCents),
        forma_pagamento: formaNorm
      }));

      const clienteAtualizado = this.getClientById(clienteId);
      return {
        mensagem: `${prepared.length} parcela(s) baixada(s) com sucesso.`,
        pagamento_id: pagamentoId,
        cliente_id: clienteId,
        quantidade_parcelas: prepared.length,
        parcela_ids: prepared.map(p => p.id),
        valor_total: fromCents(totalCents),
        saldo_devedor_restante: clienteAtualizado?.saldo_devedor ?? 0,
        alocacoes
      };
    }).immediate();
  }

  /**
   * Recebe um valor avulso no crediário do cliente, abatendo/quitando parcelas em aberto
   * em ordem cronológica de vencimento (descontando nas parcelas seguintes se o valor for maior).
   */
  receiveAvulsoPayment({
    cliente_id,
    valor,
    usuario_id,
    forma_pagamento = null,
    observacao = null,
    data_vencimento_inicial = null
  }) {
    const clienteIdNum = positiveInteger(cliente_id, 'Cliente');
    const valorCents = toCents(valor, 'Valor recebido');
    if (valorCents <= 0) {
      throw new Error('Informe um valor maior que zero para receber.');
    }
    const formaNorm = normalizeFormaPagamento(forma_pagamento);
    const obsNorm = normalizeObservacao(observacao);
    const dataInicialNorm = data_vencimento_inicial && /^\d{4}-\d{2}-\d{2}$/.test(String(data_vencimento_inicial))
      ? String(data_vencimento_inicial)
      : null;

    return this.db.transaction(() => {
      const client = this.db.prepare('SELECT id, nome FROM clientes WHERE id = ?').get(clienteIdNum);
      if (!client) {
        throw new Error('Cliente não encontrado.');
      }

      this.updateOverdueParcelas();

      const openRows = this.db.prepare(`
        SELECT pc.*
        FROM parcelas_credito pc
        JOIN vendas v ON v.id = pc.venda_id
        WHERE pc.cliente_id = ?
          AND pc.status IN ('PENDENTE', 'ATRASADA')
          AND v.status = 'CONCLUIDA'
        ORDER BY date(pc.data_vencimento) ASC, pc.id ASC
      `).all(clienteIdNum);

      const openParcelas = openRows
        .map(row => {
          const valorParcelaCents = toCents(row.valor, 'Valor da parcela');
          const pagoAntesCents = Math.min(valorParcelaCents, toCents(row.valor_pago || 0, 'Valor pago'));
          const restanteCents = valorParcelaCents - pagoAntesCents;
          return { ...row, valorParcelaCents, pagoAntesCents, restanteCents };
        })
        .filter(p => p.restanteCents > 0);

      if (openParcelas.length === 0) {
        throw new Error('Este cliente não possui parcelas em aberto no crediário.');
      }

      const saldoTotalCents = openParcelas.reduce((acc, p) => acc + p.restanteCents, 0);
      if (valorCents > saldoTotalCents) {
        const valorFmt = fromCents(valorCents).toFixed(2).replace('.', ',');
        const saldoFmt = fromCents(saldoTotalCents).toFixed(2).replace('.', ',');
        throw new Error(`O valor informado (R$ ${valorFmt}) excede o saldo devedor em aberto do cliente (R$ ${saldoFmt}).`);
      }

      // Se um vencimento inicial específico foi selecionado, aplica a partir dele em diante
      // e, havendo excedente, continua nas demais parcelas anteriores em ordem cronológica.
      const orderedParcelas = dataInicialNorm
        ? [
            ...openParcelas.filter(p => p.data_vencimento >= dataInicialNorm),
            ...openParcelas.filter(p => p.data_vencimento < dataInicialNorm)
          ]
        : openParcelas;

      const pagamentoId = this.db.prepare(`
        INSERT INTO crediario_pagamentos (cliente_id, usuario_id, valor_total, forma_pagamento, observacao)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        clienteIdNum,
        usuario_id,
        fromCents(valorCents),
        formaNorm,
        obsNorm || 'Recebimento avulso no crediário'
      ).lastInsertRowid;

      const updateQuitadaStmt = this.db.prepare(`
        UPDATE parcelas_credito
        SET valor_pago = valor, status = 'PAGA', data_pagamento = CURRENT_TIMESTAMP, usuario_baixa_id = ?
        WHERE id = ?
      `);
      const updateParcialStmt = this.db.prepare(`
        UPDATE parcelas_credito
        SET valor_pago = ?, data_pagamento = CURRENT_TIMESTAMP, usuario_baixa_id = ?
        WHERE id = ?
      `);
      const allocStmt = this.db.prepare(`
        INSERT INTO crediario_pagamento_alocacoes (
          pagamento_id, parcela_id, valor_aplicado, saldo_parcela_antes, saldo_parcela_depois, quitou_parcela
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);

      let remainingToAllocate = valorCents;
      const alocacoes = [];

      for (const p of orderedParcelas) {
        if (remainingToAllocate <= 0) break;

        const aplicadoCents = Math.min(remainingToAllocate, p.restanteCents);
        const novoPagoCents = p.pagoAntesCents + aplicadoCents;
        const saldoDepoisCents = p.valorParcelaCents - novoPagoCents;
        const quitou = saldoDepoisCents === 0;

        if (quitou) {
          updateQuitadaStmt.run(usuario_id, p.id);
        } else {
          updateParcialStmt.run(fromCents(novoPagoCents), usuario_id, p.id);
        }

        allocStmt.run(
          pagamentoId,
          p.id,
          fromCents(aplicadoCents),
          fromCents(p.restanteCents),
          fromCents(saldoDepoisCents),
          quitou ? 1 : 0
        );

        alocacoes.push({
          parcela_id: p.id,
          venda_id: p.venda_id,
          numero_parcela: p.numero_parcela,
          total_parcelas: p.total_parcelas,
          data_vencimento: p.data_vencimento,
          valor_original: fromCents(p.valorParcelaCents),
          valor_aplicado: fromCents(aplicadoCents),
          saldo_antes: fromCents(p.restanteCents),
          saldo_depois: fromCents(saldoDepoisCents),
          quitou
        });

        remainingToAllocate -= aplicadoCents;
      }

      const parcelasQuitadas = alocacoes.filter(a => a.quitou).length;
      const parcelasAbatidas = alocacoes.filter(a => !a.quitou).length;
      const saldoDepoisTotalCents = saldoTotalCents - valorCents;

      this.db.prepare(`
        INSERT INTO auditoria_logs (usuario_id, modulo, acao, detalhes)
        VALUES (?, 'CREDIARIO', 'PAGAMENTO_AVULSO', ?)
      `).run(usuario_id, JSON.stringify({
        pagamento_id: pagamentoId,
        cliente_id: clienteIdNum,
        valor_recebido: fromCents(valorCents),
        forma_pagamento: formaNorm,
        observacao: obsNorm,
        parcelas_quitadas: parcelasQuitadas,
        parcelas_abatidas: parcelasAbatidas,
        saldo_devedor_antes: fromCents(saldoTotalCents),
        saldo_devedor_depois: fromCents(saldoDepoisTotalCents),
        alocacoes: alocacoes.map(a => ({
          parcela_id: a.parcela_id,
          valor_aplicado: a.valor_aplicado,
          quitou: a.quitou
        }))
      }));

      const partesResumo = [];
      if (parcelasQuitadas > 0) partesResumo.push(`${parcelasQuitadas} parcela(s) quitada(s)`);
      if (parcelasAbatidas > 0) partesResumo.push(`${parcelasAbatidas} parcela(s) abatida(s) parcialmente`);

      return {
        mensagem: `Recebimento de R$ ${fromCents(valorCents).toFixed(2).replace('.', ',')} registrado (${partesResumo.join(' e ')}).`,
        pagamento_id: pagamentoId,
        cliente_id: clienteIdNum,
        valor_recebido: fromCents(valorCents),
        forma_pagamento: formaNorm,
        observacao: obsNorm,
        parcelas_quitadas: parcelasQuitadas,
        parcelas_abatidas: parcelasAbatidas,
        saldo_devedor_antes: fromCents(saldoTotalCents),
        saldo_devedor_depois: fromCents(saldoDepoisTotalCents),
        alocacoes
      };
    }).immediate();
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
        COALESCE(SUM(CASE WHEN pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA') THEN ${OPEN_SALDO_CENTS_SQL} ELSE 0 END), 0) / 100.0 as saldo_devedor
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
   * Lista parcelas com vencimento próximo (em até X dias) ou em atraso,
   * agrupando parcelas distintas do mesmo cliente que vencem no mesmo dia.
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

    const rawRows = this.db.prepare(`
      SELECT 
        pc.id as parcela_id,
        pc.venda_id,
        pc.numero_parcela,
        pc.total_parcelas,
        pc.valor,
        COALESCE(pc.valor_pago, 0) as valor_pago,
        pc.data_vencimento,
        pc.status,
        c.id as cliente_id,
        c.nome as cliente_nome,
        c.apelido as cliente_apelido,
        c.telefone as cliente_telefone,
        c.cpf as cliente_cpf,
        v.total_liquido as venda_total,
        v.criado_em as venda_data,
        CAST(julianday(date(pc.data_vencimento)) - julianday(date('now', 'localtime')) AS INTEGER) as dias_para_vencimento
      FROM parcelas_credito pc
      JOIN clientes c ON c.id = pc.cliente_id
      JOIN vendas v ON v.id = pc.venda_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY pc.data_vencimento ASC, pc.id ASC
    `).all(...params);

    const groupsMap = new Map();

    for (const row of rawRows) {
      const valorOrigCents = toCents(row.valor, 'Valor da parcela');
      const pagoCents = Math.min(valorOrigCents, toCents(row.valor_pago || 0, 'Valor pago'));
      const restanteCents = Math.max(0, valorOrigCents - pagoCents);
      if (restanteCents <= 0) continue;

      const key = `${row.cliente_id}:${row.data_vencimento}`;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          grupo_key: key,
          cliente_id: row.cliente_id,
          cliente_nome: row.cliente_nome,
          cliente_apelido: row.cliente_apelido,
          cliente_telefone: row.cliente_telefone,
          cliente_cpf: row.cliente_cpf,
          data_vencimento: row.data_vencimento,
          dias_para_vencimento: row.dias_para_vencimento,
          parcelas: []
        });
      }

      groupsMap.get(key).parcelas.push({
        id: row.parcela_id,
        parcela_id: row.parcela_id,
        venda_id: row.venda_id,
        numero_parcela: row.numero_parcela,
        total_parcelas: row.total_parcelas,
        valor: fromCents(restanteCents),
        valor_original: fromCents(valorOrigCents),
        valor_pago: fromCents(pagoCents),
        valor_restante: fromCents(restanteCents),
        parcialmente_paga: pagoCents > 0 && restanteCents > 0,
        status: row.status,
        data_vencimento: row.data_vencimento,
        venda_total: row.venda_total,
        venda_data: row.venda_data
      });
    }

    return Array.from(groupsMap.values()).map(group => {
      const items = group.parcelas;
      const first = items[0];
      const sumOrigCents = items.reduce((acc, i) => acc + toCents(i.valor_original), 0);
      const sumPagoCents = items.reduce((acc, i) => acc + toCents(i.valor_pago), 0);
      const sumRestCents = items.reduce((acc, i) => acc + toCents(i.valor_restante), 0);
      const vendaIds = [...new Set(items.map(i => i.venda_id))];
      const uniqueSaleTotals = new Map();
      for (const item of items) {
        if (!uniqueSaleTotals.has(item.venda_id)) {
          uniqueSaleTotals.set(item.venda_id, toCents(item.venda_total || 0));
        }
      }
      const totalVendasCents = Array.from(uniqueSaleTotals.values()).reduce((acc, v) => acc + v, 0);
      const statusGrupo = items.some(i => i.status === 'ATRASADA') || group.dias_para_vencimento < 0
        ? 'ATRASADA'
        : 'PENDENTE';

      return {
        grupo_key: group.grupo_key,
        parcela_id: first.parcela_id,
        parcela_ids: items.map(i => i.parcela_id),
        venda_id: first.venda_id,
        venda_ids: vendaIds,
        numero_parcela: first.numero_parcela,
        total_parcelas: first.total_parcelas,
        quantidade_parcelas: items.length,
        agrupada: items.length > 1,
        valor: fromCents(sumRestCents),
        valor_original: fromCents(sumOrigCents),
        valor_pago: fromCents(sumPagoCents),
        valor_restante: fromCents(sumRestCents),
        parcialmente_paga: sumPagoCents > 0 && sumRestCents > 0,
        data_vencimento: group.data_vencimento,
        status: statusGrupo,
        cliente_id: group.cliente_id,
        cliente_nome: group.cliente_nome,
        cliente_apelido: group.cliente_apelido,
        cliente_telefone: group.cliente_telefone,
        cliente_cpf: group.cliente_cpf,
        venda_total: fromCents(totalVendasCents),
        dias_para_vencimento: group.dias_para_vencimento,
        parcelas: items
      };
    });
  }
}

