import crypto from 'node:crypto';
import { toCents, fromCents, positiveInteger, splitCents, allocateCents, validateCardFee } from '../utils/money.js';
import { getDatabase } from '../config/database.js';
import { PromotionService } from './promotionService.js';

export class SaleService {
  constructor(db = null) {
    this._customDb = db;
    this.promotionService = new PromotionService(db);
  }

  get db() {
    return this._customDb || getDatabase();
  }

  /**
   * Classifica automaticamente o acréscimo em Cartão vs Dinheiro/PIX/Loja
   * com precisão em centavos.
   */
  classifySurcharge({ extraCents = 0, forma_pagamento, pagamentos = [] }) {
    const extra = Math.max(0, Number(extraCents) || 0);
    if (extra <= 0) {
      return { cardExtra: 0, storeExtra: 0 };
    }

    if (String(forma_pagamento).startsWith('CARTAO_')) {
      return { cardExtra: extra, storeExtra: 0 };
    }

    if (['DINHEIRO', 'PIX', 'CREDITO_LOJA'].includes(forma_pagamento)) {
      return { cardExtra: 0, storeExtra: extra };
    }

    if (forma_pagamento === 'MULTIPLO' && Array.isArray(pagamentos) && pagamentos.length > 0) {
      let cardWeight = 0;
      let storeWeight = 0;
      for (const p of pagamentos) {
        const valCents = toCents(p.valor ?? 0, 'Pagamento');
        if (String(p.forma_pagamento).startsWith('CARTAO_')) {
          cardWeight += valCents;
        } else {
          storeWeight += valCents;
        }
      }

      if (cardWeight > 0 && storeWeight === 0) {
        return { cardExtra: extra, storeExtra: 0 };
      }
      if (storeWeight > 0 && cardWeight === 0) {
        return { cardExtra: 0, storeExtra: extra };
      }
      if (cardWeight > 0 && storeWeight > 0) {
        const [allocatedCard, allocatedStore] = allocateCents(extra, [cardWeight, storeWeight]);
        const safeCard = Math.min(allocatedCard, cardWeight);
        const safeStore = extra - safeCard;
        return { cardExtra: safeCard, storeExtra: safeStore };
      }
    }

    return { cardExtra: 0, storeExtra: extra };
  }

