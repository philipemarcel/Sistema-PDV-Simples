import crypto from 'node:crypto';
import { getDatabase } from '../config/database.js';
import { toCents, fromCents, positiveInteger, splitCents, proportionalDiscount, validateCardFee } from '../utils/money.js';
import { SaleService } from './saleService.js';

const methods = ['DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'CREDITO_LOJA'];
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sum = rows => rows.reduce((total, row) => total + toCents(row.valor), 0);
const remainingCents = row => Math.max(0, toCents(row.valor) - toCents(row.valor_pago || 0));
const sumRemaining = rows => rows.reduce((total, row) => total + remainingCents(row), 0);
const dateText = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export function installmentDate(first, offset) {
  const [year, month, day] = first.split('-').map(Number);
  const date = new Date(year, month - 1 + offset, 1);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth()+1, 0).getDate()));
  return dateText(date);
}

export class CreditOrderService {
  constructor(db = null) { this._customDb = db; }
  get db() { return this._customDb || getDatabase(); }

  snapshot(id) {
    const venda = this.db.prepare('SELECT * FROM vendas WHERE id=?').get(positiveInteger(id, 'Pedido'));
    if (!venda || !venda.cliente_id || venda.status !== 'CONCLUIDA') throw new Error('Somente pedidos concluídos de clientes podem ser editados.');
    return {
      venda,
      itens: this.db.prepare('SELECT * FROM itens_venda WHERE venda_id=? ORDER BY id').all(id),
      pagamentos: this.db.prepare('SELECT * FROM venda_pagamentos WHERE venda_id=? ORDER BY id').all(id),
      parcelas: this.db.prepare('SELECT * FROM parcelas_credito WHERE venda_id=? ORDER BY id').all(id)
    };
  }

  paymentGroups(snapshot) {
    const active = snapshot.parcelas.filter(p => p.status !== 'CANCELADA');
    const groups = snapshot.pagamentos.map(payment => ({ payment, parcelas: active.filter(p => p.venda_pagamento_id === payment.id) }));
    let unlinked = active.filter(p => p.venda_pagamento_id == null);
    const legacy = groups.filter(group => !group.parcelas.length && group.payment.a_prazo !== 0);
    const known = legacy.filter(({payment:p}) => p.a_prazo === 1 || p.forma_pagamento === 'CREDITO_LOJA' || (p.forma_pagamento === 'PIX' && p.parcelas > 1));
    const unknownPix = legacy.filter(({payment:p}) => p.a_prazo == null && p.forma_pagamento === 'PIX' && p.parcelas === 1);
    const remainder = sum(unlinked) - sum(known.map(group => group.payment));
    const onCredit = new Set(known);
    if (remainder > 0 && sum(unknownPix.map(group => group.payment)) === remainder) unknownPix.forEach(group => onCredit.add(group));
    else if (remainder !== 0) throw new Error('Não foi possível identificar os contratos a prazo antigos. Revise o detalhamento do pedido.');
    // Mantém a ordem de criação dos contratos antigos, sem atribuir meio de
    // recebimento a parcelas cuja baixa não registrava essa informação.
    for (const group of groups) {
      const p = group.payment;
      if (group.parcelas.length || !onCredit.has(group)) continue;
      const start = unlinked.findIndex(row => row.numero_parcela === 1 && row.total_parcelas === p.parcelas);
      if (start < 0) continue;
      const rows = unlinked.slice(start, start + p.parcelas);
      if (rows.length === p.parcelas && rows.every((row,i) => row.numero_parcela === i+1 && row.total_parcelas === p.parcelas) && sum(rows) === toCents(p.valor)) {
        group.parcelas = rows;
        const ids = new Set(rows.map(row => row.id));
        unlinked = unlinked.filter(row => !ids.has(row.id));
      }
    }
    if (unlinked.length || sum(snapshot.pagamentos) !== toCents(snapshot.venda.total_liquido)) throw new Error('O detalhamento histórico do pedido está incompleto. Revise os pagamentos antes de editar.');
    const result = groups.map(group => ({ ...group, a_prazo: group.parcelas.length > 0 || group.payment.a_prazo === 1 }));
    if (result.some(group => group.a_prazo && sum(group.parcelas) !== toCents(group.payment.valor))) throw new Error('As parcelas não correspondem às condições do pedido. Revise o detalhamento histórico.');
    return result;
  }

