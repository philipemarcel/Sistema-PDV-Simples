import crypto from 'node:crypto';
import { toCents, fromCents, positiveInteger, splitCents, allocateCents, validateCardFee } from '../utils/money.js';
import { getDatabase } from '../config/database.js';
import { PromotionService } from './promotionService.js';

const RESTITUTION_METHODS = new Set(['DINHEIRO', 'PIX', 'CARTAO_ESTORNO', 'TRANSFERENCIA']);
const REFUND_ORIGINS = new Set(['HISTORICO_VENDAS', 'CREDIARIO_CLIENTE', 'DETALHES_VENDA']);

function normalizeRestitutionMethod(method) {
  const normalized = String(method || '').trim().toUpperCase();
  if (!RESTITUTION_METHODS.has(normalized)) {
    throw new Error('Forma de restituição inválida. Utilize Dinheiro, PIX, Estorno Cartão ou Transferência.');
  }
  return normalized;
}

function normalizeRefundOrigin(origin) {
  const normalized = String(origin || '').trim().toUpperCase();
  return REFUND_ORIGINS.has(normalized) ? normalized : 'HISTORICO_VENDAS';
}

function normalizeOptionalText(value, maxLength, label) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new Error(`${label} deve ter no máximo ${maxLength} caracteres.`);
  }
  return trimmed;
}

function normalizeIdempotencyKey(key) {
  if (key === null || key === undefined || key === '') return null;
  if (typeof key !== 'string' || !key.trim() || key.trim().length > 128) {
    throw new Error('Identificador de operação (idempotency_key) inválido.');
  }
  return key.trim();
}