  /**
   * Finaliza uma venda utilizando transações atômicas ACID.
   * Em caso de qualquer erro ou estoque insuficiente, o SQLite desfaz 100%
   * das operações via Rollback automático.
   */
  createSale(input) {
    const { usuario_id, cliente_id = null, itens = [], forma_pagamento, pagamentos = [],
      parcelas = 1, valor_pago = null, acrescimo = 0, total_acrescimo = 0,
      acrescimo_cartao, acrescimo_loja, idempotency_key = null, a_prazo = false,
      usar_preco_prazo = false, exigir_cliente_parcelado = false } = input;
    if (!usuario_id) throw new Error('Usuário/Operador responsável pela venda é obrigatório.');
    if (!Array.isArray(itens) || !itens.length) throw new Error('A venda deve conter pelo menos um item.');
    const methods = ['DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'CREDITO_LOJA'];
    if (![...methods, 'MULTIPLO'].includes(forma_pagamento)) throw new Error('Forma de pagamento inválida.');
    const count = positiveInteger(parcelas, 'Parcelas');
    if (count > 120) throw new Error('Número de parcelas inválido.');
    if (['DINHEIRO', 'CARTAO_DEBITO'].includes(forma_pagamento) && count !== 1) throw new Error('Essa forma de pagamento não permite parcelamento.');
    if (!Array.isArray(pagamentos)) throw new Error('Lista de pagamentos inválida.');
    if ((forma_pagamento === 'CREDITO_LOJA' || (forma_pagamento === 'PIX' && (a_prazo === true || count > 1)) || (exigir_cliente_parcelado && (count > 1 || a_prazo === true))) && !cliente_id) throw new Error('Vendas parceladas ou a prazo exigem um cliente vinculado.');
    if (idempotency_key !== null && (typeof idempotency_key !== 'string' || !idempotency_key.trim() || idempotency_key.length > 128)) throw new Error('Identificador da venda inválido.');
    const requestHash = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');

    return this.db.transaction(() => {
      if (idempotency_key) {
        const previous = this.db.prepare('SELECT * FROM venda_requisicoes WHERE chave = ?').get(idempotency_key);
        if (previous) {
          if (previous.usuario_id !== usuario_id || previous.request_hash !== requestHash) throw new Error('Identificador já utilizado por uma venda diferente.');
          return JSON.parse(previous.resposta);
        }
      }
      const operator = this.db.prepare('SELECT nome, ativo FROM usuarios WHERE id = ?').get(usuario_id);
      if (!operator || operator.ativo !== 1) throw new Error('Operador inexistente ou inativo.');
      if (cliente_id) {
        const client = this.db.prepare('SELECT ativo FROM clientes WHERE id = ?').get(cliente_id);
        if (!client || client.ativo !== 1) throw new Error('Cliente inexistente ou inativo.');
      }
      const grouped = new Map();
      for (const item of itens) {
        if (!item?.produto_id) throw new Error('ID do produto não informado em um dos itens.');
        const quantity = positiveInteger(item.quantidade);
        const discount = toCents(item.desconto ?? 0, 'Desconto');
        const product = this.db.prepare('SELECT id, nome, categoria_id, preco_venda, preco_custo, parcelas_prazo, valor_parcela_prazo, quantidade_estoque, ativo FROM produtos WHERE id = ?').get(item.produto_id);
        if (!product || product.ativo !== 1) throw new Error('Produto não encontrado ou inativo: ' + item.produto_id);
        const unit = toCents(product.preco_venda, 'Preço');
        const prazoParcelas = product.parcelas_prazo && Number(product.parcelas_prazo) >= 1 ? Number(product.parcelas_prazo) : 0;
        const prazoValorParcelaCents = product.valor_parcela_prazo && Number(product.valor_parcela_prazo) > 0 ? toCents(product.valor_parcela_prazo, 'Valor da parcela a prazo') : 0;
        const unitPrazoExtra = (prazoParcelas >= 1 && prazoValorParcelaCents > 0)
          ? Math.max(0, prazoParcelas * prazoValorParcelaCents - unit)
          : 0;
        const applyItemPrazo = Boolean(usar_preco_prazo || item.usar_preco_prazo);
        const effectiveDiscount = discount || toCents(this.promotionService.calculateBestDiscount(product.id, product.categoria_id, product.preco_venda).desconto) * quantity;
        if (effectiveDiscount > unit * quantity) throw new Error('O desconto não pode superar o valor do item.');
        const row = grouped.get(product.id) || { product, quantity: 0, discount: 0, unit, prazoExtra: 0, unitPrazoExtra };
        row.quantity += quantity;
        row.discount += effectiveDiscount;
        if (applyItemPrazo) {
          row.prazoExtra += unitPrazoExtra * quantity;
        }
        if (!Number.isSafeInteger(row.quantity) || !Number.isSafeInteger(row.unit * row.quantity)) throw new Error('Quantidade ou valor excede o limite permitido.');
        if (row.quantity > product.quantidade_estoque) throw new Error('Estoque insuficiente para o produto "' + product.nome + '". Solicitado: ' + row.quantity + ', Disponível em estoque: ' + product.quantidade_estoque + '.');
        grouped.set(product.id, row);
      }
      const processed = [...grouped.values()].map(({ product, quantity, discount, unit }) => ({
        produto_id: product.id, nome: product.nome, quantidade: quantity,
        quantidade_anterior: product.quantidade_estoque, quantidade_nova: product.quantidade_estoque - quantity,
        preco_unitario: fromCents(unit), preco_custo_unitario: fromCents(toCents(product.preco_custo, 'Custo')),
        desconto_aplicado: fromCents(discount), desconto_base_centavos: discount, quantidade_base_desconto: quantity,
        subtotal: fromCents(unit * quantity - discount)
      }));
      const gross = [...grouped.values()].reduce((sum, row) => sum + row.unit * row.quantity, 0);
      const discount = [...grouped.values()].reduce((sum, row) => sum + row.discount, 0);
      const autoPrazoExtra = [...grouped.values()].reduce((sum, row) => sum + row.prazoExtra, 0);

      let cardExtra = 0, storeExtra = 0;
      const explicitCardCents = acrescimo_cartao !== undefined && acrescimo_cartao !== null ? toCents(acrescimo_cartao, 'Acréscimo de cartão') : 0;
      const explicitStoreCents = acrescimo_loja !== undefined && acrescimo_loja !== null ? toCents(acrescimo_loja, 'Acréscimo da loja') : 0;
      const rawExtraCents = toCents(acrescimo || total_acrescimo || 0, 'Acréscimo') || autoPrazoExtra;

      if (explicitCardCents > 0 || explicitStoreCents > 0) {
        cardExtra = explicitCardCents;
        storeExtra = explicitStoreCents;
      } else if (rawExtraCents > 0) {
        const classified = this.classifySurcharge({
          extraCents: rawExtraCents,
          forma_pagamento,
          pagamentos
        });
        cardExtra = classified.cardExtra;
        storeExtra = classified.storeExtra;
      }
      const total = gross - discount + cardExtra + storeExtra;
      if (!Number.isSafeInteger(total)) throw new Error('Valor da venda excede o limite permitido.');
      let change = 0;
      if (forma_pagamento === 'DINHEIRO' && valor_pago !== null && valor_pago !== undefined) {
        const paid = toCents(valor_pago, 'Valor recebido');
        if (paid < total) throw new Error('Valor pago em dinheiro é inferior ao total da venda.');
        change = paid - total;
      }
      const detail = pagamentos.length ? pagamentos.map(p => ({ ...p })).filter(p => !(total === 0 && pagamentos.length === 1 && forma_pagamento !== 'MULTIPLO' && p.forma_pagamento === forma_pagamento && toCents(p.valor, 'Pagamento') === 0)) : (total > 0 ? [{ forma_pagamento, valor: fromCents(total), parcelas: count, a_prazo }] : []);
      if (forma_pagamento === 'MULTIPLO' && !detail.length) throw new Error('Informe os pagamentos da venda.');
      let paidSum = 0;
      const paymentRows = detail.map(p => {
        if (!methods.includes(p.forma_pagamento)) throw new Error('Forma de pagamento do detalhamento inválida.');
        if (forma_pagamento !== 'MULTIPLO' && p.forma_pagamento !== forma_pagamento) throw new Error('Detalhamento incompatível com a forma de pagamento.');
        const cents = toCents(p.valor, 'Pagamento');
        if (cents <= 0) throw new Error('Pagamento deve ser maior que zero.');
        const installments = positiveInteger(p.parcelas ?? (forma_pagamento === 'MULTIPLO' ? 1 : count), 'Parcelas');
        if (installments > 120 || (['DINHEIRO', 'CARTAO_DEBITO'].includes(p.forma_pagamento) && installments !== 1)) throw new Error('Parcelamento inválido.');
        const onCredit = p.forma_pagamento === 'CREDITO_LOJA' || (p.forma_pagamento === 'PIX' && (installments > 1 || p.a_prazo === true || a_prazo === true));
        if ((onCredit || (exigir_cliente_parcelado && (installments > 1 || p.a_prazo === true))) && !cliente_id) throw new Error('Vendas parceladas ou a prazo exigem um cliente vinculado.');
        paidSum += cents;
        return { ...p, cents, installments, onCredit };
      });
      if (paidSum !== total) throw new Error('A soma dos pagamentos não corresponde ao total da venda.');
      validateCardFee(cardExtra, paymentRows);

      const id = this.db.prepare("INSERT INTO vendas(usuario_id,operador_nome,cliente_id,total_bruto,total_desconto,total_acrescimo,acrescimo_cartao,acrescimo_loja,total_liquido,forma_pagamento,parcelas,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,'CONCLUIDA')").run(usuario_id, operator.nome, cliente_id, fromCents(gross), fromCents(discount), fromCents(cardExtra + storeExtra), fromCents(cardExtra), fromCents(storeExtra), fromCents(total), forma_pagamento, count).lastInsertRowid;
      for (const item of processed) {
        this.db.prepare('INSERT INTO itens_venda(venda_id,produto_id,quantidade,preco_unitario,preco_custo_unitario,desconto_aplicado,desconto_base_centavos,quantidade_base_desconto,subtotal) VALUES(?,?,?,?,?,?,?,?,?)').run(id,item.produto_id,item.quantidade,item.preco_unitario,item.preco_custo_unitario,item.desconto_aplicado,item.desconto_base_centavos,item.quantidade_base_desconto,item.subtotal);
        this.db.prepare('UPDATE produtos SET quantidade_estoque = ?, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?').run(item.quantidade_nova,item.produto_id);
        this.db.prepare("INSERT INTO movimentacoes_estoque(produto_id,tipo,quantidade,quantidade_anterior,quantidade_nova,motivo,usuario_id) VALUES(?,'VENDA',?,?,?,?,?)").run(item.produto_id,item.quantidade,item.quantidade_anterior,item.quantidade_nova,'Venda PDV #' + id,usuario_id);
      }
      for (const payment of paymentRows) {
        const paymentId = this.db.prepare('INSERT INTO venda_pagamentos(venda_id,forma_pagamento,valor,parcelas,a_prazo) VALUES(?,?,?,?,?)').run(id,payment.forma_pagamento,fromCents(payment.cents),payment.installments,payment.onCredit ? 1 : 0).lastInsertRowid;
        if (payment.onCredit) {
          splitCents(payment.cents,payment.installments).forEach((cents,index) => {
            const today = new Date();
            const day = today.getDate();
            const due = new Date(today.getFullYear(), today.getMonth() + index + 1, 1);
            due.setDate(Math.min(day, new Date(due.getFullYear(), due.getMonth() + 1, 0).getDate()));
            const date = due.getFullYear() + '-' + String(due.getMonth()+1).padStart(2,'0') + '-' + String(due.getDate()).padStart(2,'0');
            this.db.prepare("INSERT INTO parcelas_credito(venda_id,cliente_id,numero_parcela,total_parcelas,valor,data_vencimento,status,venda_pagamento_id) VALUES(?,?,?,?,?,?,'PENDENTE',?)").run(id,cliente_id,index+1,payment.installments,fromCents(cents),date,paymentId);
          });
        }
      }
      const result = { id, venda_id: id, cliente_id, total_bruto: fromCents(gross), total_desconto: fromCents(discount), total_acrescimo: fromCents(cardExtra+storeExtra), acrescimo_cartao: fromCents(cardExtra), acrescimo_loja: fromCents(storeExtra), liquido_loja: fromCents(gross-discount+storeExtra), total_liquido: fromCents(total), forma_pagamento, parcelas: count, troco: fromCents(change), itens: processed };
      if (idempotency_key) this.db.prepare('INSERT INTO venda_requisicoes(chave,usuario_id,request_hash,venda_id,resposta) VALUES(?,?,?,?,?)').run(idempotency_key,usuario_id,requestHash,id,JSON.stringify(result));
      return result;
    }).immediate();
  }

  /**
   * Estorno / Reembolso de Venda com devolução atômica de estoque (ACID)
   */
  refundSale({ venda_id, motivo, admin_id }) {
    if (!venda_id) throw new Error('ID da venda para estorno é obrigatório.');
    if (!motivo || !motivo.trim()) throw new Error('O motivo do estorno é obrigatório.');
    if (!admin_id) throw new Error('Administrador responsável é obrigatório.');

    return this.db.transaction(() => {
      const venda = this.db.prepare('SELECT * FROM vendas WHERE id = ?').get(venda_id);
      if (!venda) {
        throw new Error('Venda não encontrada.');
      }

      if (venda.status !== 'CONCLUIDA') {
        throw new Error('Esta venda já foi estornada anteriormente.');
      }

      // 1. Atualiza status da venda para ESTORNADA
      this.db.prepare(`UPDATE vendas SET status = 'ESTORNADA' WHERE id = ?`).run(venda_id);

      this.db.prepare("UPDATE parcelas_credito SET status = 'CANCELADA' WHERE venda_id = ?").run(venda_id);

      // 2. Insere registro de devolução contábil
      this.db.prepare(`
        INSERT INTO devolucoes (venda_id, usuario_admin_id, motivo, valor_estornado)
        VALUES (?, ?, ?, ?)
      `).run(venda_id, admin_id, motivo.trim(), venda.total_liquido);

      // 3. Devolve os itens ao estoque e registra movimentações de auditoria
      const itens = this.db.prepare('SELECT * FROM itens_venda WHERE venda_id = ?').all(venda_id);

      const updateEstoque = this.db.prepare(`
        UPDATE produtos
        SET quantidade_estoque = quantidade_estoque + ?, atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `);

      const insertMovimentacao = this.db.prepare(`
        INSERT INTO movimentacoes_estoque (
          produto_id, tipo, quantidade, quantidade_anterior, quantidade_nova, motivo, usuario_id
        ) VALUES (?, 'ESTORNO', ?, ?, ?, ?, ?)
      `);

      const selectProduto = this.db.prepare('SELECT id, nome, quantidade_estoque FROM produtos WHERE id = ?');

      for (const item of itens) {
        const prod = selectProduto.get(item.produto_id);
        const qtdAnterior = prod ? prod.quantidade_estoque : 0;
        const qtdNova = qtdAnterior + item.quantidade;

        updateEstoque.run(item.quantidade, item.produto_id);

        insertMovimentacao.run(
          item.produto_id,
          item.quantidade,
          qtdAnterior,
          qtdNova,
          `Estorno Venda #${venda_id}: ${motivo.trim()}`,
          admin_id
        );
      }

      return {
        venda_id,
        status: 'ESTORNADA',
        valor_estornado: venda.total_liquido,
        itens_devolvidos: itens.length,
        motivo: motivo.trim()
      };
    })();
  }

  /**
   * Busca os dados completos de uma venda pelo ID
   */
  getSaleById(id) {
    const venda = this.db.prepare(`
      SELECT 
        v.id, v.usuario_id, COALESCE(v.operador_nome, u.nome, 'Caixa') as operador_nome,
        v.cliente_id, cl.nome as cliente_nome, cl.cpf as cliente_cpf, cl.telefone as cliente_telefone, cl.apelido as cliente_apelido,
        v.total_bruto, v.total_desconto, COALESCE(v.total_acrescimo, 0) as total_acrescimo,
        COALESCE(v.acrescimo_cartao, 0) as acrescimo_cartao,
        COALESCE(v.acrescimo_loja, 0) as acrescimo_loja,
        ROUND(v.total_bruto - v.total_desconto + COALESCE(v.acrescimo_loja, 0), 2) as liquido_loja,
        v.total_liquido,
        v.forma_pagamento, v.parcelas, v.status, v.criado_em
      FROM vendas v
      LEFT JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN clientes cl ON cl.id = v.cliente_id
      WHERE v.id = ?
    `).get(id);

    if (!venda) return null;

    const itens = this.db.prepare(`
      SELECT 
        iv.id, iv.produto_id, 
        COALESCE(p.nome, 'Produto') as nome,
        COALESCE(p.nome, 'Produto') as produto_nome, 
        p.imagem_path,
        iv.quantidade, iv.preco_unitario, iv.desconto_aplicado, iv.desconto_base_centavos, iv.quantidade_base_desconto, iv.subtotal
      FROM itens_venda iv
      LEFT JOIN produtos p ON p.id = iv.produto_id
      WHERE iv.venda_id = ?
    `).all(id);

    const devolucao = this.db.prepare(`
      SELECT d.*, u.nome as admin_nome
      FROM devolucoes d
      LEFT JOIN usuarios u ON u.id = d.usuario_admin_id
      WHERE d.venda_id = ?
    `).get(id);

    const pagamentosDetalhe = this.db.prepare(`
      SELECT forma_pagamento, valor, COALESCE(parcelas, 1) as parcelas, a_prazo FROM venda_pagamentos WHERE venda_id = ? ORDER BY id ASC
    `).all(id);

    return { 
      ...venda, 
      itens, 
      pagamentos: pagamentosDetalhe,
      devolucao: devolucao || null,
      estorno: devolucao || null
    };
  }
}
