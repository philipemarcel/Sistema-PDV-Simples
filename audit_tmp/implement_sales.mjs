import fs from 'node:fs';
const target = 'src/services/saleService.js';
let source = fs.readFileSync(target, 'utf8');
const start = source.indexOf('  createSale(');
const end = source.indexOf('  /**', start);
const method = String.raw`  createSale(input) {
    const { usuario_id, cliente_id = null, itens = [], forma_pagamento, pagamentos = [],
      parcelas = 1, valor_pago = null, acrescimo = 0, total_acrescimo = 0,
      acrescimo_cartao, acrescimo_loja, idempotency_key = null, a_prazo = false } = input;
    if (!usuario_id) throw new Error('Usuário/Operador responsável pela venda é obrigatório.');
    if (!Array.isArray(itens) || !itens.length) throw new Error('A venda deve conter pelo menos um item.');
    const methods = ['DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'CREDITO_LOJA'];
    if (![...methods, 'MULTIPLO'].includes(forma_pagamento)) throw new Error('Forma de pagamento inválida.');
    const count = positiveInteger(parcelas, 'Parcelas');
    if (count > 120) throw new Error('Número de parcelas inválido.');
    if (['DINHEIRO', 'CARTAO_DEBITO'].includes(forma_pagamento) && count !== 1) throw new Error('Essa forma de pagamento não permite parcelamento.');
    if (!Array.isArray(pagamentos)) throw new Error('Lista de pagamentos inválida.');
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
        const product = this.db.prepare('SELECT id, nome, categoria_id, preco_venda, preco_custo, quantidade_estoque, ativo FROM produtos WHERE id = ?').get(item.produto_id);
        if (!product || product.ativo !== 1) throw new Error('Produto não encontrado ou inativo: ' + item.produto_id);
        const unit = toCents(product.preco_venda, 'Preço');
        const effectiveDiscount = discount || toCents(this.promotionService.calculateBestDiscount(product.id, product.categoria_id, product.preco_venda).desconto) * quantity;
        if (effectiveDiscount > unit * quantity) throw new Error('O desconto não pode superar o valor do item.');
        const row = grouped.get(product.id) || { product, quantity: 0, discount: 0, unit };
        row.quantity += quantity;
        row.discount += effectiveDiscount;
        if (!Number.isSafeInteger(row.quantity) || !Number.isSafeInteger(row.unit * row.quantity)) throw new Error('Quantidade ou valor excede o limite permitido.');
        if (row.quantity > product.quantidade_estoque) throw new Error('Estoque insuficiente para o produto "' + product.nome + '". Solicitado: ' + row.quantity + ', Disponível em estoque: ' + product.quantidade_estoque + '.');
        grouped.set(product.id, row);
      }
      const processed = [...grouped.values()].map(({ product, quantity, discount, unit }) => ({
        produto_id: product.id, nome: product.nome, quantidade: quantity,
        quantidade_anterior: product.quantidade_estoque, quantidade_nova: product.quantidade_estoque - quantity,
        preco_unitario: fromCents(unit), preco_custo_unitario: product.preco_custo,
        desconto_aplicado: fromCents(discount), subtotal: fromCents(unit * quantity - discount)
      }));
      const gross = [...grouped.values()].reduce((sum, row) => sum + row.unit * row.quantity, 0);
      const discount = [...grouped.values()].reduce((sum, row) => sum + row.discount, 0);
      let cardExtra = 0, storeExtra = 0;
      if (acrescimo_cartao !== undefined || acrescimo_loja !== undefined) {
        cardExtra = toCents(acrescimo_cartao ?? 0, 'Acréscimo de cartão');
        storeExtra = toCents(acrescimo_loja ?? 0, 'Acréscimo da loja');
      } else {
        const extra = toCents(acrescimo || total_acrescimo, 'Acréscimo');
        const hasCard = forma_pagamento.startsWith('CARTAO_') || pagamentos.some(p => String(p.forma_pagamento).startsWith('CARTAO_'));
        if (hasCard) cardExtra = extra; else storeExtra = extra;
      }
      const total = gross - discount + cardExtra + storeExtra;
      if (!Number.isSafeInteger(total)) throw new Error('Valor da venda excede o limite permitido.');
      let change = 0;
      if (forma_pagamento === 'DINHEIRO' && valor_pago !== null && valor_pago !== undefined) {
        const paid = toCents(valor_pago, 'Valor recebido');
        if (paid < total) throw new Error('Valor pago em dinheiro é inferior ao total da venda.');
        change = paid - total;
      }
      const detail = pagamentos.length ? pagamentos.map(p => ({ ...p })) : (total > 0 ? [{ forma_pagamento, valor: fromCents(total), parcelas: count, a_prazo }] : []);
      if (forma_pagamento === 'MULTIPLO' && !detail.length) throw new Error('Informe os pagamentos da venda.');
      let paidSum = 0;
      const paymentRows = detail.map(p => {
        if (!methods.includes(p.forma_pagamento)) throw new Error('Forma de pagamento do detalhamento inválida.');
        if (forma_pagamento !== 'MULTIPLO' && p.forma_pagamento !== forma_pagamento) throw new Error('Detalhamento incompatível com a forma de pagamento.');
        const cents = toCents(p.valor, 'Pagamento');
        if (cents <= 0) throw new Error('Pagamento deve ser maior que zero.');
        const installments = positiveInteger(p.parcelas ?? count, 'Parcelas');
        if (installments > 120 || (['DINHEIRO', 'CARTAO_DEBITO'].includes(p.forma_pagamento) && installments !== 1)) throw new Error('Parcelamento inválido.');
        const onCredit = p.forma_pagamento === 'CREDITO_LOJA' || (p.forma_pagamento === 'PIX' && (installments > 1 || p.a_prazo === true || a_prazo === true));
        if (onCredit && !cliente_id) throw new Error('Vendas a prazo exigem um cliente vinculado.');
        paidSum += cents;
        return { ...p, cents, installments, onCredit };
      });
      if (paidSum !== total) throw new Error('A soma dos pagamentos não corresponde ao total da venda.');

      const id = this.db.prepare("INSERT INTO vendas(usuario_id,operador_nome,cliente_id,total_bruto,total_desconto,total_acrescimo,acrescimo_cartao,acrescimo_loja,total_liquido,forma_pagamento,parcelas,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,'CONCLUIDA')").run(usuario_id, operator.nome, cliente_id, fromCents(gross), fromCents(discount), fromCents(cardExtra + storeExtra), fromCents(cardExtra), fromCents(storeExtra), fromCents(total), forma_pagamento, count).lastInsertRowid;
      for (const item of processed) {
        this.db.prepare('INSERT INTO itens_venda(venda_id,produto_id,quantidade,preco_unitario,preco_custo_unitario,desconto_aplicado,subtotal) VALUES(?,?,?,?,?,?,?)').run(id,item.produto_id,item.quantidade,item.preco_unitario,item.preco_custo_unitario,item.desconto_aplicado,item.subtotal);
        this.db.prepare('UPDATE produtos SET quantidade_estoque = ?, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?').run(item.quantidade_nova,item.produto_id);
        this.db.prepare("INSERT INTO movimentacoes_estoque(produto_id,tipo,quantidade,quantidade_anterior,quantidade_nova,motivo,usuario_id) VALUES(?,'VENDA',?,?,?,?,?)").run(item.produto_id,item.quantidade,item.quantidade_anterior,item.quantidade_nova,'Venda PDV #' + id,usuario_id);
      }
      for (const payment of paymentRows) {
        this.db.prepare('INSERT INTO venda_pagamentos(venda_id,forma_pagamento,valor,parcelas) VALUES(?,?,?,?)').run(id,payment.forma_pagamento,fromCents(payment.cents),payment.installments);
        if (payment.onCredit) {
          splitCents(payment.cents,payment.installments).forEach((cents,index) => {
            const today = new Date();
            const day = today.getDate();
            const due = new Date(today.getFullYear(), today.getMonth() + index + 1, 1);
            due.setDate(Math.min(day, new Date(due.getFullYear(), due.getMonth() + 1, 0).getDate()));
            const date = due.getFullYear() + '-' + String(due.getMonth()+1).padStart(2,'0') + '-' + String(due.getDate()).padStart(2,'0');
            this.db.prepare("INSERT INTO parcelas_credito(venda_id,cliente_id,numero_parcela,total_parcelas,valor,data_vencimento,status) VALUES(?,?,?,?,?,?,'PENDENTE')").run(id,cliente_id,index+1,payment.installments,fromCents(cents),date);
          });
        }
      }
      const result = { id, venda_id: id, cliente_id, total_bruto: fromCents(gross), total_desconto: fromCents(discount), total_acrescimo: fromCents(cardExtra+storeExtra), acrescimo_cartao: fromCents(cardExtra), acrescimo_loja: fromCents(storeExtra), liquido_loja: fromCents(gross-discount+storeExtra), total_liquido: fromCents(total), forma_pagamento, parcelas: count, troco: fromCents(change), itens: processed };
      if (idempotency_key) this.db.prepare('INSERT INTO venda_requisicoes(chave,usuario_id,request_hash,venda_id,resposta) VALUES(?,?,?,?,?)').run(idempotency_key,usuario_id,requestHash,id,JSON.stringify(result));
      return result;
    }).immediate();
  }

`;
source = source.slice(0, start) + method + source.slice(end);
source = "import crypto from 'node:crypto';\nimport { toCents, fromCents, positiveInteger, splitCents } from '../utils/money.js';\n" + source;
source = source.replace("if (venda.status === 'ESTORNADA')", "if (venda.status !== 'CONCLUIDA')");
source = source.replace("// 2. Insere registro de devolução contábil", "this.db.prepare(\"UPDATE parcelas_credito SET status = 'CANCELADA' WHERE venda_id = ?\").run(venda_id);\n\n      // 2. Insere registro de devolução contábil");
fs.writeFileSync(target, source);