  prepareOrder(id) {
    const snapshot = this.snapshot(id);
    const groups = this.paymentGroups(snapshot);
    const pending = snapshot.parcelas.filter(p => ['PENDENTE','ATRASADA'].includes(p.status));
    const received = toCents(snapshot.venda.total_liquido) - sumRemaining(pending);
    const venda = new SaleService(this.db).getSaleById(id);
    return {
      ...venda, versao: hash(snapshot), recebido: fromCents(received), saldo_aberto: fromCents(sumRemaining(pending)),
      itens: venda.itens.map(item => {
        const product = this.db.prepare('SELECT quantidade_estoque,ativo FROM produtos WHERE id=?').get(item.produto_id);
        return { ...item, estoque_disponivel: (product?.quantidade_estoque || 0) + item.quantidade, ativo: product?.ativo ?? 0 };
      }),
      pagamentos_saldo: groups.filter(group => group.a_prazo).flatMap(group => {
        const rows = group.parcelas.filter(p => ['PENDENTE','ATRASADA'].includes(p.status));
        const openCents = sumRemaining(rows);
        return openCents > 0 ? [{ forma_pagamento: group.payment.forma_pagamento, valor: fromCents(openCents), parcelas: rows.length, a_prazo: true }] : [];
      }),
      primeiro_vencimento: pending.map(p => p.data_vencimento).sort()[0] || installmentDate(dateText(new Date()),1),
      parcelas_quitadas: snapshot.parcelas.filter(p => p.status === 'PAGA').map(({id,valor,data_pagamento}) => ({id,valor,data_pagamento})),
      edicoes: this.db.prepare('SELECT e.id,e.motivo,e.criado_em,COALESCE(e.operador_nome,u.nome,\'Operador\') operador FROM venda_edicoes e LEFT JOIN usuarios u ON u.id=e.usuario_id WHERE e.venda_id=? ORDER BY e.id DESC').all(id)
    };
  }