function safeParseJson(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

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
   * Calcula em centavos a decomposição financeira exata de uma venda para estorno:
   * - valor_comercial (total_liquido)
   * - valor_divida_cancelada (saldo ainda em aberto nas parcelas PENDENTE/ATRASADA)
   * - valor_a_restituir (valores já pagos pelo cliente: à vista/cartão + baixas/abatimentos do crediário)
   * Sem dupla contagem mesmo em pedidos editados ou recebimentos compartilhados entre vendas.
   */
  _computeRefundBreakdown(venda) {
    const vendaId = venda.id;
    const totalComercialCents = toCents(venda.total_liquido, 'Total líquido');

    const pagamentos = this.db.prepare(`
      SELECT id, venda_id, forma_pagamento, valor, COALESCE(parcelas, 1) as parcelas, a_prazo
      FROM venda_pagamentos
      WHERE venda_id = ?
      ORDER BY id ASC
    `).all(vendaId);

    const parcelas = this.db.prepare(`
      SELECT
        id, venda_id, cliente_id, numero_parcela, total_parcelas,
        valor, COALESCE(valor_pago, 0) as valor_pago,
        data_vencimento, status, data_pagamento,
        venda_pagamento_id, substituida_edicao_id
      FROM parcelas_credito
      WHERE venda_id = ?
      ORDER BY id ASC
    `).all(vendaId);

    const alocacoesRaw = this.db.prepare(`
      SELECT
        a.id as alocacao_id,
        a.pagamento_id,
        a.parcela_id,
        a.valor_aplicado,
        cp.valor_total as pagamento_valor_total,
        cp.forma_pagamento,
        cp.observacao,
        cp.criado_em,
        pc.numero_parcela,
        pc.total_parcelas,
        pc.data_vencimento,
        pc.substituida_edicao_id,
        (
          SELECT COUNT(DISTINCT pc2.venda_id)
          FROM crediario_pagamento_alocacoes a2
          JOIN parcelas_credito pc2 ON pc2.id = a2.parcela_id
          WHERE a2.pagamento_id = a.pagamento_id
        ) as vendas_no_pagamento
      FROM crediario_pagamento_alocacoes a
      JOIN parcelas_credito pc ON pc.id = a.parcela_id
      JOIN crediario_pagamentos cp ON cp.id = a.pagamento_id
      WHERE pc.venda_id = ?
      ORDER BY a.id ASC
    `).all(vendaId);

    const openParcelas = parcelas.filter(p => p.status === 'PENDENTE' || p.status === 'ATRASADA');
    const paidParcelas = parcelas.filter(p => p.status === 'PAGA');

    let rawDividaAbertaCents = 0;
    const parcelasAbertasDetalhe = openParcelas.map(p => {
      const valorCents = toCents(p.valor, 'Valor da parcela');
      const pagoCents = Math.min(valorCents, toCents(p.valor_pago || 0, 'Valor pago'));
      const restanteCents = Math.max(0, valorCents - pagoCents);
      rawDividaAbertaCents += restanteCents;
      return {
        parcela_id: p.id,
        numero_parcela: p.numero_parcela,
        total_parcelas: p.total_parcelas,
        data_vencimento: p.data_vencimento,
        status: p.status,
        valor: fromCents(valorCents),
        valor_pago: fromCents(pagoCents),
        valor_restante: fromCents(restanteCents)
      };
    });

    const dividaCanceladaCents = Math.min(totalComercialCents, rawDividaAbertaCents);
    const valorARestituirCents = Math.max(0, totalComercialCents - dividaCanceladaCents);

    // Identifica pagamentos à vista/cartão no ato da venda vs pagamentos a prazo (financiados)
    const activeParcelas = parcelas.filter(p => p.status !== 'CANCELADA');
    const linkedPaymentIds = new Set(parcelas.map(p => p.venda_pagamento_id).filter(Boolean));
    const unlinkedActiveCents = activeParcelas
      .filter(p => p.venda_pagamento_id == null)
      .reduce((sum, p) => sum + toCents(p.valor, 'Valor da parcela'), 0);

    const knownCreditPayments = new Set();
    let knownUnlinkedCreditCents = 0;
    for (const p of pagamentos) {
      const isCredit = p.a_prazo === 1
        || p.forma_pagamento === 'CREDITO_LOJA'
        || (p.forma_pagamento === 'PIX' && Number(p.parcelas || 1) > 1)
        || linkedPaymentIds.has(p.id);
      if (isCredit) {
        knownCreditPayments.add(p.id);
        if (!linkedPaymentIds.has(p.id)) {
          knownUnlinkedCreditCents += toCents(p.valor, 'Pagamento');
        }
      }
    }

    // Reconcilia PIX 1x legado sem flag a_prazo caso corresponda a parcelas sem vínculo
    let remainingUnlinkedCreditCents = Math.max(0, unlinkedActiveCents - knownUnlinkedCreditCents);
    if (remainingUnlinkedCreditCents > 0) {
      const legacyPix = pagamentos.filter(p => !knownCreditPayments.has(p.id) && p.a_prazo == null && p.forma_pagamento === 'PIX' && Number(p.parcelas || 1) === 1);
      const legacyPixTotal = legacyPix.reduce((sum, p) => sum + toCents(p.valor, 'Pagamento'), 0);
      if (legacyPixTotal > 0 && legacyPixTotal === remainingUnlinkedCreditCents) {
        legacyPix.forEach(p => knownCreditPayments.add(p.id));
        remainingUnlinkedCreditCents = 0;
      }
    }

    const pagamentosAvista = [];
    let rawAvistaCents = 0;
    if (pagamentos.length > 0) {
      for (const p of pagamentos) {
        if (knownCreditPayments.has(p.id)) continue;
        const valCents = toCents(p.valor, 'Pagamento');
        rawAvistaCents += valCents;
        pagamentosAvista.push({
          forma_pagamento: p.forma_pagamento,
          valor: fromCents(valCents),
          valor_cents: valCents,
          parcelas: Number(p.parcelas || 1)
        });
      }
    } else if (parcelas.length === 0 && venda.forma_pagamento !== 'CREDITO_LOJA' && totalComercialCents > 0) {
      rawAvistaCents = totalComercialCents;
      pagamentosAvista.push({
        forma_pagamento: venda.forma_pagamento,
        valor: fromCents(totalComercialCents),
        valor_cents: totalComercialCents,
        parcelas: Number(venda.parcelas || 1)
      });
    }

    const recebidoAvistaCents = Math.min(valorARestituirCents, rawAvistaCents);

    // Recebimentos do crediário alocados especificamente a parcelas desta venda
    let recebidoCrediarioAlocadoCents = 0;
    const alocacoesCrediario = alocacoesRaw.map(a => {
      const appliedCents = toCents(a.valor_aplicado, 'Valor aplicado');
      recebidoCrediarioAlocadoCents += appliedCents;
      return {
        alocacao_id: a.alocacao_id,
        pagamento_id: a.pagamento_id,
        parcela_id: a.parcela_id,
        numero_parcela: a.numero_parcela,
        total_parcelas: a.total_parcelas,
        data_vencimento: a.data_vencimento,
        valor_aplicado: fromCents(appliedCents),
        valor_aplicado_cents: appliedCents,
        pagamento_valor_total: fromCents(toCents(a.pagamento_valor_total, 'Valor total do pagamento')),
        compartilhado: Number(a.vendas_no_pagamento || 1) > 1,
        vendas_no_pagamento: Number(a.vendas_no_pagamento || 1),
        forma_pagamento: a.forma_pagamento || null,
        observacao: a.observacao || null,
        criado_em: a.criado_em,
        parcela_substituida_edicao: a.substituida_edicao_id != null
      };
    });

    const esperadoCrediarioCents = Math.max(0, valorARestituirCents - recebidoAvistaCents);
    // Garante que parcelas legadas pagas antes de crediario_pagamento_alocacoes sejam contabilizadas sem inventar meio
    const recebidoCrediarioLegadoCents = Math.max(0, esperadoCrediarioCents - recebidoCrediarioAlocadoCents);
    const recebidoCrediarioTotalCents = esperadoCrediarioCents;

    // Sugestão inteligente de meio de restituição baseada na origem dos recebimentos
    const methodsObserved = new Set();
    pagamentosAvista.forEach(p => { if (p.forma_pagamento) methodsObserved.add(p.forma_pagamento); });
    alocacoesCrediario.forEach(a => { if (a.forma_pagamento) methodsObserved.add(a.forma_pagamento); });

    let formaRestituicaoSugerida = null;
    if (valorARestituirCents > 0) {
      if (methodsObserved.size === 1) {
        const only = [...methodsObserved][0];
        if (only === 'PIX') formaRestituicaoSugerida = 'PIX';
        else if (only === 'DINHEIRO') formaRestituicaoSugerida = 'DINHEIRO';
        else if (only === 'CARTAO_CREDITO' || only === 'CARTAO_DEBITO') formaRestituicaoSugerida = 'CARTAO_ESTORNO';
        else formaRestituicaoSugerida = 'DINHEIRO';
      } else if (methodsObserved.has('PIX') && !methodsObserved.has('CARTAO_CREDITO') && !methodsObserved.has('CARTAO_DEBITO')) {
        formaRestituicaoSugerida = 'PIX';
      } else {
        formaRestituicaoSugerida = 'DINHEIRO';
      }
    }

    const temCrediario = parcelas.length > 0
      || venda.forma_pagamento === 'CREDITO_LOJA'
      || pagamentos.some(p => p.forma_pagamento === 'CREDITO_LOJA' || p.a_prazo === 1);

    return {
      tem_crediario: temCrediario,
      total_comercial_cents: totalComercialCents,
      divida_cancelada_cents: dividaCanceladaCents,
      valor_a_restituir_cents: valorARestituirCents,
      recebido_avista_cents: recebidoAvistaCents,
      recebido_crediario_total_cents: recebidoCrediarioTotalCents,
      recebido_crediario_alocado_cents: Math.min(recebidoCrediarioTotalCents, recebidoCrediarioAlocadoCents),
      recebido_crediario_legado_cents: recebidoCrediarioLegadoCents,
      qtd_parcelas_totais: parcelas.length,
      qtd_parcelas_abertas: openParcelas.length,
      qtd_parcelas_pagas: paidParcelas.length,
      forma_restituicao_sugerida: formaRestituicaoSugerida,
      composicao: {
        tem_crediario: temCrediario,
        pagamentos_avista: pagamentosAvista.map(({ valor_cents, ...rest }) => rest),
        recebido_avista: fromCents(recebidoAvistaCents),
        recebido_crediario_total: fromCents(recebidoCrediarioTotalCents),
        recebido_crediario_alocado: fromCents(Math.min(recebidoCrediarioTotalCents, recebidoCrediarioAlocadoCents)),
        recebido_crediario_legado: fromCents(recebidoCrediarioLegadoCents),
        alocacoes_crediario: alocacoesCrediario.map(({ valor_aplicado_cents, ...rest }) => rest),
        parcelas_abertas_canceladas: parcelasAbertasDetalhe
      }
    };
  }

  /**
   * Prévia somente leitura de estorno para exibição transparente no modal (tanto no Crediário quanto no Histórico de Vendas).
   */
  previewRefund(vendaId) {
    const id = positiveInteger(vendaId, 'Venda');
    const venda = this.getSaleById(id);
    if (!venda) {
      throw new Error('Venda não encontrada.');
    }

    if (venda.status === 'ESTORNADA') {
      const dev = venda.devolucao || null;
      const saldoARestituir = dev ? dev.saldo_a_restituir : 0;
      const podeConfirmar = Boolean(
        dev && (dev.status_restituicao === 'PENDENTE' || dev.status_restituicao === 'PARCIAL') && saldoARestituir > 0
      );
      return {
        ja_estornada: true,
        venda_id: venda.id,
        cliente_id: venda.cliente_id,
        cliente_nome: venda.cliente_nome || null,
        forma_pagamento: venda.forma_pagamento,
        parcelas: venda.parcelas,
        status: venda.status,
        valor_comercial: venda.total_liquido,
        valor_divida_cancelada: dev?.valor_divida_cancelada ?? 0,
        valor_a_restituir: dev?.valor_a_restituir ?? 0,
        valor_restituido: dev?.valor_restituido ?? 0,
        saldo_a_restituir: saldoARestituir,
        status_restituicao: dev?.status_restituicao ?? 'DESCONHECIDA',
        pode_confirmar_restituicao: podeConfirmar,
        devolucao: dev,
        restituicoes: venda.restituicoes || [],
        composicao: dev?.composicao || null,
        itens: venda.itens || []
      };
    }

    if (venda.status !== 'CONCLUIDA') {
      throw new Error('Somente vendas concluídas podem ser estornadas.');
    }

    const breakdown = this._computeRefundBreakdown(venda);
    const selectProd = this.db.prepare('SELECT quantidade_estoque FROM produtos WHERE id = ?');
    const itensComEstoque = (venda.itens || []).map(item => {
      const prod = selectProd.get(item.produto_id);
      const estoqueAtual = prod ? Number(prod.quantidade_estoque || 0) : 0;
      return {
        produto_id: item.produto_id,
        nome: item.nome || item.produto_nome || 'Produto',
        quantidade: item.quantidade,
        subtotal: item.subtotal,
        estoque_atual: estoqueAtual,
        estoque_pos_estorno: estoqueAtual + item.quantidade
      };
    });

    return {
      ja_estornada: false,
      venda_id: venda.id,
      cliente_id: venda.cliente_id,
      cliente_nome: venda.cliente_nome || null,
      forma_pagamento: venda.forma_pagamento,
      parcelas: venda.parcelas,
      status: venda.status,
      tem_crediario: breakdown.tem_crediario,
      valor_comercial: fromCents(breakdown.total_comercial_cents),
      valor_divida_cancelada: fromCents(breakdown.divida_cancelada_cents),
      valor_a_restituir: fromCents(breakdown.valor_a_restituir_cents),
      valor_restituido: 0,
      saldo_a_restituir: fromCents(breakdown.valor_a_restituir_cents),
      status_restituicao_previsto: breakdown.valor_a_restituir_cents > 0 ? 'PENDENTE' : 'NAO_APLICAVEL',
      qtd_parcelas_totais: breakdown.qtd_parcelas_totais,
      qtd_parcelas_abertas: breakdown.qtd_parcelas_abertas,
      qtd_parcelas_pagas: breakdown.qtd_parcelas_pagas,
      forma_restituicao_sugerida: breakdown.forma_restituicao_sugerida,
      composicao: breakdown.composicao,
      itens: itensComEstoque
    };
  }

  /**
   * Estorno / Reembolso de Venda com devolução atômica de estoque (ACID),
   * cancelamento da dívida em aberto no crediário e apuração exata do valor a restituir.
   */
  refundSale({
    venda_id,
    motivo,
    admin_id,
    origem = 'HISTORICO_VENDAS',
    idempotency_key = null,
    restituicao = null
  }) {
    if (!venda_id) throw new Error('ID da venda para estorno é obrigatório.');
    const vendaIdNum = positiveInteger(venda_id, 'Venda');
    if (!motivo || !String(motivo).trim()) throw new Error('O motivo do estorno é obrigatório.');
    const motivoTrim = String(motivo).trim();
    if (motivoTrim.length > 300) throw new Error('O motivo do estorno deve ter no máximo 300 caracteres.');
    if (!admin_id) throw new Error('Administrador responsável é obrigatório.');
    const origemNorm = normalizeRefundOrigin(origem);
    const idempKey = normalizeIdempotencyKey(idempotency_key);

    return this.db.transaction(() => {
      if (idempKey) {
        const existingByKey = this.db.prepare('SELECT * FROM devolucoes WHERE idempotency_key = ?').get(idempKey);
        if (existingByKey) {
          if (existingByKey.venda_id !== vendaIdNum) {
            throw new Error('Identificador de estorno já utilizado em outra venda.');
          }
          const existingRest = this.db.prepare('SELECT * FROM devolucao_restituicoes WHERE devolucao_id = ? ORDER BY id ASC').all(existingByKey.id);
          const itensCount = this.db.prepare('SELECT COUNT(*) as n FROM itens_venda WHERE venda_id = ?').get(vendaIdNum)?.n || 0;
          const vendaRow = this.db.prepare('SELECT cliente_id FROM vendas WHERE id = ?').get(vendaIdNum);
          const aRestCents = toCents(existingByKey.valor_a_restituir || 0);
          const restCents = toCents(existingByKey.valor_restituido || 0);
          return {
            devolucao_id: existingByKey.id,
            venda_id: vendaIdNum,
            cliente_id: vendaRow?.cliente_id ?? null,
            status: 'ESTORNADA',
            valor_estornado: existingByKey.valor_estornado,
            valor_divida_cancelada: existingByKey.valor_divida_cancelada ?? 0,
            valor_a_restituir: fromCents(aRestCents),
            valor_restituido: fromCents(restCents),
            saldo_a_restituir: fromCents(Math.max(0, aRestCents - restCents)),
            status_restituicao: existingByKey.status_restituicao,
            itens_devolvidos: itensCount,
            motivo: existingByKey.motivo,
            origem: existingByKey.origem || origemNorm,
            restituicao_registrada: existingRest[0] || null,
            idempotente: true
          };
        }
      }

      const venda = this.db.prepare('SELECT * FROM vendas WHERE id = ?').get(vendaIdNum);
      if (!venda) {
        throw new Error('Venda não encontrada.');
      }

      if (venda.status !== 'CONCLUIDA') {
        throw new Error('Esta venda já foi estornada anteriormente.');
      }

      const breakdown = this._computeRefundBreakdown(venda);

      const confirmarRestituicaoAgora = Boolean(restituicao && restituicao.confirmar_agora === true);
      let valorRestituidoCents = 0;
      let statusRestituicao = breakdown.valor_a_restituir_cents > 0 ? 'PENDENTE' : 'NAO_APLICAVEL';
      let formaRestituicaoNorm = null;
      let referenciaNorm = null;
      let observacaoRestNorm = null;

      if (breakdown.valor_a_restituir_cents === 0) {
        if (confirmarRestituicaoAgora && restituicao.valor !== undefined && restituicao.valor !== null && restituicao.valor !== '' && toCents(restituicao.valor, 'Valor da restituição') > 0) {
          throw new Error('Esta venda não possui valor pago a restituir ao cliente.');
        }
      } else if (confirmarRestituicaoAgora) {
        formaRestituicaoNorm = normalizeRestitutionMethod(restituicao.forma_restituicao);
        referenciaNorm = normalizeOptionalText(restituicao.referencia, 120, 'A referência da restituição');
        observacaoRestNorm = normalizeOptionalText(restituicao.observacao, 250, 'A observação da restituição');
        const requestedCents = (restituicao.valor !== undefined && restituicao.valor !== null && restituicao.valor !== '')
          ? toCents(restituicao.valor, 'Valor da restituição')
          : breakdown.valor_a_restituir_cents;
        if (requestedCents <= 0) {
          throw new Error('O valor da restituição deve ser maior que zero.');
        }
        if (requestedCents > breakdown.valor_a_restituir_cents) {
          throw new Error('O valor da restituição excede o valor efetivamente pago pelo cliente nesta venda.');
        }
        valorRestituidoCents = requestedCents;
        statusRestituicao = valorRestituidoCents === breakdown.valor_a_restituir_cents ? 'CONCLUIDA' : 'PARCIAL';
      }

      // 1. Atualiza status da venda para ESTORNADA
      this.db.prepare(`UPDATE vendas SET status = 'ESTORNADA' WHERE id = ?`).run(vendaIdNum);

      // 2. Cancela apenas parcelas ainda em aberto (PENDENTE/ATRASADA), preservando histórico de parcelas já pagas
      const parcelasCanceladasInfo = this.db.prepare(`
        UPDATE parcelas_credito
        SET status = 'CANCELADA'
        WHERE venda_id = ? AND status IN ('PENDENTE', 'ATRASADA')
      `).run(vendaIdNum);

      // 3. Insere registro de devolução contábil com separação entre dívida cancelada e restituição
      const devolucaoId = this.db.prepare(`
        INSERT INTO devolucoes (
          venda_id, usuario_admin_id, motivo, valor_estornado,
          valor_divida_cancelada, valor_a_restituir, valor_restituido,
          status_restituicao, origem, composicao_json, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        vendaIdNum,
        admin_id,
        motivoTrim,
        fromCents(breakdown.total_comercial_cents),
        fromCents(breakdown.divida_cancelada_cents),
        fromCents(breakdown.valor_a_restituir_cents),
        fromCents(valorRestituidoCents),
        statusRestituicao,
        origemNorm,
        JSON.stringify(breakdown.composicao),
        idempKey
      ).lastInsertRowid;

      // 4. Registra confirmação financeira de restituição se informada no ato do estorno
      let restituicaoRegistrada = null;
      if (confirmarRestituicaoAgora && valorRestituidoCents > 0) {
        const restKey = idempKey ? `${idempKey}:restituicao` : null;
        const restId = this.db.prepare(`
          INSERT INTO devolucao_restituicoes (
            devolucao_id, venda_id, cliente_id, usuario_admin_id,
            valor, forma_restituicao, referencia, observacao, idempotency_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          devolucaoId,
          vendaIdNum,
          venda.cliente_id ?? null,
          admin_id,
          fromCents(valorRestituidoCents),
          formaRestituicaoNorm,
          referenciaNorm,
          observacaoRestNorm || `Restituição confirmada no ato do estorno da Venda #${vendaIdNum}`,
          restKey
        ).lastInsertRowid;

        restituicaoRegistrada = this.db.prepare('SELECT * FROM devolucao_restituicoes WHERE id = ?').get(restId);
      }

      // 5. Devolve os itens ao estoque e registra movimentações de auditoria
      const itens = this.db.prepare('SELECT * FROM itens_venda WHERE venda_id = ?').all(vendaIdNum);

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
          `Estorno Venda #${vendaIdNum}: ${motivoTrim}`,
          admin_id
        );
      }

      // 6. Auditoria estruturada
      this.db.prepare(`
        INSERT INTO auditoria_logs (usuario_id, nivel, modulo, acao, detalhes)
        VALUES (?, 'AVISO', ?, 'VENDA_ESTORNADA', ?)
      `).run(
        admin_id,
        origemNorm === 'CREDIARIO_CLIENTE' ? 'CREDIARIO' : 'PDV',
        JSON.stringify({
          devolucao_id: devolucaoId,
          venda_id: vendaIdNum,
          cliente_id: venda.cliente_id ?? null,
          origem: origemNorm,
          motivo: motivoTrim,
          valor_estornado: fromCents(breakdown.total_comercial_cents),
          valor_divida_cancelada: fromCents(breakdown.divida_cancelada_cents),
          valor_a_restituir: fromCents(breakdown.valor_a_restituir_cents),
          valor_restituido: fromCents(valorRestituidoCents),
          status_restituicao: statusRestituicao,
          parcelas_canceladas: parcelasCanceladasInfo.changes
        })
      );

      return {
        devolucao_id: devolucaoId,
        venda_id: vendaIdNum,
        cliente_id: venda.cliente_id ?? null,
        status: 'ESTORNADA',
        valor_estornado: fromCents(breakdown.total_comercial_cents),
        valor_divida_cancelada: fromCents(breakdown.divida_cancelada_cents),
        valor_a_restituir: fromCents(breakdown.valor_a_restituir_cents),
        valor_restituido: fromCents(valorRestituidoCents),
        saldo_a_restituir: fromCents(Math.max(0, breakdown.valor_a_restituir_cents - valorRestituidoCents)),
        status_restituicao: statusRestituicao,
        parcelas_canceladas: parcelasCanceladasInfo.changes,
        itens_devolvidos: itens.length,
        motivo: motivoTrim,
        origem: origemNorm,
        restituicao_registrada: restituicaoRegistrada
      };
    }).immediate();
  }

  /**
   * Confirma a restituição financeira (integral ou parcial) de uma venda previamente estornada.
   */
  confirmRefundRestitution({
    venda_id = null,
    devolucao_id = null,
    valor = null,
    forma_restituicao,
    referencia = null,
    observacao = null,
    admin_id,
    idempotency_key = null
  }) {
    if (!venda_id && !devolucao_id) {
      throw new Error('Informe a venda ou o registro de devolução para confirmar a restituição.');
    }
    if (!admin_id) {
      throw new Error('Administrador responsável é obrigatório.');
    }
    const formaNorm = normalizeRestitutionMethod(forma_restituicao);
    const refNorm = normalizeOptionalText(referencia, 120, 'A referência da restituição');
    const obsNorm = normalizeOptionalText(observacao, 250, 'A observação da restituição');
    const idempKey = normalizeIdempotencyKey(idempotency_key);
    const vendaIdNum = venda_id ? positiveInteger(venda_id, 'Venda') : null;
    const devIdNum = devolucao_id ? positiveInteger(devolucao_id, 'Devolução') : null;

    return this.db.transaction(() => {
      if (idempKey) {
        const prev = this.db.prepare('SELECT * FROM devolucao_restituicoes WHERE idempotency_key = ?').get(idempKey);
        if (prev) {
          if ((vendaIdNum && prev.venda_id !== vendaIdNum) || (devIdNum && prev.devolucao_id !== devIdNum)) {
            throw new Error('Identificador de restituição já utilizado em outro estorno.');
          }
          const devAtual = this.db.prepare('SELECT * FROM devolucoes WHERE id = ?').get(prev.devolucao_id);
          const aRest = toCents(devAtual.valor_a_restituir || 0);
          const jaRest = toCents(devAtual.valor_restituido || 0);
          return {
            restituicao_id: prev.id,
            devolucao_id: prev.devolucao_id,
            venda_id: prev.venda_id,
            cliente_id: prev.cliente_id,
            valor_confirmado: prev.valor,
            forma_restituicao: prev.forma_restituicao,
            referencia: prev.referencia,
            observacao: prev.observacao,
            valor_a_restituir: fromCents(aRest),
            valor_restituido: fromCents(jaRest),
            saldo_a_restituir: fromCents(Math.max(0, aRest - jaRest)),
            status_restituicao: devAtual.status_restituicao,
            idempotente: true
          };
        }
      }

      const devolucao = devIdNum
        ? this.db.prepare('SELECT * FROM devolucoes WHERE id = ?').get(devIdNum)
        : this.db.prepare('SELECT * FROM devolucoes WHERE venda_id = ?').get(vendaIdNum);

      if (!devolucao) {
        throw new Error('Registro de estorno não encontrado para esta venda.');
      }

      const venda = this.db.prepare('SELECT id, cliente_id, status FROM vendas WHERE id = ?').get(devolucao.venda_id);
      if (!venda || venda.status !== 'ESTORNADA') {
        throw new Error('A venda vinculada não está com status estornada.');
      }

      if (devolucao.status_restituicao === 'DESCONHECIDA') {
        throw new Error('Estorno legado sem apuração financeira de restituição.');
      }
      if (devolucao.status_restituicao === 'NAO_APLICAVEL') {
        throw new Error('Este estorno não possui valor pago a restituir ao cliente.');
      }
      if (devolucao.status_restituicao === 'CONCLUIDA') {
        throw new Error('A restituição deste estorno já foi totalmente confirmada.');
      }

      const aRestituirCents = toCents(devolucao.valor_a_restituir || 0, 'Valor a restituir');
      const jaRestituidoCents = toCents(devolucao.valor_restituido || 0, 'Valor já restituído');
      const saldoRestanteCents = Math.max(0, aRestituirCents - jaRestituidoCents);

      if (saldoRestanteCents <= 0) {
        throw new Error('A restituição deste estorno já foi totalmente confirmada.');
      }

      const valorCents = (valor !== null && valor !== undefined && valor !== '')
        ? toCents(valor, 'Valor da restituição')
        : saldoRestanteCents;

      if (valorCents <= 0) {
        throw new Error('O valor da restituição deve ser maior que zero.');
      }
      if (valorCents > saldoRestanteCents) {
        throw new Error('O valor informado excede o saldo pendente a restituir ao cliente.');
      }

      const restId = this.db.prepare(`
        INSERT INTO devolucao_restituicoes (
          devolucao_id, venda_id, cliente_id, usuario_admin_id,
          valor, forma_restituicao, referencia, observacao, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        devolucao.id,
        devolucao.venda_id,
        venda.cliente_id ?? null,
        admin_id,
        fromCents(valorCents),
        formaNorm,
        refNorm,
        obsNorm,
        idempKey
      ).lastInsertRowid;

      const novoRestituidoCents = jaRestituidoCents + valorCents;
      const saldoDepoisCents = aRestituirCents - novoRestituidoCents;
      const novoStatus = saldoDepoisCents === 0 ? 'CONCLUIDA' : 'PARCIAL';

      this.db.prepare(`
        UPDATE devolucoes
        SET valor_restituido = ?, status_restituicao = ?
        WHERE id = ?
      `).run(fromCents(novoRestituidoCents), novoStatus, devolucao.id);

      this.db.prepare(`
        INSERT INTO auditoria_logs (usuario_id, nivel, modulo, acao, detalhes)
        VALUES (?, 'AVISO', 'CREDIARIO', 'RESTITUICAO_ESTORNO_CONFIRMADA', ?)
      `).run(admin_id, JSON.stringify({
        restituicao_id: restId,
        devolucao_id: devolucao.id,
        venda_id: devolucao.venda_id,
        cliente_id: venda.cliente_id ?? null,
        valor_confirmado: fromCents(valorCents),
        forma_restituicao: formaNorm,
        referencia: refNorm,
        observacao: obsNorm,
        valor_restituido_total: fromCents(novoRestituidoCents),
        saldo_a_restituir: fromCents(saldoDepoisCents),
        status_restituicao: novoStatus
      }));

      return {
        restituicao_id: restId,
        devolucao_id: devolucao.id,
        venda_id: devolucao.venda_id,
        cliente_id: venda.cliente_id ?? null,
        valor_confirmado: fromCents(valorCents),
        forma_restituicao: formaNorm,
        referencia: refNorm,
        observacao: obsNorm,
        valor_a_restituir: fromCents(aRestituirCents),
        valor_restituido: fromCents(novoRestituidoCents),
        saldo_a_restituir: fromCents(saldoDepoisCents),
        status_restituicao: novoStatus
      };
    }).immediate();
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

    const devolucaoRaw = this.db.prepare(`
      SELECT d.*, u.nome as admin_nome
      FROM devolucoes d
      LEFT JOIN usuarios u ON u.id = d.usuario_admin_id
      WHERE d.venda_id = ?
    `).get(id);

    const restituicoes = this.db.prepare(`
      SELECT dr.*, u.nome as admin_nome
      FROM devolucao_restituicoes dr
      LEFT JOIN usuarios u ON u.id = dr.usuario_admin_id
      WHERE dr.venda_id = ?
      ORDER BY dr.id ASC
    `).all(id);

    const devolucao = devolucaoRaw
      ? {
          ...devolucaoRaw,
          valor_divida_cancelada: Number(devolucaoRaw.valor_divida_cancelada || 0),
          valor_a_restituir: Number(devolucaoRaw.valor_a_restituir || 0),
          valor_restituido: Number(devolucaoRaw.valor_restituido || 0),
          saldo_a_restituir: fromCents(Math.max(
            0,
            toCents(devolucaoRaw.valor_a_restituir || 0) - toCents(devolucaoRaw.valor_restituido || 0)
          )),
          status_restituicao: devolucaoRaw.status_restituicao || 'DESCONHECIDA',
          composicao: safeParseJson(devolucaoRaw.composicao_json)
        }
      : null;

    const pagamentosDetalhe = this.db.prepare(`
      SELECT forma_pagamento, valor, COALESCE(parcelas, 1) as parcelas, a_prazo FROM venda_pagamentos WHERE venda_id = ? ORDER BY id ASC
    `).all(id);

    return {
      ...venda,
      itens,
      pagamentos: pagamentosDetalhe,
      devolucao,
      estorno: devolucao,
      restituicoes
    };
  }
}