  updateOrder(input) {
    const { venda_id, usuario_id, versao, motivo, itens, pagamentos, primeiro_vencimento, confirmar_recebimento } = input;
    const operator = this.db.prepare('SELECT nome,cargo,ativo FROM usuarios WHERE id=?').get(usuario_id);
    if (operator?.cargo !== 'ADMIN' || operator.ativo !== 1) throw new Error('A edição de pedidos exige um administrador ativo.');
    if (typeof motivo !== 'string' || !motivo.trim() || motivo.trim().length > 200) throw new Error('Informe um motivo de até 200 caracteres.');
    if (typeof versao !== 'string' || !/^[a-f0-9]{64}$/.test(versao)) throw new Error('Reabra o pedido para atualizar os dados.');
    if (!Array.isArray(itens) || !itens.length || itens.length > 500) throw new Error('O pedido deve ter pelo menos um item.');
    if (!Array.isArray(pagamentos) || pagamentos.length > 120) throw new Error('Lista de pagamentos inválida.');
    const requestHash = hash(input);
    return this.db.transaction(() => {
      const previous = this.db.prepare('SELECT request_hash FROM venda_edicoes WHERE venda_id=? AND versao_anterior=?').get(venda_id,versao);
      if (previous?.request_hash === requestHash) return this.prepareOrder(venda_id);
      const before = this.snapshot(venda_id);
      if (hash(before) !== versao || previous) throw new Error('O pedido ou suas parcelas foram alterados. Reabra a edição antes de salvar.');
      const groups = this.paymentGroups(before);
      const received = toCents(before.venda.total_liquido) - sumRemaining(before.parcelas.filter(p => ['PENDENTE','ATRASADA'].includes(p.status)));
      const old = new Map();
      for (const item of before.itens) {
        if (old.has(item.produto_id)) throw new Error('Este pedido possui itens históricos duplicados e precisa de revisão.');
        old.set(item.produto_id,item);
      }
      const seen = new Set();
      const processed = itens.map(item => {
        if (typeof item.produto_id !== 'string' || seen.has(item.produto_id)) throw new Error('Produto inválido ou repetido.');
        seen.add(item.produto_id);
        const quantity = positiveInteger(item.quantidade);
        const product = this.db.prepare('SELECT * FROM produtos WHERE id=?').get(item.produto_id);
        const original = old.get(item.produto_id);
        if (!product || ((!original || quantity > original.quantidade) && product.ativo !== 1)) throw new Error('Produto indisponível: ' + item.produto_id);
        const unit = toCents(original?.preco_unitario ?? product.preco_venda);
        const discountBase = original?.desconto_base_centavos ?? toCents(original?.desconto_aplicado ?? 0);
        const discountQuantity = original?.quantidade_base_desconto ?? original?.quantidade ?? quantity;
        const discount = proportionalDiscount(discountBase, discountQuantity, quantity);
        const gross = unit * quantity;
        if (!Number.isSafeInteger(gross) || discount > gross) throw new Error('Valor do item excede o limite permitido.');
        if (quantity - (original?.quantidade || 0) > product.quantidade_estoque) throw new Error('Estoque insuficiente para ' + product.nome + '.');
        return { produto_id: product.id, quantidade: quantity, preco_unitario: fromCents(unit), preco_custo_unitario: original?.preco_custo_unitario ?? product.preco_custo, custo_historico_estimado: original?.custo_historico_estimado || 0, desconto_aplicado: fromCents(discount), desconto_base_centavos: discountBase, quantidade_base_desconto: discountQuantity, subtotal: fromCents(gross-discount) };
      });
      const gross = processed.reduce((n,i) => n + toCents(i.preco_unitario)*i.quantidade,0);
      const discount = processed.reduce((n,i) => n + toCents(i.desconto_aplicado),0);
      const cardExtra = toCents(input.acrescimo_cartao ?? before.venda.acrescimo_cartao ?? 0);
      const storeExtra = toCents(input.acrescimo_loja ?? before.venda.acrescimo_loja ?? 0);
      const total = gross - discount + cardExtra + storeExtra;
      if (!Number.isSafeInteger(total) || total < received) throw new Error('O total não pode ficar abaixo dos valores já recebidos.');
      const rows = pagamentos.map(p => {
        if (!methods.includes(p.forma_pagamento)) throw new Error('Meio de pagamento inválido.');
        const value = toCents(p.valor,'Pagamento'), count = positiveInteger(p.parcelas ?? 1,'Parcelas');
        const credit = p.forma_pagamento === 'CREDITO_LOJA' || (p.forma_pagamento === 'PIX' && (count > 1 || p.a_prazo === true));
        if (!value || count > 120 || (['DINHEIRO','CARTAO_DEBITO'].includes(p.forma_pagamento) && count !== 1) || (credit && count > value)) throw new Error('Valor ou parcelamento inválido.');
        return { ...p, value, count, credit };
      });
      if (rows.reduce((n,p) => n+p.value,received) !== total) throw new Error('Os pagamentos devem corresponder exatamente ao saldo do pedido.');
      if (rows.some(p => !p.credit) && confirmar_recebimento !== true) throw new Error('Confirme o recebimento dos novos pagamentos à vista.');
      validateCardFee(cardExtra, [...rows,...groups.filter(g => !g.a_prazo).map(g => g.payment)]);
      if (rows.some(p => p.credit)) {
        if (typeof primeiro_vencimento !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(primeiro_vencimento) || installmentDate(primeiro_vencimento,0) !== primeiro_vencimento || primeiro_vencimento < dateText(new Date())) throw new Error('Informe um primeiro vencimento válido a partir de hoje.');
      }
      const editId = this.db.prepare('INSERT INTO venda_edicoes(venda_id,usuario_id,operador_nome,motivo,versao_anterior,request_hash,antes_json,depois_json) VALUES(?,?,?,?,?,?,?,?)').run(venda_id,usuario_id,operator.nome,motivo.trim(),versao,requestHash,JSON.stringify(before),'{}').lastInsertRowid;
      this.db.prepare("UPDATE parcelas_credito SET status='CANCELADA',substituida_edicao_id=? WHERE venda_id=? AND status IN ('PENDENTE','ATRASADA')").run(editId,venda_id);
      for (const group of groups) {
        const p = group.payment;
        if (!group.a_prazo) continue;
        const paid = group.parcelas.filter(row => row.status === 'PAGA');
        const partial = group.parcelas.filter(row => ['PENDENTE','ATRASADA'].includes(row.status) && toCents(row.valor_pago || 0) > 0);
        for (const row of paid) this.db.prepare('UPDATE parcelas_credito SET venda_pagamento_id=? WHERE id=?').run(p.id,row.id);
        let settledCents = sum(paid);
        for (const row of partial) {
          const partialCents = toCents(row.valor_pago);
          settledCents += partialCents;
          this.db.prepare("INSERT INTO parcelas_credito(venda_id,cliente_id,numero_parcela,total_parcelas,valor,valor_pago,data_vencimento,status,data_pagamento,usuario_baixa_id,venda_pagamento_id) VALUES(?,?,?,?,?,?,?,'PAGA',COALESCE(?,CURRENT_TIMESTAMP),?,?)").run(
            venda_id, before.venda.cliente_id, row.numero_parcela, row.total_parcelas, fromCents(partialCents), fromCents(partialCents), row.data_vencimento, row.data_pagamento, row.usuario_baixa_id, p.id
          );
        }
        if (settledCents > 0) this.db.prepare('UPDATE venda_pagamentos SET valor=?,a_prazo=1 WHERE id=?').run(fromCents(settledCents),p.id);
        else this.db.prepare('DELETE FROM venda_pagamentos WHERE id=?').run(p.id);
      }
      for (const row of rows) {
        const paymentId = this.db.prepare('INSERT INTO venda_pagamentos(venda_id,forma_pagamento,valor,parcelas,a_prazo) VALUES(?,?,?,?,?)').run(venda_id,row.forma_pagamento,fromCents(row.value),row.count,row.credit ? 1 : 0).lastInsertRowid;
        if (row.credit) splitCents(row.value,row.count).forEach((value,index) => this.db.prepare("INSERT INTO parcelas_credito(venda_id,cliente_id,numero_parcela,total_parcelas,valor,data_vencimento,status,venda_pagamento_id) VALUES(?,?,?,?,?,?,'PENDENTE',?)").run(venda_id,before.venda.cliente_id,index+1,row.count,fromCents(value),installmentDate(primeiro_vencimento,index),paymentId));
      }
      for (const id of new Set([...old.keys(),...seen])) {
        const delta = (processed.find(i => i.produto_id === id)?.quantidade || 0) - (old.get(id)?.quantidade || 0);
        if (!delta) continue;
        const stock = this.db.prepare('SELECT quantidade_estoque FROM produtos WHERE id=?').get(id).quantidade_estoque;
        this.db.prepare('UPDATE produtos SET quantidade_estoque=?,atualizado_em=CURRENT_TIMESTAMP WHERE id=?').run(stock-delta,id);
        this.db.prepare('INSERT INTO movimentacoes_estoque(produto_id,tipo,quantidade,quantidade_anterior,quantidade_nova,motivo,usuario_id) VALUES(?,?,?,?,?,?,?)').run(id,delta>0?'VENDA':'ESTORNO',Math.abs(delta),stock,stock-delta,`Edição do pedido #${venda_id}: ${motivo.trim()}`,usuario_id);
      }
      this.db.prepare('DELETE FROM itens_venda WHERE venda_id=?').run(venda_id);
      for (const item of processed) this.db.prepare('INSERT INTO itens_venda(venda_id,produto_id,quantidade,preco_unitario,preco_custo_unitario,custo_historico_estimado,desconto_aplicado,desconto_base_centavos,quantidade_base_desconto,subtotal) VALUES(?,?,?,?,?,?,?,?,?,?)').run(venda_id,item.produto_id,item.quantidade,item.preco_unitario,item.preco_custo_unitario,item.custo_historico_estimado,item.desconto_aplicado,item.desconto_base_centavos,item.quantidade_base_desconto,item.subtotal);
      const activePayments = this.db.prepare('SELECT forma_pagamento,parcelas FROM venda_pagamentos WHERE venda_id=?').all(venda_id);
      const kinds = new Set(activePayments.map(p => p.forma_pagamento));
      this.db.prepare('UPDATE vendas SET total_bruto=?,total_desconto=?,total_acrescimo=?,acrescimo_cartao=?,acrescimo_loja=?,total_liquido=?,forma_pagamento=?,parcelas=? WHERE id=?').run(fromCents(gross),fromCents(discount),fromCents(cardExtra+storeExtra),fromCents(cardExtra),fromCents(storeExtra),fromCents(total),kinds.size===1?[...kinds][0]:'MULTIPLO',Math.max(1,...activePayments.map(p => p.parcelas)),venda_id);
      const after = this.snapshot(venda_id);
      this.db.prepare('UPDATE venda_edicoes SET depois_json=? WHERE id=?').run(JSON.stringify(after),editId);
      this.db.prepare("INSERT INTO auditoria_logs(usuario_id,modulo,acao,detalhes) VALUES(?,'CREDIARIO','PEDIDO_EDITADO',?)").run(usuario_id,JSON.stringify({venda_id,edicao_id:editId,motivo:motivo.trim(),total_anterior:before.venda.total_liquido,total_novo:fromCents(total)}));
      return this.prepareOrder(venda_id);
    }).immediate();
  }
}
